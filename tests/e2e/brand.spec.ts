import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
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
  s1: "00000000-0000-4000-8000-000000000201",
  s2: "00000000-0000-4000-8000-000000000202",
};
const HOUR = 3600_000;
const iso = (offset: number) => new Date(Date.now() + offset).toISOString();
const MEET = "https://meet.google.com/abc-defg-hij";
const INK = "rgb(11, 34, 38)";
const SOFT = "rgb(72, 99, 106)";
const WHITE = "rgb(255, 255, 255)";

async function apiAs(email: string): Promise<SupabaseClient> {
  const client = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password: "password123" });
  if (error) throw error;
  return client;
}

async function signIn(context: BrowserContext, email: string, landing: RegExp) {
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("الإيميل").fill(email);
  await page.getByLabel("الباسورد", { exact: true }).fill("password123");
  await page.getByRole("button", { name: "دخول" }).click();
  await expect(page).toHaveURL(landing);
  await page.close();
  return context;
}

const signedIn = async (browser: Browser, email: string, landing: RegExp) =>
  signIn(await browser.newContext(), email, landing);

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
let courseId: string;
let cohortId: string;
let joinCode: string;
let sessionId: string;
/** Two decks, one activity opened, 25 active students and one removed. */
let exerciseTitle: string;
let taskTitle: string;
let openedId: string;
/** s1, s2 and the 23 made here, in the order they joined. */
let students: { id: string; name: string }[];
const removed = { id: crypto.randomUUID(), name: "" };

async function lesson(position: number, title: string) {
  return (await insert(api, "lessons", { course_id: courseId, position, title })).id;
}

async function session(lessonId: string, from: number, to: number) {
  return (
    await insert(api, "sessions", { cohort_id: cohortId, lesson_id: lessonId, starts_at: iso(from), ends_at: iso(to) })
  ).id;
}

async function deck(lessonId: string, position: number, title: string, name: string, type: string) {
  const storage_path = `${courseId}/${lessonId}/${crypto.randomUUID()}.${name.split(".").pop()}`;
  const body = fs.readFileSync(path.resolve(process.cwd(), "tests/fixtures", name));
  const { error } = await api.storage.from("materials").upload(storage_path, body, { contentType: type });
  if (error) throw error;
  await insert(api, "materials", {
    lesson_id: lessonId, position, title, kind: "file", storage_path, file_name: name, mime_type: type,
  });
}

function addUser(id: string, name: string) {
  sql(`insert into auth.users (instance_id, id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values ('00000000-0000-0000-0000-000000000000', '${id}', 'authenticated', 'authenticated', '${id}@example.com',
      '{}'::jsonb, jsonb_build_object('full_name', '${name}'), now(), now())`);
}

function answer(userId: string, body: string, late = false) {
  sql(`insert into public.submissions (session_activity_id, user_id, body, is_late)
    values ('${openedId}', '${userId}', '${body}', ${late})`);
}

