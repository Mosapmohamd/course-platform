import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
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
  s2: "00000000-0000-4000-8000-000000000202",
};
const HOUR = 3600_000;
const iso = (offset: number) => new Date(Date.now() + offset).toISOString();
const fixture = (name: string) => fs.readFileSync(path.resolve("tests/fixtures", name));

// An address on another site: nothing may ask for it.
const REMOTE = "https://pictures.example.test/tracker.png";
const ATTACK = '<script>window.__xss = 1</script><img src="x" onerror="window.__xss = 1">';

const notebook = (cells: unknown[]) =>
  Buffer.from(JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells }));

const GOOD_NOTEBOOK = notebook([
  { cell_type: "markdown", source: ["# عنوان الدفتر\n", `![remote](${REMOTE})`] },
  {
    cell_type: "code",
    source: "print('from the notebook')",
    outputs: [{ output_type: "stream", name: "stdout", text: ["from the notebook\n"] }],
  },
]);

const EVIL_NOTEBOOK = notebook([
  { cell_type: "markdown", source: `${ATTACK}\n\n![a](${REMOTE})` },
  {
    cell_type: "code",
    source: ATTACK,
    outputs: [
      { output_type: "display_data", data: { "text/html": [ATTACK] } },
      { output_type: "stream", name: "stdout", text: ATTACK },
    ],
  },
]);

type File_ = { name: string; type: string; body: Buffer };

const ANSWERS: Record<string, File_[]> = {
  "وسائط": [
    { name: "صورة.png", type: "image/png", body: fixture("picture.png") },
    { name: "clip.mp4", type: "video/mp4", body: fixture("clip.mp4") },
    { name: "solved.py", type: "text/x-python", body: Buffer.from("def add(a, b):\n    return a + b  # " + "long ".repeat(80) + "\n") },
  ],
  "مستندات": [
    { name: "book.ipynb", type: "", body: GOOD_NOTEBOOK },
    { name: "data.csv", type: "text/csv", body: Buffer.from('name,score\n"Ali, A",9\nMona,10\n') },
    { name: "report.pdf", type: "application/pdf", body: fixture("deck.pdf") },
  ],
  "غير موثوق": [
    { name: "report.docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", body: Buffer.from("PK\u0003\u0004") },
    { name: "page.html", type: "text/html", body: Buffer.from(ATTACK) },
    { name: "evil.ipynb", type: "", body: EVIL_NOTEBOOK },
  ],
  "كبير": [
    { name: "big.txt", type: "text/plain", body: Buffer.from("start\n" + "0123456789\n".repeat(110_000) + "THE-END\n") },
    { name: "broken.ipynb", type: "", body: Buffer.from("{not json") },
  ],
};

