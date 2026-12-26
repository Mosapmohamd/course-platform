import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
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
  s1: "00000000-0000-4000-8000-000000000201",
};
const HOUR = 3600_000;
const iso = (offset: number) => new Date(Date.now() + offset).toISOString();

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

/** SQL on the local test database only. */
function sql(statement: string) {
  const container = execFileSync("docker", ["ps", "--filter", "name=supabase_db_", "--format", "{{.Names}}"])
    .toString()
    .split("\n")[0];
  execFileSync("docker", ["exec", container, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-c", statement]);
}

let api: SupabaseClient;
let admin: BrowserContext;
let student: BrowserContext;
let suffix: string;
/** Four lessons: finished, running, next, no date. */
let main: { courseId: string; cohortId: string; joinCode: string };
let sessionId: string;
let nextCourseId: string;
let idleCourseId: string;
let twoCohortsCourseId: string;
const title = (name: string) => `${name} ${suffix}`;

async function course(name: string) {
  return (await insert(api, "courses", { owner_id: ID.admin1, title: title(name) })).id;
}

async function lesson(courseId: string, position: number, name: string) {
  return (await insert(api, "lessons", { course_id: courseId, position, title: name })).id;
}

async function cohort(courseId: string, name: string) {
  const joinCode = crypto.randomUUID();
  const { id } = await insert(api, "cohorts", {
    course_id: courseId,
    name: title(name),
    meet_url: "https://meet.google.com/abc-defg-hij",
    join_code: joinCode,
  });
  return { id, joinCode };
}

async function session(cohortId: string, lessonId: string, from: number, to: number) {
  return (
    await insert(api, "sessions", { cohort_id: cohortId, lesson_id: lessonId, starts_at: iso(from), ends_at: iso(to) })
  ).id;
}

test.describe.serial("the new look and the session list", () => {
  test.beforeAll(async ({ browser }) => {
    suffix = `${Date.now()}-${crypto.randomUUID().slice(0, 5)}`;
    api = await apiAs("admin1@example.com");

    const courseId = await course("شكل");
    const done = await lesson(courseId, 1, "خلصانة");
    const running = await lesson(courseId, 2, "شغالة");
    const next = await lesson(courseId, 3, "الجاية");
    await lesson(courseId, 4, "من غير ميعاد");
    const group = await cohort(courseId, "دفعة شكل");
    main = { courseId, cohortId: group.id, joinCode: group.joinCode };
    await insert(api, "enrollments", { cohort_id: group.id, user_id: ID.s1, status: "active" });
    await session(group.id, done, -48 * HOUR, -46 * HOUR);
    sessionId = await session(group.id, running, -HOUR, 2 * HOUR);
    await session(group.id, next, 48 * HOUR, 50 * HOUR);
    await insert(api, "materials", {
      lesson_id: next, position: 1, title: "رابط", kind: "link", url: "https://example.com/a",
    });

    nextCourseId = await course("الجاية بس");
    const nextGroup = await cohort(nextCourseId, "دفعة");
    await session(nextGroup.id, await lesson(nextCourseId, 1, "قديمة"), -48 * HOUR, -46 * HOUR);
    await session(nextGroup.id, await lesson(nextCourseId, 2, "قريبة"), 24 * HOUR, 26 * HOUR);

    idleCourseId = await course("مفيش");
    const idleGroup = await cohort(idleCourseId, "دفعة");
    await session(idleGroup.id, await lesson(idleCourseId, 1, "قديمة"), -48 * HOUR, -46 * HOUR);

    twoCohortsCourseId = await course("دفعتين");
    const shared = await lesson(twoCohortsCourseId, 1, "مشتركة");
    const first = await cohort(twoCohortsCourseId, "الأولى");
    await cohort(twoCohortsCourseId, "التانية");
    await session(first.id, shared, -HOUR, HOUR);

    admin = await signedIn(browser, "admin1@example.com", /\/admin$/);
    student = await signedIn(browser, "s1@example.com", /\/courses$/);
  });

  test.afterAll(async () => {
    await Promise.all([admin, student].map((c) => c?.close()));
  });

  const row = (page: Page, name: string) => page.getByTestId("lesson-row").filter({ hasText: name });
  const toggle = (page: Page, name: string) => row(page, name).locator('[aria-controls^="lesson-panel-"]');
  const openCount = (page: Page) => page.locator('[aria-controls^="lesson-panel-"][aria-expanded="true"]');

  async function openCourse(courseId = main.courseId) {
    const page = await admin.newPage();
    await page.goto(`/admin/courses/${courseId}`);
    await expect(page.getByTestId("lesson-row").first()).toBeVisible();
    return page;
  }

  test("a row opens and closes, only one is open, and it works by keyboard", async () => {
    const page = await openCourse();
    await toggle(page, "خلصانة").focus();
    await page.keyboard.press("Enter");
    await expect(toggle(page, "خلصانة")).toHaveAttribute("aria-expanded", "true");
    await expect(openCount(page)).toHaveCount(1);
    await expect(row(page, "خلصانة").getByTestId("lesson-materials")).toBeVisible();
    await expect(row(page, "شغالة").getByTestId("lesson-materials")).toBeHidden();

    await page.keyboard.press("Space");
    await expect(toggle(page, "خلصانة")).toHaveAttribute("aria-expanded", "false");
    await expect(openCount(page)).toHaveCount(0);
    // Nothing inside a closed panel takes the focus.
    await page.keyboard.press("Tab");
    await expect(toggle(page, "شغالة")).toBeFocused();
    await page.close();
  });

  test("typed text survives closing and reopening a row", async () => {
    const page = await openCourse();
    const panel = row(page, "شغالة");
    await panel.getByRole("button", { name: "إضافة تمرين أو تاسك" }).click();
    await panel.getByLabel("العنوان", { exact: true }).fill("مسودة");
    await toggle(page, "شغالة").click();
    await expect(panel.getByLabel("العنوان", { exact: true })).toBeHidden();
    await toggle(page, "الجاية").click();
    await toggle(page, "شغالة").click();
    await expect(panel.getByLabel("العنوان", { exact: true })).toHaveValue("مسودة");
    await page.close();
  });

  test("changing visibility keeps the row open, and so does moving the lesson", async () => {
    const page = await openCourse();
    await toggle(page, "الجاية").click();
    const select = row(page, "الجاية").getByLabel("مين يشوفها");
    await select.selectOption("admin_only");
    await expect(select).toHaveValue("admin_only");
    await expect
      .poll(async () => (await api.from("materials").select("visibility").eq("title", "رابط").eq("visibility", "admin_only")).data?.length)
      .toBeGreaterThan(0);
    await expect(toggle(page, "الجاية")).toHaveAttribute("aria-expanded", "true");

    await row(page, "الجاية").getByRole("button", { name: "تحريك لأعلى", exact: true }).click();
    await expect(page.getByTestId("lesson-row").nth(1)).toContainText("الجاية");
    await expect(toggle(page, "الجاية")).toHaveAttribute("aria-expanded", "true");
    await expect(openCount(page)).toHaveCount(1);
    await row(page, "الجاية").getByRole("button", { name: "تحريك لأسفل", exact: true }).click();
    await expect(page.getByTestId("lesson-row").nth(2)).toContainText("الجاية");
    await page.close();
  });

  test("the running session is open, else the next one, else none", async () => {
    const running = await openCourse();
    await expect(toggle(running, "شغالة")).toHaveAttribute("aria-expanded", "true");
    await expect(openCount(running)).toHaveCount(1);
    await expect(row(running, "خلصانة").getByTestId("lesson-state")).toHaveText("خلصت");
    await expect(row(running, "شغالة").getByTestId("lesson-state")).toHaveText("شغالة دلوقتي");
    await expect(row(running, "من غير ميعاد").getByTestId("lesson-state")).toHaveText("الميعاد لسه ماتحددش");
    await expect(running.getByRole("button", { name: "انسخ لينك الانضمام" })).toBeVisible();
    await running.close();

    const next = await openCourse(nextCourseId);
    await expect(toggle(next, "قريبة")).toHaveAttribute("aria-expanded", "true");
    await expect(openCount(next)).toHaveCount(1);
    await next.close();

    const idle = await openCourse(idleCourseId);
    await expect(openCount(idle)).toHaveCount(0);
    await idle.close();
  });

  test("a course with two cohorts lists each one's date", async () => {
    const page = await openCourse(twoCohortsCourseId);
    const dates = row(page, "مشتركة").getByTestId("lesson-date");
    await expect(dates).toHaveCount(2);
    await expect(dates.nth(0)).toContainText(title("الأولى"));
    await expect(dates.nth(0).getByRole("link", { name: "افتح صفحة السيشن" })).toBeVisible();
    await expect(dates.nth(1)).toContainText(title("التانية"));
    await expect(dates.nth(1).getByRole("link", { name: "الميعاد لسه ماتحددش" })).toBeVisible();
    await expect(row(page, "مشتركة").getByTestId("lesson-state")).toHaveText("شغالة دلوقتي");
    await expect(page.getByRole("button", { name: "انسخ لينك الانضمام" })).toHaveCount(0);
    await page.close();
  });

  test("a failed session query leaves files and exercises usable", async () => {
    sql("alter table public.sessions rename column ends_at to ends_at_hidden");
    try {
      const page = await openCourse();
      await expect(page.getByText("مقدرناش نحمل السيشنات", { exact: false })).toBeVisible();
      await expect(openCount(page)).toHaveCount(0);
      await expect(page.getByTestId("lesson-date")).toHaveCount(0);
      await toggle(page, "الجاية").click();
      await expect(row(page, "الجاية").getByTestId("material-row")).toBeVisible();
      await expect(row(page, "الجاية").getByRole("button", { name: "إضافة تمرين أو تاسك" })).toBeEnabled();
      await page.close();
    } finally {
      sql("alter table public.sessions rename column ends_at_hidden to ends_at");
      // The API keeps its own copy of the schema: wait until it has the column again.
      sql("notify pgrst, 'reload schema'");
      await expect.poll(async () => (await api.from("sessions").select("ends_at").limit(1)).error).toBeNull();
      await expect
        .poll(async () => (await api.from("sessions").update({ ends_at: iso(HOUR) }).eq("id", crypto.randomUUID())).error)
        .toBeNull();
    }
  });

  test("the countdown turns to the running state by itself", async () => {
    const courseId = await course("عداد");
    const group = await cohort(courseId, "دفعة عداد");
    await insert(api, "enrollments", { cohort_id: group.id, user_id: ID.s1, status: "active" });
    const id = await session(group.id, await lesson(courseId, 1, "قربت"), 8_000, HOUR);
    const page = await student.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // A phone with the wrong clock: the server's time is what counts.
    await page.clock.setSystemTime(new Date(Date.now() + 24 * HOUR));
    await page.goto(`/s/${id}`);
    const box = page.getByTestId("countdown");
    await expect(box.getByRole("timer")).toBeVisible();
    await expect(box.locator("[aria-live]")).toHaveCount(0);
    await expect(box.getByText("السيشن شغالة دلوقتي")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("join-meet")).toHaveAttribute("data-live", "true");
    expect(errors).toEqual([]);
    await page.close();
  });

  test("a live refresh keeps the draft and the cursor and does not replay the arrival", async () => {
    const lessonId = (await api.from("sessions").select("lesson_id").eq("id", sessionId).single()).data!.lesson_id;
    const activity = async (name: string, position: number) =>
      (await insert(api, "activities", { lesson_id: lessonId, kind: "exercise", position, title: title(name), instructions: "x" })).id;
    const old = await activity("قديم", 1);
    const fresh = await activity("جديد", 2);
    await insert(api, "session_activities", { session_id: sessionId, activity_id: old });

    const page = await student.newPage();
    await page.addInitScript(() => {
      const seen = window as never as { __arrivals: number };
      seen.__arrivals = 0;
      document.addEventListener("animationstart", (event) => {
        if (event.animationName === "arrive") seen.__arrivals += 1;
      });
    });
    const arrivals = () => page.evaluate(() => (window as never as { __arrivals: number }).__arrivals);
    await page.goto(`/s/${sessionId}`);
    const card = (name: string) => page.getByTestId("student-activity").filter({ hasText: title(name) });
    const box = card("قديم").getByLabel("إجابتك");
    await box.fill("مسودة طويلة");
    await box.evaluate((e: HTMLTextAreaElement) => e.setSelectionRange(3, 3));

    await insert(api, "session_activities", { session_id: sessionId, activity_id: fresh });
    await expect(card("جديد")).toBeVisible({ timeout: 15_000 });
    await expect(page.locator(".arrive")).toHaveCount(0);
    expect(await arrivals()).toBe(1);

    await api.from("activities").update({ instructions: "تعليمات تانية" }).eq("id", old);
    await expect(card("قديم").getByText("تعليمات تانية")).toBeVisible({ timeout: 15_000 });
    expect(await arrivals()).toBe(1);
    await expect(box).toHaveValue("مسودة طويلة");
    await expect(box).toBeFocused();
    expect(await box.evaluate((e: HTMLTextAreaElement) => e.selectionStart)).toBe(3);
    await page.close();
  });

  test("no page scrolls sideways at 360 px", async ({ browser }) => {
    const noSideScroll = async (page: Page, url: string) => {
      await page.goto(url);
      await expect(page.locator("main, header").first()).toBeVisible();
      await page.waitForLoadState("networkidle");
      expect(await page.evaluate(() => document.documentElement.scrollWidth), url).toBeLessThanOrEqual(360);
    };
    const size = { width: 360, height: 740 };
    const anonymous = await browser.newContext({ viewport: size });
    const visitor = await anonymous.newPage();
    for (const url of ["/login", `/join/${main.joinCode}`, "/reset", "/nothing-here"]) {
      await noSideScroll(visitor, url);
    }
    await anonymous.close();

    const learner = await student.newPage();
    await learner.setViewportSize(size);
    for (const url of ["/courses", `/s/${sessionId}`]) await noSideScroll(learner, url);
    await learner.close();

    const teacher = await admin.newPage();
    await teacher.setViewportSize(size);
    for (const url of [
      "/admin",
      `/admin/courses/${main.courseId}`,
      `/admin/courses/${twoCohortsCourseId}`,
      `/admin/cohorts/${main.cohortId}`,
      `/admin/sessions/${sessionId}`,
    ]) {
      await noSideScroll(teacher, url);
    }
    await teacher.close();
  });

  test("with reduced motion nothing moves and the rows still work", async () => {
    const page = await admin.newPage();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/admin/courses/${main.courseId}`);
    await toggle(page, "الجاية").click();
    await expect(row(page, "الجاية").getByTestId("lesson-materials")).toBeVisible();
    await expect(row(page, "شغالة").getByTestId("lesson-materials")).toBeHidden();
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
    await page.close();
  });
});
