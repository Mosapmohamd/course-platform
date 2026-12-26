import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { expect, test, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function env(name: string): string {
  if (process.env[name]) return process.env[name]!;
  const file = path.resolve(process.cwd(), ".env.local");
  if (fs.existsSync(file)) {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      if (line.startsWith(`${name}=`)) return line.slice(name.length + 1).trim();
    }
  }
  return "";
}

const ID = {
  admin1: "00000000-0000-4000-8000-000000000101",
  admin2: "00000000-0000-4000-8000-000000000102",
  s1: "00000000-0000-4000-8000-000000000201",
  s2: "00000000-0000-4000-8000-000000000202",
  s3: "00000000-0000-4000-8000-000000000203",
};
const MB = 1024 * 1024;
const HOUR = 3600_000;
const iso = (offset: number) => new Date(Date.now() + offset).toISOString();

const INSTRUCTIONS = [
  "اكتب دالة تجمع رقمين.",
  "",
  "| input | output |",
  "| --- | --- |",
  "| " + "a_very_long_value_".repeat(6) + " | 2 |",
  "",
  "```python",
  "def add(a, b):",
  "    return a + b  # " + "long comment ".repeat(20),
  "```",
  "",
  "[التوثيق](https://docs.python.org) [سيء](javascript:window.__xss=1)",
  "",
  "<script>window.__xss = 1</script>",
  '<img src="x" onerror="window.__xss = 1">',
].join("\n");

async function apiAs(email: string): Promise<SupabaseClient> {
  const client = createClient(
    env("NEXT_PUBLIC_SUPABASE_URL"),
    env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
  const { error } = await client.auth.signInWithPassword({ email, password: "password123" });
  if (error) throw error;
  return client;
}

async function signedIn(browser: Browser, email: string, landing: RegExp) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("الإيميل").fill(email);
  await page.getByLabel("الباسورد", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "دخول" }).click();
  await expect(page).toHaveURL(landing);
  await page.close();
  return context;
}

async function insert<T = { id: string }>(api: SupabaseClient, table: string, row: object): Promise<T> {
  const { data, error } = await api.from(table).insert(row).select().single();
  if (error) throw new Error(`${table}: ${error.message}`);
  return data as T;
}

let api: SupabaseClient;
let admin: BrowserContext;
let admin2: BrowserContext;
let s1: BrowserContext;
let s2: BrowserContext;
let suffix: string;
let courseId: string;
let lessonId: string;
let cohortId: string;
let sessionId: string;
let foreignSessionId: string;
let admin2SessionId: string;
const exercise = { id: "", opened: "" };
const task = { id: "" };
let s1FileId = "";
let s1FilePath = "";

/** A row's other actions sit behind its "more" button. */
async function openMore(item: Locator) {
  const more = item.getByRole("button", { name: /^المزيد/ });
  if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
}