async function apiAs(email: string): Promise<SupabaseClient> {
  const client = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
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
let s1: BrowserContext;
let s2: BrowserContext;
let lessonId: string;
let sessionId: string;
const ids: Record<string, string> = {};

test.describe("submitted files open inside the page", () => {
  test.beforeAll(async ({ browser }) => {
    api = await apiAs("admin1@example.com");
    const student = await apiAs("s1@example.com");
    const suffix = crypto.randomUUID().slice(0, 8);
    const courseId = (await insert(api, "courses", { owner_id: ID.admin1, title: `معاينة ${suffix}` })).id;
    lessonId = (await insert(api, "lessons", { course_id: courseId, position: 1, title: `درس ${suffix}` })).id;
    const cohortId = (
      await insert(api, "cohorts", {
        course_id: courseId,
        name: `دفعة ${suffix}`,
        meet_url: "https://meet.google.com/abc-defg-hij",
        join_code: crypto.randomUUID(),
      })
    ).id;
    for (const user_id of [ID.s1, ID.s2]) {
      await insert(api, "enrollments", { cohort_id: cohortId, user_id, status: "active" });
    }
    sessionId = (
      await insert(api, "sessions", { cohort_id: cohortId, lesson_id: lessonId, starts_at: iso(-HOUR), ends_at: iso(2 * HOUR) })
    ).id;

    let position = 0;
    for (const [title, files] of Object.entries(ANSWERS)) {
      position += 1;
      const activity = await insert(api, "activities", { lesson_id: lessonId, kind: "exercise", position, title, instructions: "x" });
      const opened = await insert(api, "session_activities", { session_id: sessionId, activity_id: activity.id });
      const sent = [];
      for (const file of files) {
        const objectPath = `${opened.id}/${ID.s1}/${crypto.randomUUID()}.${file.name.split(".").pop()}`;
        const upload = await student.storage
          .from("submissions")
          .upload(objectPath, file.body, { contentType: file.type || "application/octet-stream" });
        if (upload.error) throw new Error(`${file.name}: ${upload.error.message}`);
        sent.push({ path: objectPath, name: file.name });
      }
      const submitted = await student.rpc("submit_work", { p_session_activity_id: opened.id, p_body: "", p_files: sent });
      if (submitted.error) throw new Error(submitted.error.message);
      for (const file of sent) {
        const { data } = await student.from("submission_files").select("id").eq("storage_path", file.path).single();
        ids[file.name] = data!.id;
      }
    }

    admin = await signedIn(browser, "admin1@example.com", /\/admin$/);
    s1 = await signedIn(browser, "s1@example.com", /\/courses$/);
    s2 = await signedIn(browser, "s2@example.com", /\/courses$/);
  });

  test.afterAll(async () => {
    await Promise.all([admin, s1, s2].map((context) => context?.close()));
  });

  const view = (page: Page) => page.getByRole("dialog");
  const open = (page: Page, name: string) => page.getByRole("button", { name: `عرض ${name}`, exact: true });
  const close = (page: Page) => view(page).getByRole("button", { name: "إغلاق" });

  const studentRow = (page: Page, title: string) =>
    page.getByTestId("session-activity").filter({ hasText: title }).getByTestId("submission-row").filter({ hasText: "Student One" });

  /** The admin's session page with Student One's row open under each named exercise. */
  async function adminPage(...titles: string[]) {
    const page = await admin.newPage();
    await page.goto(`/admin/sessions/${sessionId}`);
    for (const title of titles) await studentRow(page, title).getByTestId("student-chip").click();
    return page;
  }

  function watch(page: Page) {
    const seen = { downloads: 0, requests: [] as string[] };
    page.on("download", () => (seen.downloads += 1));
    page.on("request", (request) => seen.requests.push(request.url()));
    return seen;
  }

  const xss = (page: Page) => page.evaluate(() => (window as never as { __xss?: number }).__xss);
  const playing = (page: Page) => view(page).getByTestId("view-video");
  const time = (page: Page) => playing(page).evaluate((v: HTMLVideoElement) => v.currentTime);

  test("a picture, video, code, notebook, CSV and PDF open with no download", async () => {
    const page = await adminPage("وسائط", "مستندات");
    const seen = watch(page);

    await open(page, "صورة.png").click();
    await expect(view(page)).toContainText("Student One");
    await expect(view(page)).toContainText("صورة.png");
    const picture = view(page).getByTestId("view-picture");
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1200);
    const fitted = (await picture.boundingBox())!.width;
    await picture.click();
    await expect.poll(async () => (await picture.boundingBox())!.width).toBeGreaterThan(fitted);
    await close(page).click();
    await expect(view(page)).toBeHidden();

    await open(page, "clip.mp4").click();
    await expect.poll(() => playing(page).evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(0);
    expect(await playing(page).evaluate((v: HTMLVideoElement) => [v.controls, v.autoplay, v.paused])).toEqual([true, false, true]);
    await close(page).click();
    await expect(page.locator("video")).toHaveCount(0);

    await open(page, "solved.py").click();
    const code = view(page).getByTestId("view-code");
    await expect(code).toContainText("return a + b");
    await expect(code).toHaveAttribute("dir", "ltr");
    await expect(view(page).getByRole("button", { name: "نسخ الكود" })).toBeVisible();
    await close(page).click();

    await open(page, "book.ipynb").click();
    const book = view(page).getByTestId("view-notebook");
    await expect(book.getByRole("heading", { name: "عنوان الدفتر" })).toBeVisible();
    await expect(book).toContainText("print('from the notebook')");
    await expect(book.getByTestId("notebook-output")).toContainText("from the notebook");
    await close(page).click();

    await open(page, "data.csv").click();
    const table = view(page).getByTestId("view-table");
    await expect(table.getByRole("cell", { name: "Ali, A" })).toBeVisible();
    await expect(table.getByRole("row")).toHaveCount(3);
    await close(page).click();

    await open(page, "report.pdf").click();
    await expect(view(page).getByTestId("pdf-page-counter")).toHaveText("1 / 3", { timeout: 15_000 });
    await close(page).click();

    expect(seen.downloads).toBe(0);
    expect(seen.requests.filter((url) => url.startsWith(REMOTE))).toEqual([]);
    await page.close();
  });

  test("a thumbnail loads only when its row is open, and a file only when asked for", async () => {
    const page = await admin.newPage();
    const seen = watch(page);
    await page.goto(`/admin/sessions/${sessionId}`);
    await expect(studentRow(page, "وسائط")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(seen.requests.filter((url) => url.includes("/files/submission/"))).toEqual([]);

    await studentRow(page, "وسائط").getByTestId("student-chip").click();
    const thumbnail = open(page, "صورة.png").locator("img");
    await expect.poll(() => thumbnail.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1200);
    expect((await thumbnail.boundingBox())!.height).toBeLessThanOrEqual(128);
    const asked = seen.requests.filter((url) => url.includes("/files/submission/"));
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain(ids["صورة.png"]);
    await page.close();
  });

  test("a docx offers the download and nothing else", async () => {
    const page = await adminPage("غير موثوق");
    await open(page, "report.docx").click();
    await expect(view(page)).toContainText("DOCX");
    await expect(view(page).locator("iframe, object, embed")).toHaveCount(0);
    const download = page.waitForEvent("download");
    await view(page).getByRole("link", { name: "تحميل report.docx" }).click();
    expect((await download).suggestedFilename()).toBe("report.docx");
    await page.close();
  });

  test("an html file and a hostile notebook run nothing and load nothing from outside", async () => {
    const page = await adminPage("غير موثوق");
    const seen = watch(page);
    await open(page, "page.html").click();
    await expect(view(page).getByTestId("view-code")).toContainText("<script>window.__xss = 1</script>");
    await expect(view(page).locator("img, script, iframe")).toHaveCount(0);
    await close(page).click();

    await open(page, "evil.ipynb").click();
    const book = view(page).getByTestId("view-notebook");
    await expect(book.getByTestId("notebook-output").first()).toContainText("مش بيتعرض");
    await expect(book).toContainText("<img src=\"x\" onerror=");
    await expect(book.locator("img, script, iframe")).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(await xss(page)).toBeUndefined();
    expect(seen.requests.filter((url) => url.startsWith(REMOTE) || url.endsWith("/x"))).toEqual([]);
    await page.close();
  });

  test("a big file is shown in part, and a broken notebook offers the download", async () => {
    const page = await adminPage("كبير");
    await open(page, "big.txt").click();
    await expect(view(page).getByTestId("view-code")).toContainText("start");
    await expect(view(page).getByTestId("view-partial")).toBeVisible();
    await expect(view(page).getByTestId("view-code")).not.toContainText("THE-END");
    await expect(view(page).getByRole("link", { name: "تحميل big.txt" })).toBeVisible();
    await close(page).click();

    await open(page, "broken.ipynb").click();
    await expect(view(page).getByTestId("view-failed")).toBeVisible();
    await expect(view(page).getByRole("link", { name: "تحميل broken.ipynb" })).toBeVisible();
    await page.close();
  });

  test("next, previous, the arrow keys, Escape and focus", async () => {
    const page = await adminPage("وسائط");
    const opener = open(page, "صورة.png");
    await opener.click();
    const heading = view(page).getByRole("heading");
    await expect(heading).toHaveText("صورة.png");
    await view(page).getByRole("button", { name: "الملف التالي" }).click();
    await expect(heading).toHaveText("clip.mp4");
    await view(page).getByRole("button", { name: "الملف السابق" }).click();
    await expect(heading).toHaveText("صورة.png");

    // Right to left, like the platform's decks: the left arrow goes forward.
    await close(page).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(heading).toHaveText("clip.mp4");
    // Inside a player the arrows belong to the player.
    await playing(page).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(heading).toHaveText("clip.mp4");
    await close(page).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(heading).toHaveText("solved.py");
    // So does a box that scrolls sideways.
    await view(page).getByTestId("view-code").focus();
    await page.keyboard.press("ArrowRight");
    await expect(heading).toHaveText("solved.py");

    await page.keyboard.press("Escape");
    await expect(view(page)).toBeHidden();
    await expect(opener).toBeFocused();
    await page.close();
  });

  let extra = 20;

  /** A new exercise opened in the session: the page refreshes itself and shows it. */
  async function changeTheSession(page: Page) {
    const title = `جديد ${crypto.randomUUID().slice(0, 6)}`;
    const activity = await insert(api, "activities", { lesson_id: lessonId, kind: "exercise", position: (extra += 1), title, instructions: "x" });
    await insert(api, "session_activities", { session_id: sessionId, activity_id: activity.id });
    await expect(page.getByText(title)).toBeAttached({ timeout: 30_000 });
  }

  test("the view, the video's place and the picture's zoom survive a live refresh", async () => {
    test.setTimeout(90_000);
    const page = await adminPage("وسائط");
    await open(page, "clip.mp4").click();
    await expect.poll(() => playing(page).evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(0);
    await playing(page).evaluate((v: HTMLVideoElement) => {
      v.currentTime = 3;
      (v as never as { __same: boolean }).__same = true;
    });
    const seen = watch(page);
    await changeTheSession(page);
    await expect(view(page)).toBeVisible();
    expect(await playing(page).evaluate((v) => (v as never as { __same?: boolean }).__same)).toBe(true);
    expect(await time(page)).toBeCloseTo(3, 0);
    expect(seen.requests.filter((url) => url.includes("/files/submission/"))).toEqual([]);

    await view(page).getByRole("button", { name: "الملف السابق" }).click();
    const picture = view(page).getByTestId("view-picture");
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1200);
    await picture.click();
    const box = view(page).getByTestId("view-body");
    await box.evaluate((e) => e.querySelector("[data-scrollbox]")!.scrollTo(-200, 100));
    const before = await box.evaluate((e) => [e.querySelector("[data-scrollbox]")!.scrollLeft, e.querySelector("[data-scrollbox]")!.scrollTop]);
    expect(before[1]).toBeGreaterThan(0);
    await changeTheSession(page);
    const after = await box.evaluate((e) => [e.querySelector("[data-scrollbox]")!.scrollLeft, e.querySelector("[data-scrollbox]")!.scrollTop]);
    expect(after).toEqual(before);
    await expect(studentRow(page, "وسائط").getByTestId("student-chip")).toHaveAttribute("aria-expanded", "true");
    await page.close();
  });

  test("a video whose link expired gets a new one and continues from the same second", async () => {
    const page = await adminPage("وسائط");
    await open(page, "clip.mp4").click();
    const video = playing(page);
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(0);
    await video.evaluate((v: HTMLVideoElement) => (v.currentTime = 4));
    await expect.poll(() => time(page)).toBeCloseTo(4, 0);
    const seen = watch(page);
    // What the browser raises when storage refuses the next piece of an old link.
    await video.evaluate((v) => v.dispatchEvent(new Event("error")));
    await expect.poll(() => seen.requests.some((url) => url.includes(ids["clip.mp4"]))).toBe(true);
    await expect.poll(() => time(page)).toBeCloseTo(4, 0);
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThan(0);
    await expect(view(page).getByTestId("view-failed")).toHaveCount(0);
    await page.close();
  });

  test("?view=1 keeps the access rules and drops only the download option", async () => {
    const link = (context: BrowserContext, name: string, headers?: Record<string, string>) =>
      context.request.get(`/files/submission/${ids[name]}?view=1`, { maxRedirects: 0, headers });

    for (const context of [admin, s1]) {
      const shown = await link(context, "صورة.png");
      expect(shown.status()).toBe(307);
      expect(shown.headers()["cache-control"]).toBe("no-store");
      expect(shown.headers()["location"]).toContain("/object/sign/submissions/");
      expect(shown.headers()["location"]).not.toContain("download=");
    }
    expect((await link(admin, "report.docx")).headers()["location"]).toContain("download=");
    // Opened as a page of its own, a student's file is never shown by the browser.
    expect((await link(admin, "page.html", { "Sec-Fetch-Dest": "document" })).headers()["location"]).toContain("download=");
    for (const name of Object.values(ANSWERS).flat().map((file) => file.name)) {
      expect((await link(s2, name)).status(), name).toBe(404);
    }
    const visitor = await s2.browser()!.newContext();
    const signedOut = await link(visitor, "صورة.png");
    expect(signedOut.headers()["location"]).toContain("/login");
    await visitor.close();
  });

  test("the student opens their own files in the same view, on a 360 px phone", async () => {
    const page = await s1.newPage();
    await page.setViewportSize({ width: 360, height: 740 });
    const seen = watch(page);
    await page.goto(`/s/${sessionId}`);
    const card = page.getByTestId("student-activity").filter({ hasText: "وسائط" });
    await card.getByRole("button", { name: "عرض solved.py", exact: true }).click();
    await expect(view(page)).toContainText("Student One");
    await expect(view(page).getByTestId("view-code")).toContainText("return a + b");
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth);
    expect(await wide()).toBeLessThanOrEqual(360);
    expect((await view(page).boundingBox())!.width).toBeLessThanOrEqual(360);
    await close(page).click();
    await expect(card.getByRole("button", { name: "عرض solved.py", exact: true })).toBeFocused();
    expect(await wide()).toBeLessThanOrEqual(360);
    expect(seen.downloads).toBe(0);
    await page.close();
  });
});
