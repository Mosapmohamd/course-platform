import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

function loadEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq > 0) {
        env[trimmed.slice(0, eq)] = trimmed.slice(eq + 1);
      }
    }
  }
  return {
    NEXT_PUBLIC_SUPABASE_URL:
      process.env.NEXT_PUBLIC_SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || "",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      "",
    SUPABASE_SECRET_KEY:
      process.env.SUPABASE_SECRET_KEY || env.SUPABASE_SECRET_KEY || "",
  };
}

function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

// Seeded IDs from supabase/seed.sql
const SEEDED = {
  admin2Id: "00000000-0000-4000-8000-000000000102",
  s1Id: "00000000-0000-4000-8000-000000000201",
  s3Id: "00000000-0000-4000-8000-000000000203",
  c1Id: "40000000-0000-4000-8000-000000000101",
};

test.describe("Accounts, cohort join and password reset", () => {
  test("a new student joins from the link and is signed in", async ({ page }) => {
    const email = uniqueEmail("new-student");
    await page.goto("/join/join-c1");

    await page.getByLabel("الاسم الكامل").fill("أحمد محمود");
    await page.getByLabel("الإيميل").fill(email);
    await page.getByLabel("الباسورد", { exact: true }).fill("password123");
    await page.getByRole("button", { name: "إنشاء حساب والانضمام" }).click();

    await expect(page).toHaveURL(/\/courses$/);
    await expect(page.getByText("December Cohort")).toBeVisible();
  });

  test("an existing email is told to sign in and preserves the email", async ({ page }) => {
    await page.goto("/join/join-c1");

    await page.getByLabel("الاسم الكامل").fill("طالب موجود");
    await page.getByLabel("الإيميل").fill("s1@example.com");
    await page.getByLabel("الباسورد", { exact: true }).fill("password123");
    await page.getByRole("button", { name: "إنشاء حساب والانضمام" }).click();

    await expect(
      page.getByText("الإيميل ده مسجل قبل كده. سجل دخول بيه عشان تنضم.")
    ).toBeVisible();

    await page.getByRole("button", { name: "سجل دخول بالإيميل ده" }).click();
    await expect(page.getByLabel("الإيميل")).toHaveValue("s1@example.com");
    await expect(page.getByRole("button", { name: "دخول وانضمام" })).toBeVisible();
  });

  test("a closed join link creates no account", async ({ page }) => {
    const email = uniqueEmail("closed-cohort");
    await page.goto("/join/join-closed");

    await page.getByLabel("الاسم الكامل").fill("طالب دفعة مقفولة");
    await page.getByLabel("الإيميل").fill(email);
    await page.getByLabel("الباسورد", { exact: true }).fill("password123");
    await page.getByRole("button", { name: "إنشاء حساب والانضمام" }).click();

    await expect(page.getByText("الانضمام للدفعة دي مقفول حالياً")).toBeVisible();

    // Signing in afterwards must fail because no account was created.
    await page.goto("/login");
    await page.getByLabel("الإيميل").fill(email);
    await page.getByLabel("الباسورد", { exact: true }).fill("password123");
    await page.getByRole("button", { name: "دخول" }).click();

    await expect(page.getByText("الإيميل أو الباسورد غلط")).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("wrong email and wrong password show the same message", async ({ page }) => {
    await page.goto("/login");

    await page.getByLabel("الإيميل").fill(uniqueEmail("missing"));
    await page.getByLabel("الباسورد", { exact: true }).fill("password123");
    await page.getByRole("button", { name: "دخول" }).click();
    const alert = page.locator('[data-slot="alert"]');
    await expect(alert).toBeVisible();
    const wrongEmailAlert = await alert.textContent();

    await page.getByLabel("الإيميل").fill("s1@example.com");
    await page.getByLabel("الباسورد", { exact: true }).fill("wrongpass99");
    await page.getByRole("button", { name: "دخول" }).click();
    await expect(alert).toBeVisible();
    const wrongPasswordAlert = await alert.textContent();

    expect(wrongEmailAlert?.trim()).toBe("الإيميل أو الباسورد غلط");
    expect(wrongPasswordAlert?.trim()).toBe(wrongEmailAlert?.trim());
  });

  test("the public sign-up endpoint is closed", async () => {
    const env = loadEnv();
    const supabase = createClient(
      env.NEXT_PUBLIC_SUPABASE_URL,
      env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );

    const { data, error } = await supabase.auth.signUp({
      email: uniqueEmail("public-signup"),
      password: "password123",
    });

    expect(error).not.toBeNull();
    expect(data.user).toBeNull();
  });

  test("a student opening /admin gets the 404 page", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("الإيميل").fill("s1@example.com");
    await page.getByLabel("الباسورد", { exact: true }).fill("password123");
    await page.getByRole("button", { name: "دخول" }).click();
    await expect(page).toHaveURL(/\/courses$/);

    const response = await page.goto("/admin");
    expect(response?.status()).toBe(404);
    await expect(page.getByText("الصفحة غير موجودة")).toBeVisible();
  });

  test("login only follows links inside the site", async ({ page }) => {
    await page.goto("/login?next=//evil.example");
    await page.getByLabel("الإيميل").fill("s1@example.com");
    await page.getByLabel("الباسورد", { exact: true }).fill("password123");
    await page.getByRole("button", { name: "دخول" }).click();

    await expect(page).toHaveURL(/\/courses$/);
  });

  test("a student who joins a second cohort by signing in sees both cohorts", async ({
    page,
  }) => {
    const email = uniqueEmail("two-cohorts");
    await page.goto("/join/join-c1");
    await page.getByLabel("الاسم الكامل").fill("طالب دفعتين");
    await page.getByLabel("الإيميل").fill(email);
    await page.getByLabel("الباسورد", { exact: true }).fill("password123");
    await page.getByRole("button", { name: "إنشاء حساب والانضمام" }).click();
    await expect(page).toHaveURL(/\/courses$/);
    await expect(page.getByText("December Cohort")).toBeVisible();

    // Sign out, then join c2 by signing in from c2's link.
    await page.getByRole("button", { name: "تسجيل الخروج" }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.goto("/join/join-c2");
    await page.getByRole("button", { name: "عندك حساب بالفعل؟ سجل دخول" }).click();
    await page.getByLabel("الإيميل").fill(email);
    await page.getByLabel("الباسورد", { exact: true }).fill("password123");
    await page.getByRole("button", { name: "دخول وانضمام" }).click();

    await expect(page).toHaveURL(/\/courses$/);
    await expect(page.getByText("December Cohort")).toBeVisible();
    await expect(page.getByText("Other Cohort")).toBeVisible();
  });

  test("the removed student s4 sees the removed message and gets no cohort", async ({
    page,
  }) => {
    await page.goto("/join/join-c1");
    await page.getByRole("button", { name: "عندك حساب بالفعل؟ سجل دخول" }).click();
    await page.getByLabel("الإيميل").fill("s4@example.com");
    await page.getByLabel("الباسورد", { exact: true }).fill("password123");
    await page.getByRole("button", { name: "دخول وانضمام" }).click();

    await expect(
      page.getByText("تم استبعادك من الدفعة دي ولا يمكنك الانضمام مرة أخرى")
    ).toBeVisible();

    await page.goto("/courses");
    await expect(page.getByText("December Cohort")).toHaveCount(0);
  });

  test("signing out blocks /courses", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("الإيميل").fill("s1@example.com");
    await page.getByLabel("الباسورد", { exact: true }).fill("password123");
    await page.getByRole("button", { name: "دخول" }).click();
    await expect(page).toHaveURL(/\/courses$/);

    await page.getByRole("button", { name: "تسجيل الخروج" }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.goto("/courses");
    await expect(page).toHaveURL(/\/login/);
  });

  test("a reset link survives GET preview, refuses short passwords, works once, and rejects reuse", async ({
    browser,
    request,
  }) => {
    // 1. Create a fresh student in c1 so the test is repeatable without resetting DB.
    const studentEmail = uniqueEmail("reset-target");
    const studentContext = await browser.newContext();
    const studentPage = await studentContext.newPage();

    await studentPage.goto("/join/join-c1");
    await studentPage.getByLabel("الاسم الكامل").fill("طالب نسي الباسورد");
    await studentPage.getByLabel("الإيميل").fill(studentEmail);
    await studentPage.getByLabel("الباسورد", { exact: true }).fill("oldpass123");
    await studentPage.getByRole("button", { name: "إنشاء حساب والانضمام" }).click();
    await expect(studentPage).toHaveURL(/\/courses$/);

    // Sign student out.
    await studentPage.getByRole("button", { name: "تسجيل الخروج" }).click();
    await expect(studentPage).toHaveURL(/\/login$/);

    // 2. Admin1 signs in, opens c1 cohort page, and creates a reset link from the student's row.
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    await adminPage.goto("/login");
    await adminPage.getByLabel("الإيميل").fill("admin1@example.com");
    await adminPage.getByLabel("الباسورد", { exact: true }).fill("password123");
    await adminPage.getByRole("button", { name: "دخول" }).click();
    await expect(adminPage).toHaveURL(/\/admin$/);

    await adminPage.goto(`/admin/cohorts/${SEEDED.c1Id}`);
    const studentRow = adminPage.locator('[data-testid="student-row"]', {
      hasText: studentEmail,
    });
    await expect(studentRow).toBeVisible();
    await studentRow.getByRole("button", { name: "رابط تغيير الباسورد" }).click();

    const resetUrlInput = studentRow.getByLabel("رابط تغيير الباسورد");
    await expect(resetUrlInput).toBeVisible();
    await expect(studentRow.getByRole("button", { name: "نسخ الرابط" })).toBeVisible();
    await expect(studentRow.getByText(/ساعة واحدة/)).toBeVisible();
    const resetUrl = await resetUrlInput.inputValue();
    expect(resetUrl).toContain("/reset?token_hash=");

    // 3. Simulate WhatsApp link preview (GET request to resetUrl).
    const previewRes = await request.get(resetUrl);
    expect(previewRes.ok()).toBeTruthy();

    // 4. Student opens the reset link; check no-referrer policy.
    await studentPage.goto(resetUrl);
    const referrerMeta = studentPage.locator('meta[name="referrer"]');
    await expect(referrerMeta).toHaveAttribute("content", "no-referrer");

    // 5. Password under 8 characters is refused and does NOT spend the link.
    await studentPage.getByLabel("الباسورد الجديد").fill("short7");
    await studentPage.getByRole("button", { name: "تغيير الباسورد" }).click();
    await expect(studentPage.getByText("الباسورد لازم يكون 8 حروف على الأقل")).toBeVisible();

    // 5b. Password over 72 UTF-8 bytes is refused and does NOT spend the link.
    await studentPage.getByLabel("الباسورد الجديد").fill("a".repeat(73));
    await studentPage.getByRole("button", { name: "تغيير الباسورد" }).click();
    await expect(studentPage.getByText("الباسورد طويل جداً، الحد الأقصى 72 حرف")).toBeVisible();

    // 6. Valid 8+ char password succeeds.
    await studentPage.getByLabel("الباسورد الجديد").fill("newpass1234");
    await studentPage.getByRole("button", { name: "تغيير الباسورد" }).click();
    await expect(studentPage).toHaveURL(/\/login/);

    // 7. Student signs in with the new password.
    await studentPage.getByLabel("الإيميل").fill(studentEmail);
    await studentPage.getByLabel("الباسورد", { exact: true }).fill("newpass1234");
    await studentPage.getByRole("button", { name: "دخول" }).click();
    await expect(studentPage).toHaveURL(/\/courses$/);

    // 8. Reusing the same reset link shows link_used.
    await studentPage.goto(resetUrl);
    await studentPage.getByLabel("الباسورد الجديد").fill("anotherpass123");
    await studentPage.getByRole("button", { name: "تغيير الباسورد" }).click();
    await expect(
      studentPage.getByText("رابط تغيير الباسورد ده منتهي أو اتستخدم قبل كده")
    ).toBeVisible();

    // 9. Choosing the current password again on a fresh reset link succeeds.
    await studentRow.getByRole("button", { name: "رابط تغيير الباسورد" }).click();
    const secondResetUrl = await studentRow.getByLabel("رابط تغيير الباسورد").inputValue();
    expect(secondResetUrl).toContain("/reset?token_hash=");
    expect(secondResetUrl).not.toBe(resetUrl);

    await studentPage.goto(secondResetUrl);
    await studentPage.getByLabel("الباسورد الجديد").fill("newpass1234");
    await studentPage.getByRole("button", { name: "تغيير الباسورد" }).click();
    await expect(studentPage).toHaveURL(/\/login\?reset=1/);

    await adminContext.close();
    await studentContext.close();
  });

  test("a signed-out visitor opening a protected page lands back on it after sign-in", async ({
    page,
  }) => {
    await page.goto("/courses");
    await expect(page).toHaveURL(/\/login\?next=%2Fcourses$/);

    await page.getByLabel("الإيميل").fill("s1@example.com");
    await page.getByLabel("الباسورد", { exact: true }).fill("password123");
    await page.getByRole("button", { name: "دخول" }).click();

    await expect(page).toHaveURL(/\/courses$/);
    await expect(page.getByText("December Cohort")).toBeVisible();
  });

  test("password fields have no placeholder and show aria-describedby hint only on sign-up and reset", async ({
    page,
  }) => {
    await page.goto("/login");
    const loginPassword = page.getByLabel("الباسورد", { exact: true });
    await expect(loginPassword).not.toHaveAttribute("placeholder");
    await expect(page.getByText("8 حروف على الأقل")).toHaveCount(0);

    await page.goto("/join/join-c1");
    const joinPassword = page.getByLabel("الباسورد", { exact: true });
    await expect(joinPassword).not.toHaveAttribute("placeholder");
    const joinHintId = await joinPassword.getAttribute("aria-describedby");
    expect(joinHintId).toBeTruthy();
    await expect(page.locator(`#${joinHintId}`)).toHaveText("8 حروف على الأقل");

    await page.goto("/reset?token_hash=sample");
    const resetPassword = page.getByLabel("الباسورد الجديد");
    await expect(resetPassword).not.toHaveAttribute("placeholder");
    const resetHintId = await resetPassword.getAttribute("aria-describedby");
    expect(resetHintId).toBeTruthy();
    await expect(page.locator(`#${resetHintId}`)).toHaveText("8 حروف على الأقل");
  });

  test("createResetLink returns no link for another admin's student, an admin account, or a student caller", async ({
    browser,
  }) => {
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();

    await adminPage.goto("/login");
    await adminPage.getByLabel("الإيميل").fill("admin1@example.com");
    await adminPage.getByLabel("الباسورد", { exact: true }).fill("password123");
    await adminPage.getByRole("button", { name: "دخول" }).click();
    await expect(adminPage).toHaveURL(/\/admin$/);

    await adminPage.goto(`/admin/cohorts/${SEEDED.c1Id}`);

    // Capture the Next-Action ID for createResetLink while admin1 calls it on s1's row.
    let actionId: string | null = null;
    adminPage.on("request", (req) => {
      if (req.method() === "POST" && req.headers()["next-action"]) {
        actionId = req.headers()["next-action"];
      }
    });

    const s1Row = adminPage.locator('[data-testid="student-row"]', {
      hasText: "s1@example.com",
    });
    await s1Row.getByRole("button", { name: "رابط تغيير الباسورد" }).click();
    await expect(s1Row.getByLabel("رابط تغيير الباسورد")).toBeVisible();
    expect(actionId).toBeTruthy();

    // 1. Another admin's student (s3, enrolled in c2 owned by admin2) -> refused, no link.
    const foreignRes = await adminContext.request.post(`/admin/cohorts/${SEEDED.c1Id}`, {
      headers: {
        "Next-Action": actionId!,
        Accept: "text/x-component",
        "Content-Type": "text/plain;charset=UTF-8",
      },
      data: JSON.stringify([SEEDED.s3Id]),
    });
    const foreignBody = await foreignRes.text();
    expect(foreignBody).toContain("forbidden");
    expect(foreignBody).not.toContain("/reset?token_hash=");

    // 2. An admin account (admin2) -> refused, no link.
    const adminTargetRes = await adminContext.request.post(`/admin/cohorts/${SEEDED.c1Id}`, {
      headers: {
        "Next-Action": actionId!,
        Accept: "text/x-component",
        "Content-Type": "text/plain;charset=UTF-8",
      },
      data: JSON.stringify([SEEDED.admin2Id]),
    });
    const adminTargetBody = await adminTargetRes.text();
    expect(adminTargetBody).toContain("forbidden");
    expect(adminTargetBody).not.toContain("/reset?token_hash=");

    // 3. Direct Server Action POST by a signed-in student (s1) -> refused, no link.
    const studentContext = await browser.newContext();
    const studentPage = await studentContext.newPage();
    await studentPage.goto("/login");
    await studentPage.getByLabel("الإيميل").fill("s1@example.com");
    await studentPage.getByLabel("الباسورد", { exact: true }).fill("password123");
    await studentPage.getByRole("button", { name: "دخول" }).click();
    await expect(studentPage).toHaveURL(/\/courses$/);

    const res = await studentContext.request.post(`/admin/cohorts/${SEEDED.c1Id}`, {
      headers: {
        "Next-Action": actionId!,
        Accept: "text/x-component",
        "Content-Type": "text/plain;charset=UTF-8",
      },
      data: JSON.stringify([SEEDED.s1Id]),
    });

    const body = await res.text();
    expect(body).not.toContain("/reset?token_hash=");

    await adminContext.close();
    await studentContext.close();
  });

  test("the secret key does not appear in any file under .next/static after build", async () => {
    const env = loadEnv();
    expect(env.SUPABASE_SECRET_KEY.length).toBeGreaterThan(10);

    const staticDir = path.resolve(process.cwd(), ".next", "static");
    expect(fs.existsSync(staticDir)).toBeTruthy();

    const walk = (dir: string): string[] => {
      const files: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) files.push(...walk(full));
        else files.push(full);
      }
      return files;
    };

    const files = walk(staticDir);
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      expect(content.includes(env.SUPABASE_SECRET_KEY)).toBe(false);
    }
  });
});
