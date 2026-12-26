import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";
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
  s4: "00000000-0000-4000-8000-000000000204",
};

const deckHtml = fs.readFileSync("tests/fixtures/deck.html");
const deckPdf = fs.readFileSync("tests/fixtures/deck.pdf");
const MB = 1024 * 1024;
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

async function insert<T>(api: SupabaseClient, table: string, row: object): Promise<T> {
  const { data, error } = await api.from(table).insert(row).select().single();
  if (error) throw new Error(`${table}: ${error.message}`);
  return data as T;
}

let api: SupabaseClient;
let admin: BrowserContext;
let student: BrowserContext;
let removed: BrowserContext;
let courseId: string;
let lessonId: string;
let editorLessonId: string;
let sessionId: string;
const material: Record<string, string> = {};

async function addFile(
  lesson: string,
  course: string,
  key: string,
  options: { name: string; type: string; body: Buffer; visibility?: string; position: number }
) {
  const ext = options.name.split(".").pop();
  const storagePath = `${course}/${lesson}/${crypto.randomUUID()}.${ext}`;
  const upload = await api.storage
    .from("materials")
    .upload(storagePath, options.body, { contentType: options.type });
  if (upload.error) throw upload.error;
  const row = await insert<{ id: string }>(api, "materials", {
    lesson_id: lesson,
    position: options.position,
    title: key,
    kind: "file",
    storage_path: storagePath,
    file_name: options.name,
    mime_type: options.type,
    visibility: options.visibility ?? "always",
  });
  material[key] = row.id;
}

/** A row's other actions sit behind its "more" button. */
async function openMore(item: Locator) {
  const more = item.getByRole("button", { name: /^المزيد/ });
  if ((await more.getAttribute("aria-expanded")) !== "true") await more.click();
}

