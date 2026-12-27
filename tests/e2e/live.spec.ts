import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { formatCairo } from "../../lib/time";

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

const SITE = (env("SITE_URL") || "http://127.0.0.1:3000").replace(/\/+$/, "");
const ID = {
  admin1: "00000000-0000-4000-8000-000000000101",
  s1: "00000000-0000-4000-8000-000000000201",
  s2: "00000000-0000-4000-8000-000000000202",
};
const HOUR = 3600_000;
const iso = (offset: number) => new Date(Date.now() + offset).toISOString();
const COHORT_MEET = "https://meet.google.com/abc-defg-hij";
const OWN_MEET = "https://meet.google.com/own-link-xyz";
const fixture = (name: string) => fs.readFileSync(path.resolve("tests/fixtures", name));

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

async function update(api: SupabaseClient, table: string, id: string, values: object) {
  const { error } = await api.from(table).update(values).eq("id", id);
  if (error) throw new Error(`${table}: ${error.message}`);
}

let api: SupabaseClient;
let admin: BrowserContext;
let s1: BrowserContext;
let s2: BrowserContext;
let suffix: string;
let cohortId: string;
let sessionId: string;
let laterSessionId: string;
let startsAt: string;
let exerciseId: string;
let taskId: string;
let lessonTitle: string;
let exerciseTitle: string;
let taskTitle: string;

