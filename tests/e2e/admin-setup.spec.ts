import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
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

function uid(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

const SEEDED = {
  course1Id: "10000000-0000-4000-8000-000000000101",
  c1Id: "40000000-0000-4000-8000-000000000101",
  s1Id: "00000000-0000-4000-8000-000000000201",
};

async function signInAs(page: Page, email: string, password = "password123") {
  await page.goto("/login");
  await page.getByLabel("الإيميل").fill(email);
  await page.getByLabel("الباسورد", { exact: true }).fill(password);
  await page.getByRole("button", { name: "دخول" }).click();
}

async function createCourseAndCohort(
  page: Page,
  opts: { courseTitle: string; cohortName: string; meetUrl?: string }
) {
  await page.goto("/admin");
  await page.getByLabel("اسم الكورس").fill(opts.courseTitle);
  await page.getByLabel("وصف الكورس").fill("وصف تجريبي للكورس");
  await page.getByRole("button", { name: "إضافة كورس" }).click();

  const courseLink = page.getByRole("link", { name: opts.courseTitle });
  await expect(courseLink).toBeVisible();
  const courseHref = await courseLink.getAttribute("href");
  expect(courseHref).toMatch(/^\/admin\/courses\/[0-9a-f-]+$/);
  const courseId = courseHref!.split("/").pop()!;

  await page.goto(courseHref!);
  await page.getByLabel("اسم الدفعة").fill(opts.cohortName);
  await page
    .getByLabel("رابط Google Meet")
    .fill(opts.meetUrl ?? "https://meet.google.com/abc-defg-hij");
  await page.getByRole("button", { name: "إضافة دفعة" }).click();

  const cohortLink = page.getByRole("link", { name: opts.cohortName });
  await expect(cohortLink).toBeVisible();
  const cohortHref = await cohortLink.getAttribute("href");
  expect(cohortHref).toMatch(/^\/admin\/cohorts\/[0-9a-f-]+$/);
  const cohortId = cohortHref!.split("/").pop()!;

  return { courseId, courseHref: courseHref!, cohortId, cohortHref: cohortHref! };
}

test.describe("Admin course, lesson, cohort and session setup", () => {
  test("admin sets up course, lessons, cohort and session; student joins, is removed, and is restored", async ({
    browser,
  }) => {
    const suffix = uid("setup");
    const courseTitle = `كورس ${suffix}`;
    const cohortName = `دفعة ${suffix}`;
    const studentEmail = `${suffix}@example.com`;
    const studentName = `طالب ${suffix}`;

    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    await signInAs(adminPage, "admin1@example.com");
    await expect(adminPage).toHaveURL(/\/admin$/);

    const { courseHref, cohortHref } = await createCourseAndCohort(adminPage, {
      courseTitle,
      cohortName,
    });

    // Add two lessons on the course page, rename one, and reorder.
    await adminPage.goto(courseHref);
    await adminPage.getByLabel("عنوان الدرس").fill("الدرس الأول");
    await adminPage.getByRole("button", { name: "إضافة درس" }).click();
    await expect(adminPage.getByText("الدرس الأول")).toBeVisible();

    await adminPage.getByLabel("عنوان الدرس").fill("الدرس الثاني");
    await adminPage.getByRole("button", { name: "إضافة درس" }).click();
    await expect(adminPage.getByText("الدرس الثاني")).toBeVisible();

    // Open a second tab on the same cohort before scheduling so we can verify
    // the server's lesson_already_scheduled check on a stale/concurrent submit.
    const secondAdminPage = await adminContext.newPage();
    await secondAdminPage.goto(cohortHref);

    // Open cohort page and schedule a session.
    await adminPage.goto(cohortHref);
    await adminPage.getByLabel("الدرس").selectOption({ label: "الدرس الأول" });
    await adminPage.getByLabel("بداية السيشن").fill("2026-12-27T19:00");
    await adminPage.getByLabel("نهاية السيشن").fill("2026-12-27T22:00");
    await adminPage.getByRole("button", { name: "إضافة سيشن" }).click();
    await expect(adminPage.getByText("الدرس الأول").first()).toBeVisible();

    // Scheduling the same lesson a second time from the stale tab is refused by the server.
    await secondAdminPage.getByLabel("الدرس").selectOption({ label: "الدرس الأول" });
    await secondAdminPage.getByLabel("بداية السيشن").fill("2026-12-28T19:00");
    await secondAdminPage.getByLabel("نهاية السيشن").fill("2026-12-28T22:00");
    await secondAdminPage.getByRole("button", { name: "إضافة سيشن" }).click();
    await expect(
      secondAdminPage.getByText("الدرس ده متجدول بالفعل في الدفعة دي")
    ).toBeVisible();
    await secondAdminPage.close();

    // Read the join link.
    const joinUrl = await adminPage.getByLabel("رابط الانضمام").inputValue();
    expect(joinUrl).toContain("/join/");

    // New student joins using the link.
    const studentContext = await browser.newContext();
    const studentPage = await studentContext.newPage();
    await studentPage.goto(joinUrl);
    await studentPage.getByLabel("الاسم الكامل").fill(studentName);
    await studentPage.getByLabel("الإيميل").fill(studentEmail);
    await studentPage.getByLabel("الباسورد", { exact: true }).fill("password123");
    await studentPage.getByRole("button", { name: "إنشاء حساب والانضمام" }).click();
    await expect(studentPage).toHaveURL(/\/courses$/);
    await expect(studentPage.getByText(cohortName)).toBeVisible();

    // Admin reloads cohort page, sees the student, removes them with confirmation.
    await adminPage.reload();
    const studentRow = adminPage.locator('[data-testid="student-row"]', {
      hasText: studentEmail,
    });
    await expect(studentRow).toBeVisible();

    await studentRow.getByRole("button", { name: "استبعاد" }).click();
    await expect(adminPage.getByText(/شغله|محفوظة/)).toBeVisible();
    await studentRow.getByRole("button", { name: "تأكيد الاستبعاد" }).click();

    await expect(studentRow.getByText("مستبعد")).toBeVisible();
    await expect(studentRow.getByRole("button", { name: "استعادة" })).toBeVisible();

    // Removed student sees no cohort on /courses.
    await studentPage.goto("/courses");
    await expect(studentPage.getByText(cohortName)).toHaveCount(0);
    await expect(
      studentPage.getByText("لسه مش منضم لأي دفعة حالياً.")
    ).toBeVisible();

    // Admin restores the student -> student sees the cohort again.
    await studentRow.getByRole("button", { name: "استعادة" }).click();
    await expect(studentRow.getByRole("button", { name: "استبعاد" })).toBeVisible();

    await studentPage.goto("/courses");
    await expect(studentPage.getByText(cohortName)).toBeVisible();

    await adminContext.close();
    await studentContext.close();
  });

  test("replacing a join code invalidates the old link (bad_code) and enables the new one", async ({
    browser,
  }) => {
    const suffix = uid("replace");
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    await signInAs(adminPage, "admin1@example.com");
    await expect(adminPage).toHaveURL(/\/admin$/);

    const { cohortHref } = await createCourseAndCohort(adminPage, {
      courseTitle: `كورس ${suffix}`,
      cohortName: `دفعة ${suffix}`,
    });

    await adminPage.goto(cohortHref);
    const oldJoinUrl = await adminPage.getByLabel("رابط الانضمام").inputValue();

    await adminPage.getByRole("button", { name: "تغيير رابط الانضمام" }).click();
    await adminPage.getByRole("button", { name: "تأكيد تغيير الرابط" }).click();

    await expect(adminPage.getByLabel("رابط الانضمام")).not.toHaveValue(oldJoinUrl);
    const newJoinUrl = await adminPage.getByLabel("رابط الانضمام").inputValue();

    // Old link shows bad_code.
    const studentContext = await browser.newContext();
    const studentPage = await studentContext.newPage();
    await studentPage.goto(oldJoinUrl);
    await studentPage.getByLabel("الاسم الكامل").fill("طالب رابط قديم");
    await studentPage.getByLabel("الإيميل").fill(`${suffix}-old@example.com`);
    await studentPage.getByLabel("الباسورد", { exact: true }).fill("password123");
    await studentPage.getByRole("button", { name: "إنشاء حساب والانضمام" }).click();
    await expect(studentPage.getByText("رابط الانضمام ده غير صحيح")).toBeVisible();

    // New link works.
    await studentPage.goto(newJoinUrl);
    await studentPage.getByLabel("الاسم الكامل").fill("طالب رابط جديد");
    await studentPage.getByLabel("الإيميل").fill(`${suffix}-new@example.com`);
    await studentPage.getByLabel("الباسورد", { exact: true }).fill("password123");
    await studentPage.getByRole("button", { name: "إنشاء حساب والانضمام" }).click();
    await expect(studentPage).toHaveURL(/\/courses$/);

    await adminContext.close();
    await studentContext.close();
  });

  test("a closed cohort refuses a new student and accepts one after reopening", async ({
    browser,
  }) => {
    const suffix = uid("toggle");
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    await signInAs(adminPage, "admin1@example.com");
    await expect(adminPage).toHaveURL(/\/admin$/);

    const { cohortHref } = await createCourseAndCohort(adminPage, {
      courseTitle: `كورس ${suffix}`,
      cohortName: `دفعة ${suffix}`,
    });

    await adminPage.goto(cohortHref);
    const joinUrl = await adminPage.getByLabel("رابط الانضمام").inputValue();

    // Close joining.
    await adminPage.getByRole("button", { name: "قفل الانضمام" }).click();
    await expect(adminPage.getByRole("button", { name: "فتح الانضمام" })).toBeVisible();

    // New student is refused.
    const studentContext = await browser.newContext();
    const studentPage = await studentContext.newPage();
    await studentPage.goto(joinUrl);
    await studentPage.getByLabel("الاسم الكامل").fill("طالب مقفول");
    await studentPage.getByLabel("الإيميل").fill(`${suffix}@example.com`);
    await studentPage.getByLabel("الباسورد", { exact: true }).fill("password123");
    await studentPage.getByRole("button", { name: "إنشاء حساب والانضمام" }).click();
    await expect(studentPage.getByText("الانضمام للدفعة دي مقفول حالياً")).toBeVisible();

    // Reopen joining.
    await adminPage.getByRole("button", { name: "فتح الانضمام" }).click();
    await expect(adminPage.getByRole("button", { name: "قفل الانضمام" })).toBeVisible();

    // Same student can now join.
    await studentPage.getByRole("button", { name: "إنشاء حساب والانضمام" }).click();
    await expect(studentPage).toHaveURL(/\/courses$/);

    await adminContext.close();
    await studentContext.close();
  });

  test("Cairo time is preserved under America/New_York browser timezone and cross-midnight sessions are accepted", async ({
    browser,
  }) => {
    const suffix = uid("tz");
    const adminContext = await browser.newContext({
      timezoneId: "America/New_York",
    });
    const adminPage = await adminContext.newPage();
    await signInAs(adminPage, "admin1@example.com");
    await expect(adminPage).toHaveURL(/\/admin$/);

    const { courseHref, cohortHref } = await createCourseAndCohort(adminPage, {
      courseTitle: `كورس ${suffix}`,
      cohortName: `دفعة ${suffix}`,
    });

    await adminPage.goto(courseHref);
    await adminPage.getByLabel("عنوان الدرس").fill("سيشن الأحد");
    await adminPage.getByRole("button", { name: "إضافة درس" }).click();
    await expect(adminPage.getByText("سيشن الأحد")).toBeVisible();

    await adminPage.getByLabel("عنوان الدرس").fill("سيشن نص الليل");
    await adminPage.getByRole("button", { name: "إضافة درس" }).click();
    await expect(adminPage.getByText("سيشن نص الليل")).toBeVisible();

    await adminPage.goto(cohortHref);
    await expect(adminPage.getByText("بتوقيت القاهرة").first()).toBeVisible();

    // Save Sunday 27 December 2026, 19:00 -> 22:00.
    await adminPage.getByLabel("الدرس").selectOption({ label: "سيشن الأحد" });
    await adminPage.getByLabel("بداية السيشن").fill("2026-12-27T19:00");
    await adminPage.getByLabel("نهاية السيشن").fill("2026-12-27T22:00");
    await adminPage.getByRole("button", { name: "إضافة سيشن" }).click();

    const sundayCard = adminPage.locator('[data-testid="session-row"]', {
      hasText: "سيشن الأحد",
    });
    await expect(sundayCard).toContainText("الأحد");
    await expect(sundayCard).toContainText("27");
    await expect(sundayCard).toContainText("2026");
    await expect(sundayCard).toContainText("19:00");

    // Editing shows the exact same local time (2026-12-27T19:00).
    await sundayCard.getByRole("button", { name: "تعديل" }).click();
    await expect(sundayCard.getByLabel("بداية السيشن")).toHaveValue("2026-12-27T19:00");
    await expect(sundayCard.getByLabel("نهاية السيشن")).toHaveValue("2026-12-27T22:00");
    await sundayCard.getByRole("button", { name: "إلغاء" }).click();

    // Cross-midnight session: 21:00 to 00:30 next day is accepted.
    await adminPage.getByLabel("الدرس").selectOption({ label: "سيشن نص الليل" });
    await adminPage.getByLabel("بداية السيشن").fill("2026-12-27T21:00");
    await adminPage.getByLabel("نهاية السيشن").fill("2026-12-28T00:30");
    await adminPage.getByRole("button", { name: "إضافة سيشن" }).click();

    const midnightCard = adminPage.locator('[data-testid="session-row"]', {
      hasText: "سيشن نص الليل",
    });
    await expect(midnightCard).toBeVisible();
    await expect(midnightCard).toContainText("21:00");
    await expect(midnightCard).toContainText("00:30");

    await adminContext.close();
  });

  test("admin2 gets 404 on admin1 course/cohort and cannot mutate them via direct Server Actions", async ({
    browser,
  }) => {
    const suffix = uid("iso");
    const env = loadEnv();
    const adminApi = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Capture action IDs using admin2 on admin2's own disposable course & cohort.
    const admin2Context = await browser.newContext();
    const admin2Page = await admin2Context.newPage();
    await signInAs(admin2Page, "admin2@example.com");
    await expect(admin2Page).toHaveURL(/\/admin$/);

    // 1. admin2 opening admin1's course or cohort gets HTTP 404.
    const courseRes = await admin2Page.goto(`/admin/courses/${SEEDED.course1Id}`);
    expect(courseRes?.status()).toBe(404);
    await expect(admin2Page.getByText("الصفحة غير موجودة")).toBeVisible();

    const cohortRes = await admin2Page.goto(`/admin/cohorts/${SEEDED.c1Id}`);
    expect(cohortRes?.status()).toBe(404);
    await expect(admin2Page.getByText("الصفحة غير موجودة")).toBeVisible();

    // 2. Capture Next-Action IDs for saveLesson, replaceJoinCode, and removeStudent.
    const { courseHref, cohortHref } = await createCourseAndCohort(admin2Page, {
      courseTitle: `كورس عزل ${suffix}`,
      cohortName: `دفعة عزل ${suffix}`,
    });

    let saveLessonActionId: string | null = null;
    admin2Page.on("request", (req) => {
      if (req.method() === "POST" && req.headers()["next-action"]) {
        saveLessonActionId = req.headers()["next-action"];
      }
    });
    await admin2Page.goto(courseHref);
    await admin2Page.getByLabel("عنوان الدرس").fill("درس مؤقت");
    await admin2Page.getByRole("button", { name: "إضافة درس" }).click();
    await expect(admin2Page.getByText("درس مؤقت")).toBeVisible();
    expect(saveLessonActionId).toBeTruthy();

    let replaceCodeActionId: string | null = null;
    admin2Page.on("request", (req) => {
      if (req.method() === "POST" && req.headers()["next-action"]) {
        replaceCodeActionId = req.headers()["next-action"];
      }
    });
    await admin2Page.goto(cohortHref);
    const joinUrl2 = await admin2Page.getByLabel("رابط الانضمام").inputValue();
    await admin2Page.getByRole("button", { name: "تغيير رابط الانضمام" }).click();
    await admin2Page.getByRole("button", { name: "تأكيد تغيير الرابط" }).click();
    await expect(admin2Page.getByLabel("رابط الانضمام")).not.toHaveValue(joinUrl2);
    expect(replaceCodeActionId).toBeTruthy();

    // Enroll a disposable student in admin2's cohort to capture removeStudent action ID.
    const updatedJoinUrl2 = await admin2Page.getByLabel("رابط الانضمام").inputValue();
    const sCtx = await browser.newContext();
    const sPage = await sCtx.newPage();
    await sPage.goto(updatedJoinUrl2);
    await sPage.getByLabel("الاسم الكامل").fill("طالب مؤقت");
    await sPage.getByLabel("الإيميل").fill(`${suffix}-s@example.com`);
    await sPage.getByLabel("الباسورد", { exact: true }).fill("password123");
    await sPage.getByRole("button", { name: "إنشاء حساب والانضمام" }).click();
    await expect(sPage).toHaveURL(/\/courses$/);
    await sCtx.close();

    await admin2Page.reload();
    let removeStudentActionId: string | null = null;
    admin2Page.on("request", (req) => {
      if (req.method() === "POST" && req.headers()["next-action"]) {
        removeStudentActionId = req.headers()["next-action"];
      }
    });
    const tempRow = admin2Page.locator('[data-testid="student-row"]', {
      hasText: `${suffix}-s@example.com`,
    });
    await tempRow.getByRole("button", { name: "استبعاد" }).click();
    await tempRow.getByRole("button", { name: "تأكيد الاستبعاد" }).click();
    await expect(tempRow.getByText("مستبعد")).toBeVisible();
    expect(removeStudentActionId).toBeTruthy();

    // Snapshot admin1's seeded cohort join_code before attack.
    const { data: beforeC1 } = await adminApi
      .from("cohorts")
      .select("join_code")
      .eq("id", SEEDED.c1Id)
      .single();

    // 3. Call saveLesson, removeStudent, replaceJoinCode as admin2 with admin1's IDs.
    const foreignLessonTitle = `اختراق-${suffix}`;
    await admin2Context.request.post(courseHref, {
      headers: {
        "Next-Action": saveLessonActionId!,
        Accept: "text/x-component",
        "Content-Type": "text/plain;charset=UTF-8",
      },
      data: JSON.stringify([
        { courseId: SEEDED.course1Id, title: foreignLessonTitle, position: 99 },
      ]),
    });

    await admin2Context.request.post(cohortHref, {
      headers: {
        "Next-Action": replaceCodeActionId!,
        Accept: "text/x-component",
        "Content-Type": "text/plain;charset=UTF-8",
      },
      data: JSON.stringify([SEEDED.c1Id]),
    });

    await admin2Context.request.post(cohortHref, {
      headers: {
        "Next-Action": removeStudentActionId!,
        Accept: "text/x-component",
        "Content-Type": "text/plain;charset=UTF-8",
      },
      data: JSON.stringify([SEEDED.c1Id, SEEDED.s1Id]),
    });

    // 4. Verify nothing changed on admin1's course/cohort/enrollments.
    const { data: afterC1 } = await adminApi
      .from("cohorts")
      .select("join_code")
      .eq("id", SEEDED.c1Id)
      .single();
    expect(afterC1?.join_code).toBe(beforeC1?.join_code);

    // Sign in as admin1 to check lessons and s1 enrollment via UI.
    const admin1Context = await browser.newContext();
    const admin1Page = await admin1Context.newPage();
    await signInAs(admin1Page, "admin1@example.com");
    await expect(admin1Page).toHaveURL(/\/admin$/);
    await admin1Page.goto(`/admin/courses/${SEEDED.course1Id}`);
    await expect(admin1Page.getByText(foreignLessonTitle)).toHaveCount(0);

    await admin1Page.goto(`/admin/cohorts/${SEEDED.c1Id}`);
    const s1Row = admin1Page.locator('[data-testid="student-row"]', {
      hasText: "s1@example.com",
    });
    await expect(s1Row.getByRole("button", { name: "استبعاد" })).toBeVisible();

    await admin2Context.close();
    await admin1Context.close();
  });

  test("a student calling saveCourse directly is refused and no row is created", async ({
    browser,
  }) => {
    const suffix = uid("student-attack");

    // Capture saveCourse Next-Action ID from admin1 creating a disposable course.
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    await signInAs(adminPage, "admin1@example.com");
    await expect(adminPage).toHaveURL(/\/admin$/);

    let saveCourseActionId: string | null = null;
    adminPage.on("request", (req) => {
      if (req.method() === "POST" && req.headers()["next-action"]) {
        saveCourseActionId = req.headers()["next-action"];
      }
    });

    await adminPage.getByLabel("اسم الكورس").fill(`كورس مرجعي ${suffix}`);
    await adminPage.getByRole("button", { name: "إضافة كورس" }).click();
    await expect(adminPage.getByText(`كورس مرجعي ${suffix}`)).toBeVisible();
    expect(saveCourseActionId).toBeTruthy();

    // Sign in as student s1 and POST directly to saveCourse.
    const studentContext = await browser.newContext();
    const studentPage = await studentContext.newPage();
    await signInAs(studentPage, "s1@example.com");
    await expect(studentPage).toHaveURL(/\/courses$/);

    const forgedTitle = `كورس طالب ${suffix}`;
    const res = await studentContext.request.post("/admin", {
      headers: {
        "Next-Action": saveCourseActionId!,
        Accept: "text/x-component",
        "Content-Type": "text/plain;charset=UTF-8",
      },
      data: JSON.stringify([{ title: forgedTitle, description: "" }]),
    });

    // Proxy or requireAdmin refuses the student (non-2xx status) and creates no row.
    expect(res.ok()).toBe(false);
    const body = await res.text();
    expect(body).not.toContain('"ok":true');

    // Confirm no course row was created in the DB (check via admin1 page).
    await adminPage.reload();
    await expect(adminPage.getByText(forgedTitle)).toHaveCount(0);

    await adminContext.close();
    await studentContext.close();
  });

  test("link navigation updates default lesson selection, hides form when all lessons are scheduled, and clears transient state", async ({
    browser,
  }) => {
    const suffix = uid("nav-state");
    const courseTitle = `كورس تنقل ${suffix}`;
    const cohortName = `دفعة تنقل ${suffix}`;

    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    await signInAs(adminPage, "admin1@example.com");
    await expect(adminPage).toHaveURL(/\/admin$/);

    // 1. Create a course and cohort with NO lessons yet, navigating by clicking links.
    await adminPage.getByLabel("اسم الكورس").fill(courseTitle);
    await adminPage.getByRole("button", { name: "إضافة كورس" }).click();
    await adminPage.getByRole("link", { name: courseTitle }).click();
    await expect(adminPage).toHaveURL(/\/admin\/courses\/[0-9a-f-]+$/);

    await adminPage.getByLabel("اسم الدفعة").fill(cohortName);
    await adminPage
      .getByLabel("رابط Google Meet")
      .fill("https://meet.google.com/nav-test-abc");
    await adminPage.getByRole("button", { name: "إضافة دفعة" }).click();

    // Click into the cohort page (no lessons exist yet).
    await adminPage.getByRole("link", { name: cohortName }).click();
    await expect(adminPage).toHaveURL(/\/admin\/cohorts\/[0-9a-f-]+$/);
    await expect(
      adminPage.getByText("أضف دروس للكورس الأول عشان تقدر تجدول سيشنات.")
    ).toBeVisible();

    // 2. Click the course breadcrumb link, add Lesson 1, then click back to the cohort link.
    await adminPage.getByRole("link", { name: courseTitle }).click();
    await expect(adminPage).toHaveURL(/\/admin\/courses\/[0-9a-f-]+$/);
    await adminPage.getByLabel("عنوان الدرس").fill("الدرس الأول");
    await adminPage.getByRole("button", { name: "إضافة درس" }).click();
    await expect(adminPage.getByText("الدرس الأول")).toBeVisible();

    await adminPage.getByRole("link", { name: cohortName }).click();
    await expect(adminPage).toHaveURL(/\/admin\/cohorts\/[0-9a-f-]+$/);

    // 3. Submit add-session WITHOUT touching the dropdown (must not send empty lessonId).
    await adminPage.getByLabel("بداية السيشن").fill("2026-12-27T19:00");
    await adminPage.getByLabel("نهاية السيشن").fill("2026-12-27T21:00");
    await adminPage.getByRole("button", { name: "إضافة سيشن" }).click();

    await expect(
      adminPage.locator('[data-testid="session-row"]', { hasText: "الدرس الأول" })
    ).toBeVisible();

    // Since all lessons are now scheduled, the form is replaced by the Arabic message.
    await expect(
      adminPage.getByText("كل دروس الكورس متجدولة بالفعل في الدفعة دي.")
    ).toBeVisible();
    await expect(adminPage.getByRole("button", { name: "إضافة سيشن" })).toHaveCount(0);

    // 4. Add a second lesson via link navigation and verify it is auto-selected.
    await adminPage.getByRole("link", { name: courseTitle }).click();
    await adminPage.getByLabel("عنوان الدرس").fill("الدرس الثاني");
    await adminPage.getByRole("button", { name: "إضافة درس" }).click();
    await expect(adminPage.getByText("الدرس الثاني")).toBeVisible();

    await adminPage.getByRole("link", { name: cohortName }).click();
    await expect(adminPage.getByRole("button", { name: "إضافة سيشن" })).toBeVisible();
    await adminPage.getByLabel("بداية السيشن").fill("2026-12-28T19:00");
    await adminPage.getByLabel("نهاية السيشن").fill("2026-12-28T21:00");
    await adminPage.getByRole("button", { name: "إضافة سيشن" }).click();
    await expect(
      adminPage.locator('[data-testid="session-row"]', { hasText: "الدرس الثاني" })
    ).toBeVisible();

    // 5. Enroll a student, trigger transient UI states ("تم الحفظ", open confirmations, reset link),
    //    leave via link and return via link -> none of those transient states remain.
    const joinUrl = await adminPage.getByLabel("رابط الانضمام").inputValue();
    const sCtx = await browser.newContext();
    const sPage = await sCtx.newPage();
    await sPage.goto(joinUrl);
    await sPage.getByLabel("الاسم الكامل").fill("طالب حالة");
    await sPage.getByLabel("الإيميل").fill(`${suffix}@example.com`);
    await sPage.getByLabel("الباسورد", { exact: true }).fill("password123");
    await sPage.getByRole("button", { name: "إنشاء حساب والانضمام" }).click();
    await expect(sPage).toHaveURL(/\/courses$/);
    await sCtx.close();

    // Navigate away and back via link so the new student appears.
    await adminPage.getByRole("link", { name: courseTitle }).click();
    await adminPage.getByRole("link", { name: cohortName }).click();

    // Trigger "تم الحفظ" on cohort details form.
    await adminPage.getByRole("button", { name: "حفظ بيانات الدفعة" }).click();
    await expect(adminPage.getByText("تم الحفظ")).toBeVisible();

    // Open replace-join-code confirmation panel.
    await adminPage.getByRole("button", { name: "تغيير رابط الانضمام" }).click();
    await expect(adminPage.getByRole("button", { name: "تأكيد تغيير الرابط" })).toBeVisible();

    // Generate a password reset link AND open remove-student confirmation panel.
    const studentRow = adminPage.locator('[data-testid="student-row"]', {
      hasText: `${suffix}@example.com`,
    });
    await studentRow.getByRole("button", { name: "رابط تغيير الباسورد" }).click();
    await expect(studentRow.getByLabel("رابط تغيير الباسورد")).toBeVisible();
    await studentRow.getByRole("button", { name: "استبعاد" }).click();
    await expect(studentRow.getByRole("button", { name: "تأكيد الاستبعاد" })).toBeVisible();

    // Leave via course link and return via cohort link.
    await adminPage.getByRole("link", { name: courseTitle }).click();
    await expect(adminPage).toHaveURL(/\/admin\/courses\/[0-9a-f-]+$/);
    await adminPage.getByRole("link", { name: cohortName }).click();
    await expect(adminPage).toHaveURL(/\/admin\/cohorts\/[0-9a-f-]+$/);

    await expect(adminPage.getByText("تم الحفظ")).toHaveCount(0);
    await expect(adminPage.getByRole("button", { name: "تأكيد تغيير الرابط" })).toHaveCount(0);
    await expect(adminPage.getByRole("button", { name: "تأكيد الاستبعاد" })).toHaveCount(0);
    await expect(adminPage.getByLabel("رابط تغيير الباسورد")).toHaveCount(0);

    await adminContext.close();
  });
});