test.describe.serial("materials, viewer and presenter", () => {
  test.beforeAll(async ({ browser }) => {
    const suffix = `${Date.now()}-${crypto.randomUUID().slice(0, 5)}`;
    api = await apiAs("admin1@example.com");

    const course = await insert<{ id: string }>(api, "courses", { owner_id: ID.admin1, title: `مواد ${suffix}` });
    courseId = course.id;
    const other = await insert<{ id: string }>(api, "courses", { owner_id: ID.admin1, title: `تاني ${suffix}` });
    const lesson = await insert<{ id: string }>(api, "lessons", { course_id: courseId, position: 1, title: "درس العرض" });
    lessonId = lesson.id;
    const editor = await insert<{ id: string }>(api, "lessons", { course_id: courseId, position: 2, title: "درس المحرر" });
    editorLessonId = editor.id;
    const otherLesson = await insert<{ id: string }>(api, "lessons", { course_id: other.id, position: 1, title: "درس تاني" });

    const cohort = async (course_id: string, name: string) =>
      insert<{ id: string }>(api, "cohorts", {
        course_id,
        name,
        meet_url: "https://meet.google.com/abc-defg-hij",
        join_code: crypto.randomUUID(),
      });
    const mine = await cohort(courseId, `دفعة ${suffix}`);
    const theirs = await cohort(other.id, `دفعة تانية ${suffix}`);
    await insert(api, "enrollments", { cohort_id: mine.id, user_id: ID.s1, status: "active" });
    await insert(api, "enrollments", { cohort_id: mine.id, user_id: ID.s4, status: "removed" });
    const session = await insert<{ id: string }>(api, "sessions", {
      cohort_id: mine.id,
      lesson_id: lessonId,
      starts_at: iso(-HOUR),
      ends_at: iso(2 * HOUR),
    });
    sessionId = session.id;
    await insert(api, "sessions", { cohort_id: theirs.id, lesson_id: otherLesson.id, starts_at: iso(-HOUR), ends_at: iso(HOUR) });

    await addFile(lessonId, courseId, "html", { name: "deck.html", type: "text/html", body: deckHtml, position: 1 });
    await addFile(lessonId, courseId, "pdf", { name: "deck.pdf", type: "application/pdf", body: deckPdf, position: 2 });
    await addFile(lessonId, courseId, "adminOnly", { name: "notes.pdf", type: "application/pdf", body: deckPdf, visibility: "admin_only", position: 3 });
    await addFile(lessonId, courseId, "after", { name: "solutions.pdf", type: "application/pdf", body: deckPdf, visibility: "after_session", position: 4 });
    await addFile(otherLesson.id, other.id, "otherCourse", { name: "other.pdf", type: "application/pdf", body: deckPdf, position: 1 });

    admin = await signedIn(browser, "admin1@example.com", /\/admin$/);
    student = await signedIn(browser, "s1@example.com", /\/courses$/);
    removed = await signedIn(browser, "s4@example.com", /\/courses$/);
  });

  test.afterAll(async () => {
    await admin?.close();
    await student?.close();
    await removed?.close();
  });

  const editorRow = (page: Page) => page.locator('[data-testid="lesson-row"]', { hasText: "درس المحرر" });
  const rows = (page: Page) => editorRow(page).getByTestId("material-row");
  const row = (page: Page, title: string) => rows(page).filter({ hasText: title });

  async function openEditor(page: Page) {
    await page.goto(`/admin/courses/${courseId}`);
    // Its lesson has no session, so its row starts closed.
    await editorRow(page).locator('[aria-controls^="lesson-panel-"]').click();
  }

  async function uploadThroughEditor(
    page: Page,
    file: string | { name: string; mimeType: string; buffer: Buffer },
    title: string
  ) {
    const lesson = editorRow(page);
    await lesson.getByRole("button", { name: "إضافة ملف" }).click();
    await lesson.getByLabel("اختر ملف").setInputFiles(file);
    await lesson.getByLabel("عنوان المادة").fill(title);
    await lesson.getByRole("button", { name: "رفع", exact: true }).click();
    await expect(row(page, title)).toBeVisible({ timeout: 30_000 });
  }

  const storedRow = async (title: string) => {
    const { data, error } = await api
      .from("materials")
      .select("storage_path, mime_type, visibility, url")
      .eq("lesson_id", editorLessonId)
      .eq("title", title)
      .maybeSingle();
    if (error) throw error;
    return data;
  };

  const objectExists = async (objectPath: string) => {
    const folder = objectPath.split("/").slice(0, 2).join("/");
    const { data, error } = await api.storage.from("materials").list(folder);
    if (error) throw error;
    return data.some((entry) => `${folder}/${entry.name}` === objectPath);
  };

  test("an HTML deck runs, moves with the arrow keys, and is isolated", async () => {
    const page = await student.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`/view/${material.html}`);

    const iframe = page.getByTestId("html-deck-frame");
    await expect(iframe).toHaveAttribute("sandbox", "allow-scripts allow-popups allow-popups-to-escape-sandbox");
    await expect(iframe).toHaveAttribute("allow", "fullscreen");

    const deck = page.frameLocator('[data-testid="html-deck-frame"]');
    await expect(deck.locator("#slide")).toHaveText("Slide 1");
    await expect(deck.locator("#isolation")).toHaveText("isolated");
    await expect(deck.locator("#arabic")).toHaveText("شريحة تجريبية");

    await deck.locator("body").click();
    await page.keyboard.press("ArrowLeft");
    await expect(deck.locator("#slide")).toHaveText("Slide 2");
    // Written after replaceState and pushState: proves neither one threw.
    await expect(deck.locator("#after")).toHaveText("after:2");
    await expect(deck.locator("#error")).toHaveText("");
    await expect(deck.locator("html")).not.toHaveAttribute("data-error", /.*/);
    expect(errors).toEqual([]);
    await page.close();
  });

  test("present fills the screen and the first arrow key reaches the deck", async () => {
    const page = await student.newPage();
    await page.goto(`/view/${material.html}`);
    const deck = page.frameLocator('[data-testid="html-deck-frame"]');
    await expect(deck.locator("#slide")).toHaveText("Slide 1");

    await page.getByRole("button", { name: "ابدأ العرض" }).click();
    await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
    await expect(page.getByTestId("html-deck-frame")).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(deck.locator("#slide")).toHaveText("Slide 2");
    await page.close();
  });

  for (const kind of ["html", "pdf"] as const) {
    test(`Present pressed while the ${kind} deck loads still gives it the keyboard`, async () => {
      const page = await student.newPage();
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      await page.route(`**/files/material/${material[kind]}`, async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(`/view/${material[kind]}`);
      await page.getByRole("button", { name: "ابدأ العرض" }).click();
      await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
      release();
      await expect
        .poll(() => page.evaluate(() => Boolean(document.activeElement?.hasAttribute("data-deck-focus"))))
        .toBe(true);
      if (kind === "html") {
        await page.keyboard.press("ArrowLeft");
        await expect(page.frameLocator('[data-testid="html-deck-frame"]').locator("#slide")).toHaveText("Slide 2");
      } else {
        await expect(page.getByTestId("pdf-page-counter")).toHaveText("1 / 3");
        await page.keyboard.press("ArrowLeft");
        await expect(page.getByTestId("pdf-page-counter")).toHaveText("2 / 3");
      }
      await page.close();
    });
  }

  test("outline links keep their border", async () => {
    const page = await admin.newPage();
    await page.goto(`/view/${material.pdf}`);
    const border = (name: string) =>
      page.getByRole("link", { name, exact: true }).first().evaluate((e) => getComputedStyle(e).borderTopColor);
    expect(await border("تحميل")).not.toBe("rgba(0, 0, 0, 0)");
    await page.goto(`/admin/courses/${courseId}`);
    // The links sit behind each file row's "more" button.
    await expect(page.getByTestId("material-row").filter({ visible: true }).first()).toBeVisible();
    for (const item of await page.getByTestId("material-row").filter({ visible: true }).all()) await openMore(item);
    for (const name of ["عرض", "تحميل"]) expect(await border(name)).not.toBe("rgba(0, 0, 0, 0)");
    await page.close();
    const learner = await student.newPage();
    await learner.goto(`/s/${sessionId}`);
    for (const name of ["عرض", "تحميل"]) {
      const color = await learner.getByRole("link", { name, exact: true }).first()
        .evaluate((e) => getComputedStyle(e).borderTopColor);
      expect(color).not.toBe("rgba(0, 0, 0, 0)");
    }
    await learner.close();
    const titles = await admin.newPage();
    await titles.goto(`/view/${material.pdf}`);
    await expect(titles.getByRole("heading", { level: 1 })).toHaveAttribute("dir", "ltr");
    await titles.goto(`/admin/courses/${courseId}`);
    await expect(titles.getByText("pdf", { exact: true }).first()).toHaveAttribute("dir", "ltr");
    await titles.close();
  });

  test("a PDF deck is sharp and moves with every navigation key", async ({ browser }) => {
    const context = await browser.newContext({
      storageState: await student.storageState(),
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    const worker = page.waitForEvent("worker");
    await page.goto(`/view/${material.pdf}`);
    // Our own build, never a CDN.
    expect(new URL((await worker).url()).pathname).toContain("/_next/");

    const counter = page.getByTestId("pdf-page-counter");
    await expect(counter).toHaveText("1 / 3");
    await expect
      .poll(() =>
        page.getByTestId("pdf-canvas").evaluate((c: HTMLCanvasElement) => c.width / c.clientWidth)
      )
      .toBeGreaterThan(1.9);

    for (const [key, expected] of [
      ["ArrowLeft", "2 / 3"],
      ["PageDown", "3 / 3"],
      ["PageUp", "2 / 3"],
      ["ArrowRight", "1 / 3"],
      ["Space", "2 / 3"],
    ]) {
      await page.keyboard.press(key);
      await expect(counter, key).toHaveText(expected);
    }
    await context.close();
  });

  test("signed out goes to login with next, and login returns to the file", async ({ browser }) => {
    const context = await browser.newContext();
    for (const url of [`/files/material/${material.pdf}`, `/view/${material.pdf}`]) {
      const res = await context.request.get(url, { maxRedirects: 0 });
      expect(res.status(), url).toBe(307);
      const location = new URL(res.headers()["location"], "http://127.0.0.1:3000");
      expect(location.pathname).toBe("/login");
      expect(location.searchParams.get("next")).toBe(url);
    }
    await context.close();
  });

  test("a student gets only the files they may see", async () => {
    for (const key of ["adminOnly", "after", "otherCourse"]) {
      for (const url of [`/files/material/${material[key]}`, `/view/${material[key]}`]) {
        const res = await student.request.get(url, { maxRedirects: 0 });
        expect(res.status(), `${key} ${url}`).toBe(404);
      }
    }
    for (const url of [
      `/files/material/${material.pdf}`,
      `/view/${material.pdf}`,
      "/files/material/not-an-id",
      "/view/not-an-id",
      `/files/material/${crypto.randomUUID()}`,
    ]) {
      const res = await removed.request.get(url, { maxRedirects: 0 });
      expect(res.status(), `removed ${url}`).toBe(404);
    }

    const allowed = await student.request.get(`/files/material/${material.pdf}`, { maxRedirects: 0 });
    expect(allowed.status()).toBe(307);
    expect(allowed.headers()["cache-control"]).toBe("no-store");
    expect(allowed.headers()["location"]).toContain("/storage/v1/object/sign/materials/");
    expect(allowed.headers()["location"]).toContain("download=deck.pdf");
  });

  test("an after_session file opens once the session has ended", async () => {
    const { error } = await api
      .from("sessions")
      .update({ starts_at: iso(-2 * HOUR), ends_at: iso(-60_000) })
      .eq("id", sessionId);
    expect(error).toBeNull();

    const file = await student.request.get(`/files/material/${material.after}`, { maxRedirects: 0 });
    expect(file.status()).toBe(307);
    const view = await student.request.get(`/view/${material.after}`, { maxRedirects: 0 });
    expect(view.status()).toBe(200);
  });

  test("a student opens their own submission file and no one else's", async () => {
    const activity = await insert<{ id: string }>(api, "activities", {
      lesson_id: lessonId, kind: "exercise", position: 1, title: "تمرين",
    });
    const opened = await insert<{ id: string }>(api, "session_activities", {
      session_id: sessionId, activity_id: activity.id,
    });
    const s1 = await apiAs("s1@example.com");
    const objectPath = `${opened.id}/${ID.s1}/${crypto.randomUUID()}.txt`;
    const upload = await s1.storage.from("submissions").upload(objectPath, Buffer.from("x"));
    expect(upload.error).toBeNull();
    const submitted = await s1.rpc("submit_work", {
      p_session_activity_id: opened.id,
      p_body: "",
      p_files: [{ path: objectPath, name: "حل.txt" }],
    });
    expect(submitted.error).toBeNull();
    const { data } = await s1.from("submission_files").select("id").eq("storage_path", objectPath).single();
    const url = `/files/submission/${data!.id}`;

    const own = await student.request.get(url, { maxRedirects: 0 });
    expect(own.status()).toBe(307);
    expect(own.headers()["location"]).toContain("/object/sign/submissions/");
    const other = await removed.request.get(url, { maxRedirects: 0 });
    expect(other.status()).toBe(404);
  });

  test("an Arabic file name survives a download, even two hours after the page opened", async () => {
    const page = await admin.newPage();
    await page.clock.install();
    await openEditor(page);
    await uploadThroughEditor(page, { name: "محاضرة 2.pdf", mimeType: "application/pdf", buffer: deckPdf }, "محاضرة");
    await openMore(row(page, "محاضرة"));
    await expect(row(page, "محاضرة").getByRole("link", { name: "عرض" })).toBeVisible();

    await page.clock.fastForward("02:00:00");
    const download = page.waitForEvent("download");
    await row(page, "محاضرة").getByRole("link", { name: "تحميل" }).click();
    expect((await download).suggestedFilename()).toBe("محاضرة 2.pdf");
    await page.close();
  });

  test("a notebook with no MIME type only downloads, under its own name", async () => {
    const page = await admin.newPage();
    await openEditor(page);
    // setInputFiles guesses a type from the extension, so build the File in the page.
    const lesson = editorRow(page);
    await lesson.getByRole("button", { name: "إضافة ملف" }).click();
    await lesson.getByLabel("اختر ملف").evaluate((input: HTMLInputElement) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File(["{}"], "دفتر 1.ipynb", { type: "" }));
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await lesson.getByLabel("عنوان المادة").fill("دفتر");
    await lesson.getByRole("button", { name: "رفع", exact: true }).click();
    await expect(row(page, "دفتر")).toBeVisible({ timeout: 30_000 });
    expect((await storedRow("دفتر"))?.mime_type).toBe("application/octet-stream");
    await openMore(row(page, "دفتر"));
    await expect(row(page, "دفتر").getByRole("link", { name: "عرض" })).toHaveCount(0);

    const download = page.waitForEvent("download");
    await row(page, "دفتر").getByRole("link", { name: "تحميل" }).click();
    expect((await download).suggestedFilename()).toBe("دفتر 1.ipynb");
    await page.close();
  });

  test("the admin adds a link, renames it, changes who sees it, reorders and deletes", async () => {
    const page = await admin.newPage();
    await openEditor(page);
    const lesson = editorRow(page);

    await lesson.getByRole("button", { name: "إضافة رابط" }).click();
    await lesson.getByLabel("عنوان المادة").fill("رابط كولاب");
    await lesson.getByLabel("رابط المادة").fill("javascript:alert(1)");
    await lesson.getByRole("button", { name: "حفظ الرابط" }).click();
    await expect(lesson.getByText("الرابط لازم يبدأ بـ http:// أو https://")).toBeVisible();
    await lesson.getByLabel("رابط المادة").fill("https://colab.research.google.com/drive/abc");
    await lesson.getByRole("button", { name: "حفظ الرابط" }).click();
    await expect(row(page, "رابط كولاب")).toBeVisible();

    await openMore(row(page, "رابط كولاب"));
    await row(page, "رابط كولاب").getByRole("button", { name: "تعديل العنوان" }).click();
    await rows(page).getByLabel("عنوان المادة").fill("كولاب السيشن");
    await rows(page).getByRole("button", { name: "حفظ العنوان" }).click();
    await expect(row(page, "كولاب السيشن")).toBeVisible();

    const visibility = row(page, "كولاب السيشن").getByLabel("مين يشوفها");
    await expect(visibility.locator("option")).toHaveText([
      "ظاهرة دايماً",
      "تظهر بعد ما السيشن يخلص",
      "ظاهرة ليا أنا بس",
    ]);
    await visibility.selectOption("admin_only");
    await expect.poll(async () => (await storedRow("كولاب السيشن"))?.visibility).toBe("admin_only");

    await row(page, "كولاب السيشن").getByRole("button", { name: "تحريك المادة لأعلى" }).click();
    await expect(rows(page).nth(1)).toContainText("كولاب السيشن");

    await row(page, "كولاب السيشن").getByRole("button", { name: "مسح" }).click();
    await row(page, "كولاب السيشن").getByRole("button", { name: "تأكيد المسح" }).click();
    await expect(row(page, "كولاب السيشن")).toHaveCount(0);
    await page.close();
  });

  test("replacing and deleting a file leave no orphan objects", async () => {
    const page = await admin.newPage();
    await openEditor(page);
    await uploadThroughEditor(page, { name: "a.csv", mimeType: "text/csv", buffer: Buffer.from("a,b") }, "بيانات");
    const before = (await storedRow("بيانات"))!.storage_path!;

    await openMore(row(page, "بيانات"));
    await row(page, "بيانات").getByRole("button", { name: "استبدال الملف" }).click();
    await row(page, "بيانات").getByLabel("الملف الجديد").setInputFiles({
      name: "b.md", mimeType: "text/markdown", buffer: Buffer.from("# b"),
    });
    await row(page, "بيانات").getByRole("button", { name: "رفع البديل" }).click();
    await expect(row(page, "بيانات")).toContainText("b.md");
    const after = (await storedRow("بيانات"))!.storage_path!;
    expect(after).not.toBe(before);
    await expect.poll(() => objectExists(before)).toBe(false);
    expect(await objectExists(after)).toBe(true);

    await row(page, "بيانات").getByRole("button", { name: "مسح" }).click();
    await row(page, "بيانات").getByRole("button", { name: "تأكيد المسح" }).click();
    await expect(row(page, "بيانات")).toHaveCount(0);
    await expect.poll(() => objectExists(after)).toBe(false);
    await page.close();
  });

  test("a file over 50 MB is refused before uploading, and over 20 MB warns", async ({}, testInfo) => {
    const big = testInfo.outputPath("big.pdf");
    fs.writeFileSync(big, Buffer.alloc(50 * MB + 1));
    const large = testInfo.outputPath("large.pdf");
    fs.writeFileSync(large, Buffer.alloc(21 * MB));

    const page = await admin.newPage();
    await openEditor(page);
    let uploads = 0;
    await page.route("**/storage/v1/object/materials/**", async (route) => {
      uploads += 1;
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    const lesson = editorRow(page);
    await lesson.getByRole("button", { name: "إضافة ملف" }).click();
    await lesson.getByLabel("اختر ملف").setInputFiles(big);
    await expect(lesson.getByText("الملف أكبر من 50 ميجا")).toBeVisible();
    await expect(lesson.getByRole("button", { name: "رفع", exact: true })).toBeDisabled();
    expect(uploads).toBe(0);

    await lesson.getByLabel("اختر ملف").setInputFiles(large);
    await expect(lesson.getByText("أكبر من 20 ميجا")).toBeVisible();
    await lesson.getByLabel("عنوان المادة").fill("ملف كبير");
    await lesson.getByRole("button", { name: "رفع", exact: true }).click();
    await expect(lesson.getByRole("progressbar")).toBeVisible();
    await expect(row(page, "ملف كبير")).toBeVisible({ timeout: 60_000 });
    await openMore(row(page, "ملف كبير"));
    await expect(row(page, "ملف كبير").getByText("أكبر من 20 ميجا")).toBeVisible();
    await page.close();
  });

  test("the editor and the viewer fit a 360 px phone", async () => {
    const page = await admin.newPage();
    await page.setViewportSize({ width: 360, height: 740 });
    for (const url of [`/admin/courses/${courseId}`, `/view/${material.html}`, `/view/${material.pdf}`]) {
      await page.goto(url);
      // An earlier test ended the session, so the lesson's row starts closed.
      if (!url.startsWith("/view")) await page.locator('[aria-controls^="lesson-panel-"]').first().click();
      await expect(page.getByTestId(url.startsWith("/view") ? "deck-container" : "material-row").first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), url).toBeLessThanOrEqual(360);
    }
    await page.close();
  });
});