test.describe.serial("exercises, tasks and answers", () => {
  test.beforeAll(async ({ browser }) => {
    suffix = `${Date.now()}-${crypto.randomUUID().slice(0, 5)}`;
    api = await apiAs("admin1@example.com");

    courseId = (await insert(api, "courses", { owner_id: ID.admin1, title: `تمارين ${suffix}` })).id;
    lessonId = (await insert(api, "lessons", { course_id: courseId, position: 1, title: `درس ${suffix}` })).id;
    const cohort = (course_id: string, name: string) =>
      insert(api, "cohorts", {
        course_id,
        name,
        meet_url: "https://meet.google.com/abc-defg-hij",
        join_code: crypto.randomUUID(),
      });
    cohortId = (await cohort(courseId, `دفعة ${suffix}`)).id;
    for (const user_id of [ID.s1, ID.s2, ID.s3]) {
      await insert(api, "enrollments", { cohort_id: cohortId, user_id, status: "active" });
    }
    const times = { starts_at: iso(-HOUR), ends_at: iso(2 * HOUR) };
    sessionId = (await insert(api, "sessions", { cohort_id: cohortId, lesson_id: lessonId, ...times })).id;

    // A session of another cohort that none of these students belong to.
    const otherCourse = (await insert(api, "courses", { owner_id: ID.admin1, title: `تاني ${suffix}` })).id;
    const otherLesson = (await insert(api, "lessons", { course_id: otherCourse, position: 1, title: "x" })).id;
    const otherCohort = (await cohort(otherCourse, `غريبة ${suffix}`)).id;
    foreignSessionId = (await insert(api, "sessions", { cohort_id: otherCohort, lesson_id: otherLesson, ...times })).id;

    // The other admin's own session: a page from which they can really call the actions.
    const api2 = await apiAs("admin2@example.com");
    const course2 = (await insert(api2, "courses", { owner_id: ID.admin2, title: `مدرس تاني ${suffix}` })).id;
    const lesson2 = (await insert(api2, "lessons", { course_id: course2, position: 1, title: "x" })).id;
    const cohort2 = await insert(api2, "cohorts", {
      course_id: course2,
      name: `دفعته ${suffix}`,
      meet_url: "https://meet.google.com/abc-defg-hij",
      join_code: crypto.randomUUID(),
    });
    admin2SessionId = (await insert(api2, "sessions", { cohort_id: cohort2.id, lesson_id: lesson2, ...times })).id;

    admin = await signedIn(browser, "admin1@example.com", /\/admin$/);
    admin2 = await signedIn(browser, "admin2@example.com", /\/admin$/);
    s1 = await signedIn(browser, "s1@example.com", /\/courses$/);
    s2 = await signedIn(browser, "s2@example.com", /\/courses$/);
  });

  test.afterAll(async () => {
    await Promise.all([admin, admin2, s1, s2].map((c) => c?.close()));
  });

  const cards = (page: Page) => page.getByTestId("student-activity");
  const card = (page: Page, title: string) => cards(page).filter({ hasText: title });
  const adminCard = (page: Page, title: string) =>
    page.getByTestId("session-activity").filter({ hasText: title });

  /** Reaches the session by clicking links, the way a student does. */
  async function openSession(context: BrowserContext) {
    const page = await context.newPage();
    await page.goto("/courses");
    await page.locator(`a[href="/s/${sessionId}"]`).click();
    await expect(page).toHaveURL(`/s/${sessionId}`);
    return page;
  }

  async function openAdminSession(context: BrowserContext) {
    const page = await context.newPage();
    await page.goto(`/admin/cohorts/${cohortId}`);
    await page.locator(`a[href="/admin/sessions/${sessionId}"]`).click();
    await expect(page).toHaveURL(`/admin/sessions/${sessionId}`);
    return page;
  }

  const xss = (page: Page) => page.evaluate(() => (window as never as { __xss?: number }).__xss);
  const noSideScroll = async (page: Page) =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  async function storedPaths(userId: string) {
    const { data, error } = await api.storage.from("submissions").list(`${exercise.opened}/${userId}`);
    if (error) throw error;
    return data.map((o) => `${exercise.opened}/${userId}/${o.name}`);
  }

  async function addActivity(page: Page, kind: "exercise" | "task", title: string, instructions: string) {
    const lesson = page.locator('[data-testid="lesson-row"]', { hasText: `درس ${suffix}` });
    await lesson.getByRole("button", { name: "إضافة تمرين أو تاسك" }).click();
    await lesson.getByLabel("النوع").selectOption(kind);
    await lesson.getByLabel("العنوان", { exact: true }).fill(title);
    await lesson.getByLabel("التعليمات").fill(instructions);
    await expect(lesson.getByTestId("markdown-preview")).toContainText(instructions.split("\n")[0]);
    await lesson.getByRole("button", { name: "حفظ", exact: true }).click();
    await expect(lesson.getByTestId("activity-row").filter({ hasText: title })).toBeVisible();
  }

  test("the admin adds, edits, reorders and deletes activities", async () => {
    const page = await admin.newPage();
    await page.goto(`/admin/courses/${courseId}`);
    const lesson = page.locator('[data-testid="lesson-row"]', { hasText: `درس ${suffix}` });
    const rows = lesson.getByTestId("activity-row");

    await lesson.getByRole("button", { name: "إضافة تمرين أو تاسك" }).click();
    await lesson.getByLabel("العنوان", { exact: true }).fill("مرفوض");
    await lesson.getByLabel("يقبل إجابة مكتوبة").uncheck();
    await lesson.getByLabel("يقبل ملفات").uncheck();
    await lesson.getByRole("button", { name: "حفظ", exact: true }).click();
    await expect(lesson.getByText("لازم تقبل إجابة مكتوبة أو ملفات")).toBeVisible();
    await lesson.getByRole("button", { name: "إلغاء" }).click();

    await addActivity(page, "exercise", "تمرين الجمع", INSTRUCTIONS);
    await addActivity(page, "task", "تاسك الأسبوع", "ابعت لينك Colab.");
    await addActivity(page, "exercise", "زيادة", "هتتمسح");

    await openMore(rows.filter({ hasText: "زيادة" }));
    await rows.filter({ hasText: "زيادة" }).getByRole("button", { name: "تحريك لأعلى" }).click();
    await expect(rows.nth(1)).toContainText("زيادة");
    await rows.nth(1).getByRole("button", { name: "تعديل" }).click();
    await lesson.getByLabel("العنوان", { exact: true }).fill("زيادة معدلة");
    await lesson.getByRole("button", { name: "حفظ", exact: true }).click();
    await expect(rows.nth(1)).toContainText("زيادة معدلة");
    await openMore(rows.nth(1));
    await rows.nth(1).getByRole("button", { name: "مسح" }).click();
    await rows.nth(1).getByRole("button", { name: "تأكيد المسح" }).click();
    await expect(rows).toHaveCount(2);

    const { data } = await api.from("activities").select("id, kind").eq("lesson_id", lessonId);
    exercise.id = data!.find((a) => a.kind === "exercise")!.id;
    task.id = data!.find((a) => a.kind === "task")!.id;
    await page.close();
  });

  test("nothing about an activity reaches a student before it is opened", async () => {
    const page = await s1.newPage();
    const response = await page.goto(`/s/${sessionId}`);
    const html = await response!.text();
    expect(html).not.toContain("تمرين الجمع");
    expect(html).not.toContain("اكتب دالة");
    await expect(page.getByText("لسه مفيش تمارين مفتوحة")).toBeVisible();
    const student = await apiAs("s1@example.com");
    expect((await student.from("activities").select("title").eq("lesson_id", lessonId)).data).toEqual([]);
    await page.close();
  });

  test("a task needs a deadline and an exercise opens without one", async () => {
    const page = await openAdminSession(admin);
    await adminCard(page, "تاسك الأسبوع").getByRole("button", { name: "فتح" }).click();
    await expect(adminCard(page, "تاسك الأسبوع").getByText("لازم تحدد ديدلاين للتاسك")).toBeVisible();

    await expect(adminCard(page, "تمرين الجمع").getByLabel("الديدلاين (بتوقيت القاهرة)")).toHaveCount(0);
    await adminCard(page, "تمرين الجمع").getByRole("button", { name: "فتح" }).click();
    await expect(adminCard(page, "تمرين الجمع").getByRole("button", { name: "قفل" })).toBeVisible();
    await expect(adminCard(page, "تمرين الجمع").getByTestId("submission-row")).toHaveCount(3);
    await expect(adminCard(page, "تمرين الجمع").getByTestId("counts")).toContainText("ما سلّمش: 3");

    const { data } = await api.from("session_activities").select("id, due_at").eq("session_id", sessionId);
    expect(data).toHaveLength(1);
    expect(data![0].due_at).toBeNull();
    exercise.opened = data![0].id;
    await page.close();
  });

  test("instructions render safely and fit 360 px", async () => {
    const page = await openSession(s1);
    await page.setViewportSize({ width: 360, height: 740 });
    const box = card(page, "تمرين الجمع");
    await expect(box.locator("table")).toBeVisible();
    await expect(box.locator("pre")).toHaveAttribute("dir", "ltr");
    expect(await box.locator("pre").evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
    await expect(box.locator("pre")).toContainText("    return a + b");
    const link = box.getByRole("link", { name: "التوثيق" });
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);
    await expect(box.getByRole("link", { name: "سيء" })).toHaveCount(0);
    await expect(box.locator("img, script")).toHaveCount(0);
    expect(await xss(page)).toBeUndefined();
    await noSideScroll(page);
    await page.close();
  });

  test("a half-written answer survives a reload and stays private to its student", async () => {
    const page = await openSession(s1);
    await card(page, "تمرين الجمع").getByLabel("إجابتك").fill("نص لسه مكتمل");
    await page.reload();
    await expect(card(page, "تمرين الجمع").getByLabel("إجابتك")).toHaveValue("نص لسه مكتمل");
    await expect(card(page, "تمرين الجمع").getByText("لسه ما اتبعتتش")).toBeVisible();

    // The second student on the same computer.
    const key = `draft:${ID.s1}:${exercise.opened}`;
    expect(await page.evaluate((k) => localStorage.getItem(k), key)).toBe("نص لسه مكتمل");
    const other = await openSession(s2);
    await other.evaluate(([k, v]) => localStorage.setItem(k, v), [key, "بتاعة زميلي"]);
    await other.reload();
    await expect(card(other, "تمرين الجمع").getByLabel("إجابتك")).toHaveValue("");
    await other.close();
    await page.close();
  });

  test("the page works when browser storage is unavailable", async () => {
    const page = await s2.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new Error("blocked");
        },
      });
    });
    await page.goto(`/s/${sessionId}`);
    await card(page, "تمرين الجمع").getByLabel("إجابتك").fill("من غير تخزين");
    await expect(card(page, "تمرين الجمع").getByLabel("إجابتك")).toHaveValue("من غير تخزين");
    await page.close();
  });

  test("a student submits text and a file with one double tap, then edits both", async () => {
    const page = await openSession(s1);
    const box = card(page, "تمرين الجمع");
    let sends = 0;
    page.on("request", (r) => {
      if (r.url().includes("/rpc/submit_work")) sends += 1;
    });
    await expect(box.getByText("الملفات اللي اخترتها مش بتتحفظ لو حدّثت الصفحة")).toBeVisible();
    await box.getByLabel("إجابتك").fill('الحل https://colab.research.google.com/x <script>window.__xss=1</script>');
    await box.getByLabel("ملفات الإجابة").setInputFiles({
      name: "حل.py", mimeType: "text/x-python", buffer: Buffer.from("print(1)"),
    });
    await box.getByRole("button", { name: "ابعت الإجابة" }).dblclick();
    await expect(box.getByText("وصلت إجابتك")).toBeVisible();
    await expect(box.getByText("متأخر")).toHaveCount(0);
    expect(sends).toBe(1);
    expect(await page.evaluate((k) => localStorage.getItem(k), `draft:${ID.s1}:${exercise.opened}`)).toBeNull();
    const [first] = await storedPaths(ID.s1);
    expect(first).toMatch(/\/[0-9a-f-]{36}\.py$/);

    await box.getByLabel("إجابتك").fill("الحل المعدل https://colab.research.google.com/x <script>window.__xss=1</script>");
    await box.getByRole("button", { name: "شيل حل.py" }).click();
    await box.getByLabel("ملفات الإجابة").setInputFiles({
      name: "حل 2.py", mimeType: "text/x-python", buffer: Buffer.from("print(2)"),
    });
    await box.getByRole("button", { name: "حدّث الإجابة" }).click();
    await expect(box.getByRole("link", { name: "تحميل حل 2.py" })).toBeVisible();
    await expect.poll(async () => (await storedPaths(ID.s1)).length).toBe(1);
    expect((await storedPaths(ID.s1))[0]).not.toBe(first);

    const { data } = await api.from("submission_files").select("id, storage_path, name").eq("storage_path", (await storedPaths(ID.s1))[0]);
    s1FileId = data![0].id;
    s1FilePath = data![0].storage_path;
    await page.close();
  });

  test("the admin sees who submitted, the text, the link and the file", async () => {
    // s3 answers and is then removed: the work stays visible and marked.
    const third = await apiAs("s3@example.com");
    const sent = await third.rpc("submit_work", { p_session_activity_id: exercise.opened, p_body: "إجابة قديمة", p_files: [] });
    expect(sent.error).toBeNull();
    await api.from("enrollments").update({ status: "removed" }).eq("cohort_id", cohortId).eq("user_id", ID.s3);

    const page = await openAdminSession(admin);
    const box = adminCard(page, "تمرين الجمع");
    await expect(box.getByTestId("counts")).toContainText("سلّم: 1");
    await expect(box.getByTestId("counts")).toContainText("ما سلّمش: 1");
    const rows = box.getByTestId("submission-row");
    await expect(rows).toHaveCount(3);
    await expect(rows.filter({ hasText: "مستبعد" })).toHaveCount(1);

    const mine = rows.filter({ hasText: "الحل المعدل" });
    await mine.locator("summary").click();
    await expect(mine.getByRole("link", { name: "https://colab.research.google.com/x" })).toHaveAttribute("target", "_blank");
    await expect(mine.getByText("<script>window.__xss=1</script>")).toBeVisible();
    expect(await xss(page)).toBeUndefined();
    const download = page.waitForEvent("download");
    await mine.getByRole("link", { name: "تحميل حل 2.py" }).click();
    expect((await download).suggestedFilename()).toBe("حل 2.py");
    await page.close();
  });

  test("a student cannot read another student's answer or file", async () => {
    const page = await openSession(s2);
    await expect(page.getByText("الحل المعدل")).toHaveCount(0);
    await expect(page.getByText("حل 2.py")).toHaveCount(0);
    expect((await s2.request.get(`/files/submission/${s1FileId}`, { maxRedirects: 0 })).status()).toBe(404);
    const other = await apiAs("s2@example.com");
    expect((await other.from("submissions").select("body").eq("user_id", ID.s1)).data).toEqual([]);
    expect((await other.storage.from("submissions").download(s1FilePath)).error).not.toBeNull();
    await page.close();
  });

  test("a file over 10 MB or a fourth file is refused before uploading", async () => {
    const page = await openSession(s2);
    const box = card(page, "تمرين الجمع");
    let uploads = 0;
    await page.route("**/storage/v1/object/submissions/**", async (route) => {
      uploads += 1;
      await route.continue();
    });
    const big = test.info().outputPath("big.bin");
    fs.writeFileSync(big, Buffer.alloc(10 * MB + 1));
    await box.getByLabel("ملفات الإجابة").setInputFiles(big);
    await expect(box.getByText("الملف أكبر من 10 ميجا")).toBeVisible();
    await expect(box.getByRole("button", { name: "ابعت الإجابة" })).toBeDisabled();
    await box.getByRole("button", { name: "شيل big.bin" }).click();
    const small = (name: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from("x") });
    await box.getByLabel("ملفات الإجابة").setInputFiles([small("1"), small("2"), small("3"), small("4")]);
    await expect(box.getByText("أقصى عدد 3 ملفات")).toBeVisible();
    expect(uploads).toBe(0);
    await page.close();
  });

  test("an unknown result keeps the text and the uploaded file", async () => {
    const page = await openSession(s2);
    const box = card(page, "تمرين الجمع");
    await page.route("**/rest/v1/rpc/submit_work", (route) => route.abort());
    await box.getByLabel("إجابتك").fill("نتيجة مجهولة");
    await box.getByLabel("ملفات الإجابة").setInputFiles({ name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
    await box.getByRole("button", { name: "ابعت الإجابة" }).click();
    await expect(box.getByText("مش متأكدين إن الإجابة وصلت")).toBeVisible();
    await expect(box.getByLabel("إجابتك")).toHaveValue("نتيجة مجهولة");
    expect(await storedPaths(ID.s2)).toHaveLength(1);
    await page.close();
  });

  test("a refused answer shows why, keeps the text and removes the upload", async () => {
    const page = await openSession(s2);
    const box = card(page, "تمرين الجمع");
    const before = await storedPaths(ID.s2);
    await box.getByLabel("إجابتك").fill("بعد القفل");
    await box.getByLabel("ملفات الإجابة").setInputFiles({ name: "b.txt", mimeType: "text/plain", buffer: Buffer.from("x") });

    // A refusal that leaves the activity open, so the upload can be deleted.
    await page.route("**/rest/v1/rpc/submit_work", (route) =>
      route.fulfill({
        status: 400,
        headers: { "access-control-allow-origin": "*" },
        json: { code: "P0001", message: "already_graded" },
      })
    );
    await box.getByRole("button", { name: "ابعت الإجابة" }).click();
    await expect(box.getByText("الإجابة اتصححت")).toBeVisible();
    await expect.poll(async () => (await storedPaths(ID.s2)).length).toBe(before.length);
    await expect(box.getByLabel("إجابتك")).toHaveValue("بعد القفل");
    await page.unroute("**/rest/v1/rpc/submit_work");

    // Closed by the admin while the page was open.
    const adminPage = await openAdminSession(admin);
    await adminCard(adminPage, "تمرين الجمع").getByRole("button", { name: "قفل" }).click();
    await expect(adminCard(adminPage, "تمرين الجمع").getByRole("button", { name: "فتح" })).toBeVisible();
    await box.getByRole("button", { name: "ابعت الإجابة" }).click();
    await expect(box.getByText("التمرين اتقفل")).toBeVisible();
    await expect(box.getByLabel("إجابتك")).toHaveValue("بعد القفل");

    // After a reload it is read-only, and the unsent text is still shown.
    await page.reload();
    await expect(box.getByRole("button", { name: "ابعت الإجابة" })).toHaveCount(0);
    await expect(box.getByText("بعد القفل")).toBeVisible();

    await adminCard(adminPage, "تمرين الجمع").getByRole("button", { name: "فتح" }).click();
    // Wait for the reopening itself: the count below is true while it is closed too,
    // and closing the page early leaves the activity closed for the later tests.
    await expect(adminCard(adminPage, "تمرين الجمع").getByRole("button", { name: "قفل" })).toBeVisible();
    await expect(adminCard(adminPage, "تمرين الجمع").getByTestId("counts")).toContainText("سلّم: 1");
    await adminPage.close();
    await page.close();
  });

  test("a first answer after the deadline is late and cannot be edited", async () => {
    const opened = await insert(api, "session_activities", { session_id: sessionId, activity_id: task.id, due_at: iso(-HOUR) });
    const page = await openSession(s2);
    const box = card(page, "تاسك الأسبوع");
    await expect(box.getByText("الديدلاين عدّى")).toBeVisible();
    await box.getByLabel("إجابتك").fill("متأخرة شوية");
    await box.getByRole("button", { name: "ابعت الإجابة" }).click();
    await expect(box.getByText("وصلت إجابتك")).toBeVisible();
    await expect(box.getByText("متأخر", { exact: true })).toBeVisible();
    await expect(box.getByLabel("إجابتك")).toHaveCount(0);
    await expect(box.getByText("متأخرة شوية")).toBeVisible();

    const adminPage = await openAdminSession(admin);
    await expect(adminCard(adminPage, "تاسك الأسبوع").getByTestId("counts")).toContainText("متأخر: 1");
    const deleting = await adminPage.context().newPage();
    await deleting.goto(`/admin/courses/${courseId}`);
    const row = deleting.getByTestId("activity-row").filter({ hasText: "تاسك الأسبوع" });
    await openMore(row);
    await row.getByRole("button", { name: "مسح" }).click();
    await row.getByRole("button", { name: "تأكيد المسح" }).click();
    await expect(row.getByText("مينفعش يتمسح")).toBeVisible();
    expect(opened.id).toBeTruthy();
    await deleting.close();
    await adminPage.close();
    await page.close();
  });

  test("a student or another admin cannot open or close through the Server Actions", async () => {
    // Capture the real action ids from the owner's clicks.
    const page = await openAdminSession(admin);
    const ids: string[] = [];
    page.on("request", (r) => {
      const id = r.headers()["next-action"];
      if (r.method() === "POST" && id) ids.push(id);
    });
    const box = adminCard(page, "تمرين الجمع");
    await box.getByRole("button", { name: "قفل" }).click();
    await box.getByRole("button", { name: "فتح" }).click();
    await expect(box.getByRole("button", { name: "قفل" })).toBeVisible();
    const [closeId, openId] = ids;

    const state = async () =>
      (await api.from("session_activities").select("closed_at").eq("id", exercise.opened).single()).data!.closed_at;
    const call = (context: BrowserContext, url: string, action: string, args: unknown[]) =>
      context.request.post(url, {
        headers: { "Next-Action": action, Accept: "text/x-component", "Content-Type": "text/plain;charset=UTF-8" },
        data: JSON.stringify(args),
      });

    const own = `/admin/sessions/${sessionId}`;
    // The other admin posts from their own session page, so the action itself
    // runs and refuses. A student has no page that holds these actions, so the
    // proof there is that nothing changes.
    const attempt = async (action: string, args: unknown[]) => {
      const before = await state();
      const other = await call(admin2, `/admin/sessions/${admin2SessionId}`, action, args);
      expect(await other.text()).toContain('"error":"not_found"');
      for (const url of [own, "/courses"]) {
        const student = await call(s1, url, action, args);
        expect(await student.text()).not.toContain('"ok":true');
      }
      expect(await state()).toBe(before);
    };

    await attempt(closeId, [exercise.opened]);
    expect(await state()).toBeNull();
    // The same request from the owner works, so the refusals above mean something.
    expect(await (await call(admin, own, closeId, [exercise.opened])).text()).toContain('"ok":true');
    expect(await state()).not.toBeNull();
    await attempt(openId, [{ sessionId, activityId: exercise.id }]);
    expect(await state()).not.toBeNull();
    await page.close();
  });

  test("malformed, foreign and removed sessions are real 404s; signed out goes to login", async ({ browser }) => {
    for (const url of ["/s/not-an-id", `/s/${foreignSessionId}`]) {
      expect((await s1.request.get(url)).status()).toBe(404);
    }
    expect((await admin2.request.get(`/admin/sessions/${sessionId}`)).status()).toBe(404);
    expect((await admin.request.get("/admin/sessions/not-an-id")).status()).toBe(404);

    await api.from("enrollments").update({ status: "removed" }).eq("cohort_id", cohortId).eq("user_id", ID.s2);
    expect((await s2.request.get(`/s/${sessionId}`)).status()).toBe(404);

    const signedOut = await browser.newContext();
    for (const url of [`/s/${sessionId}`, `/admin/sessions/${sessionId}`]) {
      const response = await signedOut.request.get(url, { maxRedirects: 0 });
      expect(response.status()).toBe(307);
      expect(response.headers().location).toContain(`/login?next=${encodeURIComponent(url)}`);
    }
    await signedOut.close();
  });

  test("the admin session page fits 360 px", async () => {
    const page = await admin.newPage();
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`/admin/sessions/${sessionId}`);
    await expect(page.getByTestId("session-activity").first()).toBeVisible();
    await noSideScroll(page);
    await page.close();
  });
});