test.describe.serial("session page, live refresh and messages", () => {
  test.beforeAll(async ({ browser }) => {
    suffix = `${Date.now()}-${crypto.randomUUID().slice(0, 5)}`;
    lessonTitle = `لايف ${suffix}`;
    exerciseTitle = `تمرين لايف ${suffix}`;
    taskTitle = `تاسك لايف ${suffix}`;
    api = await apiAs("admin1@example.com");

    const course = await insert(api, "courses", { owner_id: ID.admin1, title: `لايف ${suffix}` });
    const lesson = await insert(api, "lessons", { course_id: course.id, position: 1, title: lessonTitle });
    const later = await insert(api, "lessons", { course_id: course.id, position: 2, title: `الجاية ${suffix}` });
    cohortId = (
      await insert(api, "cohorts", {
        course_id: course.id,
        name: `دفعة لايف ${suffix}`,
        meet_url: COHORT_MEET,
        join_code: crypto.randomUUID(),
      })
    ).id;
    for (const user_id of [ID.s1, ID.s2]) {
      await insert(api, "enrollments", { cohort_id: cohortId, user_id, status: "active" });
    }
    // Started long ago, so it is the earliest running session on /courses.
    startsAt = iso(-20 * HOUR);
    sessionId = (
      await insert(api, "sessions", { cohort_id: cohortId, lesson_id: lesson.id, starts_at: startsAt, ends_at: iso(2 * HOUR) })
    ).id;
    laterSessionId = (
      await insert(api, "sessions", {
        cohort_id: cohortId,
        lesson_id: later.id,
        starts_at: iso(48 * HOUR),
        ends_at: iso(50 * HOUR),
        meet_url: OWN_MEET,
      })
    ).id;

    async function file(title: string, name: string, type: string, body: Buffer, position: number, visibility = "always") {
      const storage_path = `${course.id}/${lesson.id}/${crypto.randomUUID()}.${name.split(".").pop()}`;
      const { error } = await api.storage.from("materials").upload(storage_path, body, { contentType: type });
      if (error) throw error;
      await insert(api, "materials", {
        lesson_id: lesson.id, position, title, kind: "file", storage_path, file_name: name, mime_type: type, visibility,
      });
    }
    // Inserted out of order: the page must follow the admin's positions.
    await file(`سلايدز ${suffix}`, "deck.pdf", "application/pdf", fixture("deck.pdf"), 1);
    await file(`عرض ويب ${suffix}`, "deck.html", "text/html", fixture("deck.html"), 3);
    await file(`نوتبوك ${suffix}`, "lab.ipynb", "application/octet-stream", Buffer.from("{}"), 4);
    await file(`سري ${suffix}`, `secret-${suffix}.pdf`, "application/pdf", fixture("deck.pdf"), 5, "admin_only");
    await file(`الحل ${suffix}`, `solution-${suffix}.pdf`, "application/pdf", fixture("deck.pdf"), 6, "after_session");
    await insert(api, "materials", {
      lesson_id: lesson.id, position: 2, title: `كولاب ${suffix}`, kind: "link", url: "https://colab.research.google.com/x",
    });

    exerciseId = (
      await insert(api, "activities", { lesson_id: lesson.id, kind: "exercise", position: 1, title: exerciseTitle, instructions: "حل التمرين" })
    ).id;
    taskId = (
      await insert(api, "activities", { lesson_id: lesson.id, kind: "task", position: 2, title: taskTitle, instructions: "ابعت لينك" })
    ).id;

    admin = await signedIn(browser, "admin1@example.com", /\/admin$/);
    s1 = await signedIn(browser, "s1@example.com", /\/courses$/);
    s2 = await signedIn(browser, "s2@example.com", /\/courses$/);
  });

  test.afterAll(async () => {
    await Promise.all([admin, s1, s2].map((c) => c?.close()));
  });

  const card = (page: Page, title: string) => page.getByTestId("student-activity").filter({ hasText: title });
  const adminCard = (page: Page, title: string) => page.getByTestId("session-activity").filter({ hasText: title });
  const noSideScroll = async (page: Page) =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const mark = (page: Page) => page.evaluate(() => ((window as never as { __same: boolean }).__same = true));
  const sameDocument = (page: Page) => page.evaluate(() => (window as never as { __same?: boolean }).__same === true);
  const chosenFile = { name: "answer.py", mimeType: "text/x-python", buffer: Buffer.from("print(1)") };

  async function openSession(context: BrowserContext) {
    const page = await context.newPage();
    await page.goto("/courses");
    await page.locator(`a[href="/s/${sessionId}"]`).click();
    await expect(page).toHaveURL(`/s/${sessionId}`);
    await expect(page.getByTestId("join-meet")).toBeVisible();
    return page;
  }

  async function openedRow(activityId: string) {
    const { data, error } = await api
      .from("session_activities")
      .select("id")
      .eq("session_id", sessionId)
      .eq("activity_id", activityId)
      .single();
    if (error) throw error;
    return data.id as string;
  }

  test("the page shows the meeting, then attendance, work and materials, at 360 px", async () => {
    const page = await s1.newPage();
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto(`/s/${sessionId}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(lessonTitle);
    await expect(page.getByText(formatCairo(startsAt))).toBeVisible();

    const join = page.getByTestId("join-meet");
    await expect(join).toHaveText("ادخل الميتينج");
    await expect(join).toHaveAttribute("href", COHORT_MEET);
    await expect(join).toHaveAttribute("target", "_blank");
    await expect(join).toHaveAttribute("rel", /noopener/);
    expect((await join.boundingBox())!.height).toBeGreaterThanOrEqual(48);

    const top = async (testId: string) => (await page.getByTestId(testId).boundingBox())!.y;
    expect(await top("join-meet")).toBeLessThan(await top("attendance-section"));
    expect(await top("attendance-section")).toBeLessThan(await top("work-section"));
    expect(await top("work-section")).toBeLessThan(await top("materials-section"));

    const rows = page.getByTestId("material-row");
    await expect(rows).toHaveCount(4);
    for (const [index, title] of ["سلايدز", "كولاب", "عرض ويب", "نوتبوك"].entries()) {
      await expect(rows.nth(index)).toContainText(`${title} ${suffix}`);
    }
    for (const index of [0, 2]) {
      await expect(rows.nth(index).getByRole("link", { name: "عرض" })).toHaveAttribute("target", "_blank");
      await expect(rows.nth(index).getByRole("link", { name: "تحميل" })).toBeVisible();
    }
    await expect(rows.nth(1).getByRole("link")).toHaveText(["فتح الرابط"]);
    await expect(rows.nth(1).getByRole("link")).toHaveAttribute("rel", /noopener/);
    await expect(rows.nth(3).getByRole("link")).toHaveText(["تحميل"]);
    await noSideScroll(page);

    await page.goto(`/s/${laterSessionId}`);
    await expect(page.getByTestId("join-meet")).toHaveAttribute("href", OWN_MEET);
    await page.close();
  });

  test("admin_only is never sent, and after_session appears only after the end", async () => {
    const page = await s1.newPage();
    const bodies: Promise<string>[] = [];
    page.on("response", (response) => bodies.push(response.text().catch(() => "")));
    await page.goto("/courses");
    await page.locator(`a[href="/s/${sessionId}"]`).click();
    await expect(page.getByTestId("material-row")).toHaveCount(4);
    await page.reload();
    await expect(page.getByTestId("material-row")).toHaveCount(4);
    const received = (await Promise.all(bodies)).join("\n") + (await page.content());
    for (const hidden of [`سري ${suffix}`, `secret-${suffix}`, `الحل ${suffix}`, `solution-${suffix}`]) {
      expect(received).not.toContain(hidden);
    }

    const { data } = await api.from("sessions").select("ends_at").eq("id", sessionId).single();
    await update(api, "sessions", sessionId, { ends_at: iso(-60_000) });
    await page.reload();
    await expect(page.getByTestId("material-row")).toHaveCount(5);
    await expect(page.getByTestId("material-row").last()).toContainText(`الحل ${suffix}`);
    await expect(page.getByText(`سري ${suffix}`)).toHaveCount(0);
    await update(api, "sessions", sessionId, { ends_at: data!.ends_at });
    await page.close();
  });

  test("an opened exercise appears within 15 seconds without a refresh", async () => {
    const student = await openSession(s1);
    await expect(card(student, exerciseTitle)).toHaveCount(0);
    await mark(student);
    const teacher = await admin.newPage();
    await teacher.goto(`/admin/sessions/${sessionId}`);
    await adminCard(teacher, exerciseTitle).getByRole("button", { name: "فتح" }).click();
    await expect(card(student, exerciseTitle)).toBeVisible({ timeout: 15_000 });
    expect(await sameDocument(student)).toBe(true);
    await teacher.close();
    await student.close();
  });

  test("viewing a file keeps the typed answer and the chosen file", async () => {
    const page = await openSession(s1);
    const box = card(page, exerciseTitle);
    await box.getByLabel("إجابتك").fill("لسه بكتب");
    await box.getByLabel("ملفات الإجابة").setInputFiles(chosenFile);
    const opened = page.context().waitForEvent("page");
    await page.getByTestId("material-row").first().getByRole("link", { name: "عرض" }).click();
    const viewer = await opened;
    await expect(viewer.getByTestId("deck-container")).toBeVisible();
    await viewer.close();
    await expect(box.getByLabel("إجابتك")).toHaveValue("لسه بكتب");
    await expect(box.getByTestId("chosen-file")).toContainText("answer.py");
    await page.close();
  });

  test("a new submission reaches the admin, whose open row and typed deadline stay", async () => {
    const teacher = await admin.newPage();
    await teacher.goto(`/admin/sessions/${sessionId}`);
    const exercise = adminCard(teacher, exerciseTitle);
    const rows = exercise.getByTestId("submission-row");
    await expect(rows).toHaveCount(2);
    await rows.first().getByTestId("student-chip").click();
    const due = adminCard(teacher, taskTitle).getByLabel("الديدلاين (بتوقيت القاهرة)");
    await due.fill("2027-01-01T23:59");
    await mark(teacher);

    const student = await openSession(s2);
    await card(student, exerciseTitle).getByLabel("إجابتك").fill("إجابة التاني");
    await card(student, exerciseTitle).getByRole("button", { name: "ابعت الإجابة" }).click();
    await expect(card(student, exerciseTitle).getByText("وصلت إجابتك")).toBeVisible();

    await expect(exercise.getByTestId("counts")).toContainText("سلّم 1 من 2", { timeout: 15_000 });
    await expect(rows.first().getByTestId("student-chip")).toHaveAttribute("aria-expanded", "true");
    await expect(due).toHaveValue("2027-01-01T23:59");
    expect(await sameDocument(teacher)).toBe(true);
    await student.close();
    await teacher.close();
  });

  test("a refresh keeps typed text and chosen files, even during an upload", async () => {
    const page = await openSession(s1);
    const box = card(page, exerciseTitle);
    await box.getByLabel("إجابتك").fill("كلام ماتبعتش");
    await box.getByLabel("ملفات الإجابة").setInputFiles(chosenFile);
    await mark(page);

    await update(api, "activities", exerciseId, { instructions: "التعليمات الجديدة" });
    await expect(box.getByText("التعليمات الجديدة")).toBeVisible({ timeout: 15_000 });
    await expect(box.getByLabel("إجابتك")).toHaveValue("كلام ماتبعتش");
    await expect(box.getByTestId("chosen-file")).toContainText("answer.py");

    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route("**/storage/v1/object/submissions/**", async (route) => {
      if (route.request().method() !== "OPTIONS") await held;
      await route.continue();
    });
    await box.getByRole("button", { name: "ابعت الإجابة" }).click();
    await expect(box.getByRole("progressbar")).toBeVisible();
    await update(api, "activities", exerciseId, { instructions: "تعليمات أثناء الرفع" });
    await expect(box.getByText("تعليمات أثناء الرفع")).toBeVisible({ timeout: 15_000 });
    await expect(box.getByRole("progressbar")).toBeVisible();
    release();
    await expect(box.getByText("وصلت إجابتك")).toBeVisible();
    await expect(box.getByRole("link", { name: "answer.py" })).toBeVisible();
    expect(await sameDocument(page)).toBe(true);
    await page.close();
  });

  test("a closed exercise becomes read-only by itself", async () => {
    const page = await openSession(s1);
    const box = card(page, exerciseTitle);
    await expect(box.getByRole("button", { name: "حدّث الإجابة" })).toBeVisible();
    await update(api, "session_activities", await openedRow(exerciseId), { closed_at: iso(0) });
    await expect(box.getByRole("button", { name: "حدّث الإجابة" })).toHaveCount(0, { timeout: 15_000 });
    await expect(box.getByText("اتقفل")).toBeVisible();
    await page.close();
  });

  test("it asks only while the page is visible, and stops after leaving by a link", async () => {
    test.setTimeout(60_000); // waits through several ten-second turns
    const page = await s1.newPage();
    let asked = 0;
    page.on("request", (request) => {
      if (request.url().includes("/rpc/session_pulse")) asked += 1;
    });
    await page.goto("/courses");
    await page.locator(`a[href="/s/${sessionId}"]`).click();
    await expect.poll(() => asked).toBeGreaterThan(0);

    // Nothing changes, so the next answer must not re-render the page.
    await expect(page.getByTestId("join-meet")).toBeVisible();
    let rendered = 0;
    page.on("request", (request) => {
      if (request.headers()["rsc"] && request.url().includes(`/s/${sessionId}`)) rendered += 1;
    });
    const first = asked;
    await expect.poll(() => asked, { timeout: 15_000 }).toBeGreaterThan(first);
    await page.waitForTimeout(1_000);
    expect(rendered).toBe(0);

    const setVisibility = (state: "hidden" | "visible") =>
      page.evaluate((value) => {
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => value });
        document.dispatchEvent(new Event("visibilitychange"));
      }, state);

    await setVisibility("hidden");
    await page.waitForTimeout(500);
    let before = asked;
    await page.waitForTimeout(11_000);
    expect(asked).toBe(before);
    await setVisibility("visible");
    await expect.poll(() => asked, { timeout: 3_000 }).toBe(before + 1);

    await page.getByRole("link", { name: "كورساتي" }).click();
    await expect(page).toHaveURL("/courses");
    await page.waitForTimeout(500);
    before = asked;
    await page.waitForTimeout(11_000);
    expect(asked).toBe(before);
    await page.close();
  });

  test("the admin copies the four messages", async () => {
    await admin.grantPermissions(["clipboard-read", "clipboard-write"], { origin: SITE });
    const page = await admin.newPage();
    await page.goto(`/admin/sessions/${sessionId}`);
    const url = `${SITE}/s/${sessionId}`;
    const copied = () => page.evaluate(() => navigator.clipboard.readText());

    await page.getByRole("button", { name: "انسخ رسالة النهاردة" }).click();
    await expect.poll(copied).toBe(
      `السيشن النهاردة: ${lessonTitle}\nالميعاد: ${formatCairo(startsAt)}\nلينك الميتينج والماتيريال هنا:\n${url}`
    );
    await page.getByRole("button", { name: "انسخ رسالة «بدأنا»" }).click();
    await expect.poll(copied).toBe(`بدأنا السيشن، ادخلوا من هنا:\n${url}`);

    // No task message before the task is opened, and none for an exercise.
    await expect(page.getByRole("button", { name: "انسخ رسالة التاسك" })).toHaveCount(0);
    const dueAt = iso(72 * HOUR);
    await insert(api, "session_activities", { session_id: sessionId, activity_id: taskId, due_at: dueAt });
    await page.reload();
    const task = adminCard(page, taskTitle);
    await expect(page.getByRole("button", { name: "انسخ رسالة التاسك" })).toHaveCount(1);

    const { data } = await api.from("session_activities").select("due_at").eq("id", await openedRow(taskId)).single();
    const due = formatCairo(data!.due_at);
    await task.getByRole("button", { name: "انسخ رسالة التاسك" }).click();
    await expect.poll(copied).toBe(`التاسك نزل: ${taskTitle}\nآخر ميعاد: ${due}\nالتسليم من هنا:\n${url}`);
    await task.getByRole("button", { name: "انسخ رسالة التذكير (ما سلّمش: 2)" }).click();
    await expect.poll(copied).toBe(
      `فاكرين التاسك؟ ${taskTitle}\nآخر ميعاد: ${due}\nاللي لسه ماسلمش يسلم من هنا:\n${url}`
    );
    await page.close();
  });

  test("a refused copy shows the text to select", async () => {
    const page = await admin.newPage();
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", {
        get: () => ({ writeText: () => Promise.reject(new Error("refused")) }),
      });
    });
    await page.goto(`/admin/sessions/${sessionId}`);
    await page.getByRole("button", { name: "انسخ رسالة «بدأنا»" }).click();
    await expect(page.getByLabel("النسخ اترفض. حدد النص وانسخه بنفسك:")).toHaveValue(
      `بدأنا السيشن، ادخلوا من هنا:\n${SITE}/s/${sessionId}`
    );
    await page.close();
  });

  test("courses shows the current session, then open tasks, then the rest", async () => {
    const page = await s1.newPage();
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/courses");
    const featured = page.getByTestId("featured-session");
    await expect(featured).toContainText("السيشن الحالية");
    await expect(featured).toContainText(lessonTitle);
    const task = page.getByTestId("open-task").filter({ hasText: taskTitle });
    await expect(task).toContainText("الديدلاين");
    await expect(task.getByRole("link")).toHaveAttribute("href", `/s/${sessionId}#task-${await openedRow(taskId)}`);
    await expect(page.locator(`a[href="/s/${sessionId}"]`)).toHaveCount(1);
    await expect(page.locator(`a[href="/s/${laterSessionId}"]`)).toHaveCount(1);

    const y = async (locator: ReturnType<Page["locator"]>) => (await locator.boundingBox())!.y;
    expect(await y(featured)).toBeLessThan(await y(task));
    expect(await y(task)).toBeLessThan(await y(page.locator(`a[href="/s/${laterSessionId}"]`)));
    await noSideScroll(page);

    await task.getByRole("link").click();
    await card(page, taskTitle).getByLabel("إجابتك").fill("https://example.com/done");
    await card(page, taskTitle).getByRole("button", { name: "ابعت الإجابة" }).click();
    await expect(card(page, taskTitle).getByText("وصلت إجابتك")).toBeVisible();
    await page.goto("/courses");
    await expect(page.getByTestId("open-task").filter({ hasText: taskTitle })).toHaveCount(0);
    await page.close();
  });
});