test.describe.serial("the brand, the fields and the session control page", () => {
  test.beforeAll(async ({ browser }) => {
    test.setTimeout(90_000);
    suffix = `${Date.now()}-${crypto.randomUUID().slice(0, 5)}`;
    api = await apiAs("admin1@example.com");
    courseId = (await insert(api, "courses", { owner_id: ID.admin1, title: `براند ${suffix}` })).id;
    joinCode = crypto.randomUUID();
    cohortId = (
      await insert(api, "cohorts", { course_id: courseId, name: `دفعة براند ${suffix}`, meet_url: MEET, join_code: joinCode })
    ).id;

    const main = await lesson(1, `كنترول ${suffix}`);
    sessionId = await session(main, -HOUR, 2 * HOUR);
    await deck(main, 1, "سلايدز أولى", "deck.pdf", "application/pdf");
    await deck(main, 2, "سلايدز تانية", "deck.html", "text/html");
    exerciseTitle = `تمرين كنترول ${suffix}`;
    taskTitle = `تاسك كنترول ${suffix}`;
    const exercise = await insert(api, "activities", {
      lesson_id: main, kind: "exercise", position: 1, title: exerciseTitle, instructions: "حل",
    });
    await insert(api, "activities", { lesson_id: main, kind: "task", position: 2, title: taskTitle, instructions: "ابعت" });
    openedId = (await insert(api, "session_activities", { session_id: sessionId, activity_id: exercise.id })).id;

    students = [
      { id: ID.s1, name: "Student One" },
      { id: ID.s2, name: "Student Two" },
      ...Array.from({ length: 23 }, (_, i) => ({ id: crypto.randomUUID(), name: `طالب رقم ${i + 1} ${suffix}` })),
    ];
    for (const added of students.slice(2)) addUser(added.id, added.name);
    removed.name = `مستبعد قديم ${suffix}`;
    addUser(removed.id, removed.name);
    for (const { id } of students) await insert(api, "enrollments", { cohort_id: cohortId, user_id: id, status: "active" });
    await insert(api, "enrollments", { cohort_id: cohortId, user_id: removed.id, status: "removed" });
    answer(ID.s1, "إجابة الأول");
    answer(ID.s2, "إجابة متأخرة", true);
    answer(students[2].id, "إجابة تالتة");
    answer(removed.id, "إجابة المستبعد");

    admin = await signedIn(browser, "admin1@example.com", /\/admin$/);
    student = await signedIn(browser, "s1@example.com", /\/courses$/);
  });

  test.afterAll(async () => {
    await Promise.all([admin, student].map((context) => context?.close()));
  });

  const activity = (page: Page, title: string) => page.getByTestId("session-activity").filter({ hasText: title });
  const chip = (page: Page, name: string) =>
    activity(page, exerciseTitle).getByTestId("student-chip").filter({ hasText: new RegExp(`(^|\\s)${name}(\\s|$)`) });
  const shownAnswer = (page: Page) => activity(page, exerciseTitle).getByTestId("student-answer").filter({ visible: true });
  const attendanceRow = (page: Page, name: string) =>
    page.getByTestId("attendance-row").filter({ hasText: new RegExp(name) });
  const radio = (page: Page, name: string, status: string) =>
    attendanceRow(page, name).getByRole("radio", { name: status, exact: true });
  const noSideScroll = async (page: Page, width = 360) =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  const box = async (item: Locator) => (await item.boundingBox())!;

  async function control(width = 1280) {
    const page = await admin.newPage();
    await page.setViewportSize({ width, height: 740 });
    await page.goto(`/admin/sessions/${sessionId}`);
    await expect(page.getByTestId("student-chip").first()).toBeVisible();
    return page;
  }

  test("every page has its own title and the mark next to the name", async ({ page }) => {
    for (const [url, title] of [
      ["/login", "تسجيل الدخول | Mosap Academy"],
      [`/join/${joinCode}`, "انضم للكورس | Mosap Academy"],
      ["/reset", "باسورد جديد | Mosap Academy"],
    ]) {
      await page.goto(url);
      await expect(page).toHaveTitle(title);
      const logo = page.getByTestId("logo").first();
      await expect(logo).toBeVisible();
      await expect(logo).toHaveAttribute("aria-hidden", "true");
    }
    const teacher = await control();
    await expect(teacher).toHaveTitle("إدارة السيشن | Mosap Academy");
    await expect(teacher.locator("header").getByTestId("logo")).toHaveAttribute("aria-hidden", "true");
    await teacher.goto("/admin");
    await expect(teacher).toHaveTitle("لوحة التحكم | Mosap Academy");
    await teacher.close();
    const reader = await student.newPage();
    await reader.goto("/courses");
    await expect(reader).toHaveTitle("كورساتي | Mosap Academy");
    await reader.close();
  });

  test("icons, the manifest and a link preview that says nothing about the course", async ({ page, request }) => {
    await page.goto(`/join/${joinCode}`);
    const head = await page.locator("head").innerHTML();
    for (const hidden of [suffix, joinCode]) expect(head).not.toContain(hidden);
    const meta = (property: string) => page.locator(`meta[property="${property}"]`).getAttribute("content");
    expect(await meta("og:title")).toBe("Mosap Academy");
    expect(await meta("og:description")).toBeTruthy();
    const image = new URL((await meta("og:image"))!);
    expect(image.origin).toBe("http://127.0.0.1:3000");

    const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute("href");
    const manifest = await (await request.get(manifestUrl!)).json();
    expect(manifest.name).toBe("Mosap Academy");
    expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(["192x192", "512x512"]);
    const linked = await page.locator('link[rel="icon"], link[rel="apple-touch-icon"]').evaluateAll((links) =>
      links.map((link) => link.getAttribute("href")!),
    );
    expect(linked.length).toBeGreaterThanOrEqual(3);
    for (const url of [...linked, ...manifest.icons.map((icon: { src: string }) => icon.src), image.pathname + image.search]) {
      expect((await request.get(url)).status(), url).toBe(200);
    }
    expect(await page.evaluate(() => navigator.serviceWorker.getRegistrations().then((all) => all.length))).toBe(0);
  });

  test("fields stay light when the phone is dark", async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: "dark", viewport: { width: 360, height: 740 } });
    const paint = (field: Locator) =>
      field.evaluate((element) => {
        const css = getComputedStyle(element);
        const hint = getComputedStyle(element, "::placeholder").color;
        return { background: css.backgroundColor, color: css.color, caret: css.caretColor, hint };
      });
    const light = { background: WHITE, color: INK, caret: "rgb(7, 86, 95)" };
    async function check(field: Locator) {
      await expect(field).toBeVisible();
      await expect.poll(() => paint(field)).toMatchObject(light);
      // The browser may give the two words back in either order.
      expect(await field.evaluate((e) => getComputedStyle(e).colorScheme)).toMatch(/^(only light|light only)$/);
    }

    const page = await context.newPage();
    await page.goto("/login");
    await check(page.getByLabel("الإيميل"));
    expect((await paint(page.getByLabel("الإيميل"))).hint).toBe(SOFT);
    await check(page.getByLabel("الباسورد", { exact: true }));
    await page.goto(`/join/${joinCode}`);
    await check(page.getByLabel("الاسم", { exact: false }));
    await check(page.getByLabel("الإيميل"));

    await signIn(context, "s1@example.com", /\/courses$/);
    await page.goto(`/s/${sessionId}`);
    await check(page.getByTestId("student-activity").getByRole("textbox").first());

    const teacher = await browser.newContext({ colorScheme: "dark" });
    await signIn(teacher, "admin1@example.com", /\/admin$/);
    const form = await teacher.newPage();
    await form.goto(`/admin/sessions/${sessionId}`);
    await check(activity(form, taskTitle).getByLabel("الديدلاين (بتوقيت القاهرة)"));
    await Promise.all([context.close(), teacher.close()]);
  });

  test("the sign-in form is on the first screen of a phone, with the way back in", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("كل سيشن في مكان واحد");
    const submit = page.getByRole("button", { name: "دخول" });
    await expect(submit).toBeVisible();
    expect((await box(submit)).y + (await box(submit)).height).toBeLessThanOrEqual(640);
    const help = page.getByTestId("forgot-password");
    await expect(help).toHaveText("نسيت الباسورد؟ ابعت للمدرب على الجروب، وهيبعتلك لينك تغيّره بيه.");
    expect((await box(help)).y).toBeGreaterThan((await box(submit)).y);
    await noSideScroll(page);
    for (const url of [`/join/${joinCode}`, "/reset"]) {
      await page.goto(url);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("كل سيشن في مكان واحد");
      await expect(page.getByTestId("forgot-password")).toHaveCount(0);
      await noSideScroll(page);
    }
  });

  test("the header joins the meeting, shows the slides and says the session is running", async () => {
    const page = await control();
    const join = page.getByTestId("join-meet");
    await expect(join).toHaveText("ادخل الميتينج");
    await expect(join).toHaveAttribute("href", MEET);
    await expect(join).toHaveAttribute("target", "_blank");
    await expect(page.getByTestId("countdown")).toContainText("السيشن شغالة دلوقتي");

    const slides = page.getByRole("button", { name: "اعرض السلايدز" });
    await slides.click();
    const items = page.getByRole("menuitem");
    await expect(items).toHaveText(["سلايدز أولى", "سلايدز تانية"]);
    await expect(items.first()).toHaveAttribute("href", /\/view\/[0-9a-f-]+$/);
    await expect(items.first()).toHaveAttribute("target", "_blank");
    await page.keyboard.press("Escape");
    await expect(items).toHaveCount(0);
    await page.close();
  });

  test("one deck is a plain link, no deck shows nothing, and the state follows the clock", async () => {
    const one = await lesson(2, `ديك واحد ${suffix}`);
    await deck(one, 1, "سلايدز", "deck.pdf", "application/pdf");
    const oneSession = await session(one, 48 * HOUR, 50 * HOUR);
    const none = await lesson(3, `من غير ديك ${suffix}`);
    await insert(api, "materials", { lesson_id: none, position: 1, title: "رابط", kind: "link", url: "https://example.com" });
    const noneSession = await session(none, -48 * HOUR, -46 * HOUR);

    const page = await admin.newPage();
    await page.goto(`/admin/sessions/${oneSession}`);
    await expect(page.getByRole("link", { name: "اعرض السلايدز" })).toHaveAttribute("href", /\/view\//);
    await expect(page.getByTestId("countdown").getByRole("timer")).toBeVisible();
    await page.goto(`/admin/sessions/${noneSession}`);
    await expect(page.getByTestId("countdown")).toContainText("السيشن خلصت");
    await expect(page.getByTestId("join-meet")).toBeVisible();
    await expect(page.getByRole("link", { name: "اعرض السلايدز" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "اعرض السلايدز" })).toHaveCount(0);
    await page.close();
  });

  test("an opened activity counts 25 active students and shows each one's state", async () => {
    const page = await control();
    const exercise = activity(page, exerciseTitle);
    await expect(exercise.getByTestId("counts")).toHaveText("سلّم 3 من 25");
    await expect(exercise.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "3");
    await expect(exercise.getByRole("progressbar")).toHaveAttribute("aria-valuemax", "25");
    await expect(exercise.getByTestId("student-chip")).toHaveCount(26);
    await expect(chip(page, "Student One")).toHaveAttribute("data-state", "submitted");
    await expect(chip(page, "Student One").locator("svg")).toHaveCount(1);
    await expect(chip(page, "Student Two")).toHaveAttribute("data-state", "late");
    await expect(chip(page, "Student Two").getByText("متأخر", { exact: true })).toBeVisible();
    await expect(chip(page, students[5].name)).toHaveAttribute("data-state", "missing");
    await expect(chip(page, students[5].name)).toContainText("ما سلّمش");
    await expect(chip(page, students[5].name).locator("svg")).toHaveCount(0);
    await expect(chip(page, removed.name)).toContainText("مستبعد");

    const task = activity(page, taskTitle);
    await expect(task.getByRole("button", { name: "فتح" })).toBeVisible();
    await expect(task.getByLabel("الديدلاين (بتوقيت القاهرة)")).toBeVisible();
    await expect(task.getByTestId("student-chip")).toHaveCount(0);
    await page.close();
  });

  test("a name opens that answer in place, one at a time, and a refresh leaves it", async () => {
    test.setTimeout(60_000);
    const page = await control(360);
    await expect(shownAnswer(page)).toHaveCount(0);
    await chip(page, "Student One").click();
    await expect(chip(page, "Student One")).toHaveAttribute("aria-expanded", "true");
    await expect(shownAnswer(page)).toContainText("إجابة الأول");
    await chip(page, "Student Two").click();
    await expect(shownAnswer(page)).toHaveCount(1);
    await expect(shownAnswer(page)).toContainText("إجابة متأخرة");
    await expect(chip(page, "Student One")).toHaveAttribute("aria-expanded", "false");
    await chip(page, students[5].name).click();
    await expect(shownAnswer(page)).toContainText("ما سلّمش");
    await chip(page, students[5].name).click();
    await expect(shownAnswer(page)).toHaveCount(0);

    await chip(page, "Student Two").click();
    await chip(page, "Student Two").scrollIntoViewIfNeeded();
    await chip(page, "Student Two").focus();
    const scroll = await page.evaluate(() => window.scrollY);
    answer(students[3].id, "وصلت دلوقتي");
    await expect(activity(page, exerciseTitle).getByTestId("counts")).toHaveText("سلّم 4 من 25", { timeout: 15_000 });
    await expect(shownAnswer(page)).toContainText("إجابة متأخرة");
    await expect(chip(page, "Student Two")).toBeFocused();
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - scroll)).toBeLessThan(4);
    await noSideScroll(page);
    await page.close();
  });

  test("attendance comes first on a phone, and beside the work on a wide screen", async () => {
    const phone = await control(360);
    const attendance = phone.getByTestId("attendance-admin");
    const work = phone.getByTestId("session-activity").first();
    expect((await box(attendance)).y).toBeLessThan((await box(work)).y);
    await expect(phone.getByTestId("attendance-row")).toHaveCount(25);
    for (const item of await phone.getByTestId("attendance-row").all()) expect((await box(item)).height).toBeLessThan(150);
    await noSideScroll(phone);
    await phone.setViewportSize({ width: 1280, height: 800 });
    expect((await box(attendance)).x).toBeLessThan((await box(work)).x);
    for (const item of await phone.getByTestId("attendance-row").all()) expect((await box(item)).height).toBeLessThan(80);
    await noSideScroll(phone, 1280);
    await phone.close();
  });

  test("the four states are one radio group that works by arrow keys", async () => {
    const page = await control();
    const name = students[6].name;
    const group = attendanceRow(page, name).getByRole("radiogroup");
    await expect(group).toHaveAccessibleName(`حضور ${name}`);
    await expect(group.getByRole("radio")).toHaveCount(4);
    await expect(group.getByRole("radio", { checked: true })).toHaveCount(0);
    await radio(page, name, "حاضر").check();
    await expect(attendanceRow(page, name).getByTestId("attendance-status")).toHaveText("حاضر");
    await radio(page, name, "حاضر").focus();
    await page.keyboard.press("ArrowDown");
    await expect(radio(page, name, "متأخر")).toBeChecked();
    await expect(radio(page, name, "متأخر")).toBeFocused();
    await expect(attendanceRow(page, name).getByTestId("attendance-status")).toHaveText("متأخر");
    await page.reload();
    await expect(radio(page, name, "متأخر")).toBeChecked();
    await page.close();
  });

  test("a state being saved is not undone by a refresh, and a failed save puts the old one back", async () => {
    test.setTimeout(60_000);
    const page = await control();
    const name = students[7].name;
    await radio(page, name, "غايب").check();
    await expect(attendanceRow(page, name).getByTestId("attendance-status")).toHaveText("غايب");

    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(`**/admin/sessions/${sessionId}`, async (route) => {
      if (route.request().method() === "POST") await held;
      await route.continue();
    });
    await radio(page, name, "بعذر").check();
    await expect(radio(page, name, "بعذر")).toBeChecked();
    // A change by someone else makes the page read the server again while the save waits.
    answer(students[4].id, "أثناء الحفظ");
    await page.waitForTimeout(12_000);
    await expect(radio(page, name, "بعذر")).toBeChecked();
    await expect(radio(page, name, "بعذر")).toBeFocused();
    release();
    await expect(attendanceRow(page, name).getByTestId("attendance-status")).toHaveText("بعذر");

    await page.unroute(`**/admin/sessions/${sessionId}`);
    await page.route(`**/admin/sessions/${sessionId}`, (route) =>
      route.request().method() === "POST" ? route.abort() : route.continue(),
    );
    await radio(page, name, "حاضر").check();
    await expect(attendanceRow(page, name).getByRole("alert")).toContainText("رجعت زي ما كانت");
    await expect(radio(page, name, "بعذر")).toBeChecked();
    await expect(radio(page, name, "حاضر")).not.toBeChecked();
    await page.close();
  });
});
