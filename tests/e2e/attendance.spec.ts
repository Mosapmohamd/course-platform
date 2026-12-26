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
  s3: "00000000-0000-4000-8000-000000000203",
  s4: "00000000-0000-4000-8000-000000000204",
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

async function update(api: SupabaseClient, table: string, id: string, values: object) {
  const { error } = await api.from(table).update(values).eq("id", id);
  if (error) throw new Error(`${table}: ${error.message}`);
}

let api: SupabaseClient;
let admin: BrowserContext;
let admin2: BrowserContext;
let s1: BrowserContext;
let s2: BrowserContext;
let s3: BrowserContext;
let sessionId: string;
let lateSessionId: string;
let endedSessionId: string;
let admin2SessionId: string;
let lessonId: string;
let startsAt: string;
let lateStartsAt: string;
const names: Record<string, string> = {};

test.describe.serial("attendance", () => {
  test.beforeAll(async ({ browser }) => {
    const suffix = `${Date.now()}-${crypto.randomUUID().slice(0, 5)}`;
    api = await apiAs("admin1@example.com");
    const api2 = await apiAs("admin2@example.com");

    async function makeCohort(client: SupabaseClient, owner_id: string, label: string) {
      const course = await insert(client, "courses", { owner_id, title: `${label} ${suffix}` });
      const cohort = await insert(client, "cohorts", {
        course_id: course.id,
        name: `${label} ${suffix}`,
        meet_url: "https://meet.google.com/abc-defg-hij",
        join_code: crypto.randomUUID(),
      });
      let position = 0;
      return {
        cohortId: cohort.id,
        async session(starts_at: string, ends_at: string) {
          position += 1;
          const lesson = await insert(client, "lessons", {
            course_id: course.id, position, title: `${label} ${position} ${suffix}`,
          });
          const session = await insert(client, "sessions", { cohort_id: cohort.id, lesson_id: lesson.id, starts_at, ends_at });
          return { id: session.id, lessonId: lesson.id };
        },
      };
    }

    const mine = await makeCohort(api, ID.admin1, "حضور");
    for (const user_id of [ID.s1, ID.s2, ID.s3]) {
      await insert(api, "enrollments", { cohort_id: mine.cohortId, user_id, status: "active" });
    }
    await insert(api, "enrollments", { cohort_id: mine.cohortId, user_id: ID.s4, status: "removed" });
    startsAt = iso(-5 * 60_000);
    lateStartsAt = iso(-HOUR);
    ({ id: sessionId, lessonId } = await mine.session(startsAt, iso(2 * HOUR)));
    lateSessionId = (await mine.session(lateStartsAt, iso(2 * HOUR))).id;
    endedSessionId = (await mine.session(iso(-3 * HOUR), iso(-HOUR))).id;

    const theirs = await makeCohort(api2, ID.admin2, "حضور تاني");
    admin2SessionId = (await theirs.session(iso(-5 * 60_000), iso(HOUR))).id;

    const { data, error } = await api.from("profiles").select("id, full_name, email").in("id", [ID.s1, ID.s2, ID.s3, ID.s4]);
    if (error) throw error;
    for (const p of data) names[p.id] = p.full_name || p.email;

    admin = await signedIn(browser, "admin1@example.com", /\/admin$/);
    admin2 = await signedIn(browser, "admin2@example.com", /\/admin$/);
    s1 = await signedIn(browser, "s1@example.com", /\/courses$/);
    s2 = await signedIn(browser, "s2@example.com", /\/courses$/);
    s3 = await signedIn(browser, "s3@example.com", /\/courses$/);
  });

  test.afterAll(async () => {
    await Promise.all([admin, admin2, s1, s2, s3].map((c) => c?.close()));
  });

  async function open(context: BrowserContext, url: string, width?: number) {
    const page = await context.newPage();
    if (width) await page.setViewportSize({ width, height: 740 });
    await page.goto(url);
    return page;
  }
  const panel = (page: Page) => page.getByTestId("attendance-admin");
  const row = (page: Page, userId: string) => page.getByTestId("attendance-row").filter({ hasText: names[userId] });
  const section = (page: Page) => page.getByTestId("attendance-section");
  const field = (page: Page) => section(page).getByLabel("كود الحضور");
  const send = (page: Page) => section(page).getByRole("button", { name: "سجّل حضوري" });
  const shownCode = async (page: Page) =>
    (await panel(page).getByTestId("attendance-code").innerText()).replace(/\D/g, "");
  const secondsLeft = async (text: Promise<string>) => {
    const [, m, s] = /(\d+):(\d\d)/.exec(await text)!;
    return Number(m) * 60 + Number(s);
  };
  const noSideScroll = async (page: Page) =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const windows = async (session: string) => {
    const { data, error } = await api
      .from("attendance_windows").select("code, closes_at").eq("session_id", session).order("opens_at");
    if (error) throw error;
    return data;
  };
  const arabic = (code: string) => code.replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
  const wrong = (code: string) => (code === "000000" ? "000001" : "000000");

  /** Starts a code from the admin page and returns it. */
  async function start(page: Page) {
    const before = (await panel(page).getByTestId("attendance-code").count()) ? await shownCode(page) : "";
    await panel(page).getByRole("button", { name: /ابدأ/ }).click();
    await expect.poll(async () => ((await panel(page).getByTestId("attendance-code").count()) ? shownCode(page) : ""))
      .not.toBe(before);
    return shownCode(page);
  }

  test("the admin sees when students count as late, before starting", async () => {
    const page = await open(admin, `/admin/sessions/${sessionId}`);
    await expect(panel(page).getByTestId("late-info")).toContainText(
      formatCairo(new Date(Date.parse(startsAt) + 15 * 60_000))
    );
    await expect(panel(page).getByTestId("late-warning")).toHaveCount(0);
    await expect(page.getByTestId("attendance-row")).toHaveCount(3);
    await expect(row(page, ID.s4)).toHaveCount(0);
    await expect(panel(page).getByTestId("attendance-counts")).toContainText("لسه: 3");
    await page.goto(`/admin/sessions/${lateSessionId}`);
    await expect(panel(page).getByTestId("late-warning")).toBeVisible();
    await page.close();
  });

  test("a double tap starts one code, and the countdown ignores a wrong clock", async () => {
    const page = await admin.newPage();
    await page.addInitScript(() => {
      const real = Date.now.bind(Date);
      Date.now = () => real() + 3_600_000;
    });
    await page.goto(`/admin/sessions/${sessionId}`);
    await panel(page).getByRole("button", { name: "ابدأ تسجيل الحضور" }).dblclick();
    await expect(panel(page).getByTestId("attendance-code")).toHaveText(/^\s*\d{6}\s*$/);
    await page.waitForTimeout(1_000);
    expect(await windows(sessionId)).toHaveLength(1);
    const left = await secondsLeft(panel(page).getByTestId("attendance-left").innerText());
    expect(left).toBeGreaterThan(570);
    expect(left).toBeLessThanOrEqual(600);
    await page.close();
  });

  test("a student enters the code with Arabic digits, and no response carries it", async () => {
    const code = (await windows(sessionId)).at(-1)!.code;
    const page = await s1.newPage();
    await page.setViewportSize({ width: 360, height: 740 });
    const bodies: Promise<string>[] = [];
    page.on("response", (response) => bodies.push(response.text().catch(() => "")));
    await page.goto("/courses");
    await page.locator(`a[href="/s/${sessionId}"]`).click();
    await expect(field(page)).toHaveAttribute("inputmode", "numeric");
    await expect(field(page)).toHaveAttribute("autocomplete", "one-time-code");
    const top = async (testId: string) => (await page.getByTestId(testId).boundingBox())!.y;
    expect(await top("join-meet")).toBeLessThan(await top("attendance-section"));
    expect(await top("attendance-section")).toBeLessThan(await top("materials-section"));
    await noSideScroll(page);

    let requests = 0;
    page.on("request", (r) => void (r.url().includes("/rpc/mark_attendance") && (requests += 1)));
    const shown = arabic(code);
    await field(page).fill(` ${shown.slice(0, 3)} ${shown.slice(3)} `);
    await send(page).dblclick();
    await expect(section(page).getByTestId("attendance-record")).toContainText("حاضر");
    await expect(field(page)).toHaveCount(0);
    expect(requests).toBe(1);
    await page.reload();
    await expect(section(page).getByTestId("attendance-record")).toContainText("حاضر");
    await noSideScroll(page);
    for (const body of await Promise.all(bodies)) expect(body).not.toContain(code);
    await page.close();
  });

  test("errors are clear and different, keep the code, and survive a live refresh", async () => {
    const code = (await windows(sessionId)).at(-1)!.code;
    const page = await open(s2, `/s/${sessionId}`);
    await field(page).fill(wrong(code));
    await send(page).click();
    await expect(section(page)).toContainText("الكود غلط");
    await expect(field(page)).toHaveValue(wrong(code));

    await insert(api, "materials", {
      lesson_id: lessonId, position: 1, title: "رابط جديد", kind: "link", url: "https://example.com/x",
    });
    await expect(page.getByTestId("material-row")).toHaveCount(1, { timeout: 15_000 });
    await expect(field(page)).toHaveValue(wrong(code));
    await expect(section(page)).toContainText("الكود غلط");

    await page.route("**/rest/v1/rpc/mark_attendance", (route) => route.abort());
    await send(page).click();
    await expect(section(page)).toContainText("مفيش اتصال");
    await expect(field(page)).toHaveValue(wrong(code));
    await page.unroute("**/rest/v1/rpc/mark_attendance");

    const teacher = await open(admin, `/admin/sessions/${sessionId}`);
    const next = await start(teacher);
    expect(next).not.toBe(code);
    await field(page).fill(code);
    await send(page).click();
    await expect(section(page)).toContainText("خلص وقته");
    await expect(field(page)).toHaveValue(code);
    await teacher.close();
    await page.close();
  });

  test("the full-screen view shows only the code and time, and stays through a refresh", async () => {
    test.setTimeout(60_000);
    const teacher = await open(admin, `/admin/sessions/${sessionId}`, 360);
    await noSideScroll(teacher);
    const code = await shownCode(teacher);
    await teacher.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await panel(teacher).getByRole("button", { name: "نسخ الكود" }).click();
    expect(await teacher.evaluate(() => navigator.clipboard.readText())).toBe(code);

    await panel(teacher).getByRole("button", { name: "عرض الكود" }).click();
    const screen = teacher.getByTestId("code-screen");
    await expect(screen).toBeVisible();
    expect((await screen.innerText()).replace(/\s+/g, " ").trim()).toMatch(
      new RegExp(`^(إغلاق )?${code} \\d+:\\d\\d( إغلاق)?$`)
    );
    const box = (await screen.boundingBox())!;
    const view = teacher.viewportSize() ?? { width: box.width, height: box.height };
    expect(box.width).toBeGreaterThanOrEqual(view.width);
    expect(box.height).toBeGreaterThanOrEqual(view.height);
    const before = await secondsLeft(screen.innerText());

    const student = await open(s2, `/s/${sessionId}`);
    await field(student).fill(code);
    await send(student).click();
    await expect(section(student).getByTestId("attendance-record")).toContainText("حاضر");
    // The hidden panel behind the screen updates, so the refresh did happen.
    await expect(row(teacher, ID.s2).getByTestId("attendance-status")).toHaveText("حاضر", { timeout: 15_000 });
    await expect(screen).toBeVisible();
    const after = await secondsLeft(screen.innerText());
    expect(after).toBeLessThanOrEqual(before);
    expect(before - after).toBeLessThan(20);
    await screen.getByRole("button", { name: "إغلاق" }).click();
    await expect(screen).toHaveCount(0);
    await student.close();
    await teacher.close();
  });

  test("leaving by a link and coming back keeps the open code working", async () => {
    const page = await open(admin, `/admin/sessions/${sessionId}`);
    const code = await shownCode(page);
    await page.locator(`main a, a`).filter({ hasText: "←" }).first().click();
    await page.locator(`a[href="/admin/sessions/${sessionId}"]`).click();
    await expect(panel(page).getByTestId("attendance-code")).toHaveText(code);
    const first = await secondsLeft(panel(page).getByTestId("attendance-left").innerText());
    await expect.poll(() => secondsLeft(panel(page).getByTestId("attendance-left").innerText())).toBeLessThan(first);
    await page.close();
  });

  test("ending closes the code now", async () => {
    const teacher = await open(admin, `/admin/sessions/${sessionId}`);
    const code = await shownCode(teacher);
    await panel(teacher).getByRole("button", { name: "إنهاء" }).click();
    await expect(panel(teacher)).toContainText("الكود خلص");
    await expect(panel(teacher).getByRole("button", { name: "إنهاء" })).toHaveCount(0);
    const student = await open(s3, `/s/${sessionId}`);
    await field(student).fill(code);
    await send(student).click();
    await expect(section(student)).toContainText("خلص وقته");
    await student.close();
    await teacher.close();
  });

  test("a manual choice wins over a code entered afterwards", async () => {
    const teacher = await open(admin, `/admin/sessions/${sessionId}`);
    const code = await start(teacher);
    const student = await s3.newPage();
    // No live refresh, so the field is still there after the admin's choice.
    await student.route("**/rest/v1/rpc/session_pulse", (route) => route.abort());
    await student.goto(`/s/${sessionId}`);
    await expect(field(student)).toBeVisible();

    await row(teacher, ID.s3).getByRole("button", { name: "متأخر", exact: true }).click();
    await expect(row(teacher, ID.s3).getByTestId("attendance-status")).toHaveText("متأخر");
    await row(teacher, ID.s3).getByRole("button", { name: "غايب", exact: true }).click();
    await expect(row(teacher, ID.s3).getByTestId("attendance-status")).toHaveText("غايب");
    await expect(row(teacher, ID.s3)).toContainText("يدوي");
    await expect(row(teacher, ID.s1)).toContainText("بالكود");

    await field(student).fill(code);
    await send(student).click();
    await expect(section(student).getByTestId("attendance-record")).toContainText("غايب");
    await teacher.reload();
    await expect(row(teacher, ID.s3).getByTestId("attendance-status")).toHaveText("غايب");
    await row(teacher, ID.s3).getByRole("button", { name: "بعذر", exact: true }).click();
    await expect(panel(teacher).getByTestId("attendance-counts")).toContainText(
      "حاضر: 2 · متأخر: 0 · غايب: 0 · بعذر: 1 · لسه: 0"
    );
    await student.close();
    await teacher.close();
  });

  test("more than 15 minutes after the start gives late, and an ended session has no field", async () => {
    const teacher = await open(admin, `/admin/sessions/${lateSessionId}`);
    const code = await start(teacher);
    const student = await open(s1, `/s/${lateSessionId}`);
    await field(student).fill(code);
    await send(student).click();
    await expect(section(student).getByTestId("attendance-record")).toContainText("متأخر");
    await student.goto(`/s/${endedSessionId}`);
    await expect(section(student)).toContainText("السيشن خلصت");
    await expect(field(student)).toHaveCount(0);
    await student.close();
    await teacher.close();
  });

  test("another admin, a student and a removed student cannot use the actions", async () => {
    const page = await open(admin, `/admin/sessions/${sessionId}`);
    const ids: string[] = [];
    page.on("request", (r) => {
      const id = r.headers()["next-action"];
      if (r.method() === "POST" && id) ids.push(id);
    });
    await start(page);
    await panel(page).getByRole("button", { name: "إنهاء" }).click();
    await expect(panel(page)).toContainText("الكود خلص");
    await row(page, ID.s1).getByRole("button", { name: "حاضر", exact: true }).click();
    await expect.poll(() => ids.length).toBe(3);
    const [startId, endId, setId] = ids;

    const call = (context: BrowserContext, url: string, action: string, args: unknown[]) =>
      context.request.post(url, {
        headers: { "Next-Action": action, Accept: "text/x-component", "Content-Type": "text/plain;charset=UTF-8" },
        data: JSON.stringify(args),
      });
    const snapshot = async () =>
      JSON.stringify([
        await windows(sessionId),
        (await api.from("attendance").select("user_id, status, source").eq("session_id", sessionId).order("user_id")).data,
      ]);
    const before = await snapshot();
    const attempts: [string, unknown[]][] = [
      [startId, [sessionId]],
      [endId, [sessionId]],
      [setId, [sessionId, ID.s2, "absent"]],
    ];
    for (const [action, args] of attempts) {
      const other = await call(admin2, `/admin/sessions/${admin2SessionId}`, action, args);
      expect(await other.text()).toContain('"error":"not_found"');
      const student = await call(s1, `/s/${sessionId}`, action, args);
      expect(await student.text()).not.toContain('"ok":true');
    }
    expect(await snapshot()).toBe(before);

    const code = (await windows(sessionId)).at(-1)!.code;
    const removed = await apiAs("s4@example.com");
    const refused = await removed.rpc("mark_attendance", { p_session_id: sessionId, p_code: code });
    expect(refused.error?.message).toContain("not_enrolled");
    await page.close();
  });
});
