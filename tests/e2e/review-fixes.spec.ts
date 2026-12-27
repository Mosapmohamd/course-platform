import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { expect, test, type BrowserContext, type Page, type FileChooser } from "@playwright/test";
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

const ADMIN1 = "00000000-0000-4000-8000-000000000101";
const S = ["00000000-0000-4000-8000-000000000201", "00000000-0000-4000-8000-000000000202"];
const SENTENCE =
  "`reviews.csv` (30 review، عمودين `text` و `label`؛ الـ 1 إيجابي والـ 0 سلبي)، و `TextDataset` جاهزة.";
const INSTRUCTIONS = [
  "## TextDataset جاهز",
  "",
  SENTENCE,
  "",
  "Load the file first.",
  "",
  "- DataLoader بحجم 8",
  "- `pip install torch`",
  "- Train for 3 epochs",
  "",
  "| model اسم | accuracy |",
  "| --- | --- |",
  "| BERT | 90 |",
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

async function insert(api: SupabaseClient, table: string, row: object): Promise<{ id: string }> {
  const { data, error } = await api.from(table).insert(row).select().single();
  if (error) throw new Error(`${table}: ${error.message}`);
  return data as { id: string };
}

/** A fresh cohort with two students and two open exercises. */
async function setUp() {
  const api = await apiAs("admin1@example.com");
  const suffix = `${Date.now()}-${crypto.randomUUID().slice(0, 5)}`;
  const names = {
    course: `مراجعة ${suffix}`,
    lesson: `BERT في العربي ${suffix}`,
    cohort: `دفعة المراجعة ${suffix}`,
    first: `Tokenizer بالعربي ${suffix}`,
    second: `تمرين تاني ${suffix}`,
  };
  const courseId = (await insert(api, "courses", { owner_id: ADMIN1, title: names.course })).id;
  const lessonId = (await insert(api, "lessons", { course_id: courseId, position: 1, title: names.lesson })).id;
  const cohortId = (
    await insert(api, "cohorts", {
      course_id: courseId,
      name: names.cohort,
      meet_url: "https://meet.google.com/abc-defg-hij",
      join_code: crypto.randomUUID(),
    })
  ).id;
  for (const user_id of S) {
    await insert(api, "enrollments", { cohort_id: cohortId, user_id, status: "active" });
  }
  const sessionId = (
    await insert(api, "sessions", {
      cohort_id: cohortId,
      lesson_id: lessonId,
      starts_at: new Date(Date.now() - 3600_000).toISOString(),
      ends_at: new Date(Date.now() + 7200_000).toISOString(),
    })
  ).id;
  const opened: string[] = [];
  for (const [index, title] of [names.first, names.second].entries()) {
    const activity = await insert(api, "activities", {
      lesson_id: lessonId,
      kind: "exercise",
      position: index + 1,
      title,
      instructions: index === 0 ? INSTRUCTIONS : "جاوب.",
    });
    opened.push((await insert(api, "session_activities", { session_id: sessionId, activity_id: activity.id })).id);
  }
  return { api, names, courseId, cohortId, sessionId, opened };
}

const visible = (locator: ReturnType<Page["locator"]>) => locator.locator("visible=true");

/** Fills the login form that is on screen. Never reloads the page. */
async function signInHere(page: Page, email: string, landing: RegExp = /\/courses$/) {
  await visible(page.getByLabel("الإيميل")).fill(email);
  await visible(page.getByLabel("الباسورد", { exact: true })).fill("password123");
  await page.getByRole("button", { name: "دخول", exact: true }).click();
  await expect(page).toHaveURL(landing);
}

async function signOutHere(page: Page) {
  await page.getByRole("button", { name: "تسجيل الخروج" }).click();
  await expect(page).toHaveURL(/\/login$/);
}

// A value on window survives in-app navigation and dies with the document.
const mark = (page: Page) => page.evaluate(() => void ((window as never as { __old?: boolean }).__old = true));
const marked = (page: Page) => page.evaluate(() => Boolean((window as never as { __old?: boolean }).__old));

type World = Awaited<ReturnType<typeof setUp>>;
const cardOf = (page: Page, title: string) => page.getByTestId("student-activity").filter({ hasText: title });

async function openByLink(page: Page, world: World) {
  await page.locator(`a[href="/s/${world.sessionId}"]`).click();
  await expect(page).toHaveURL(`/s/${world.sessionId}`);
}

/** Student 1 sends one answer and leaves another half written. */
async function leaveWork(page: Page, world: World) {
  await openByLink(page, world);
  const first = cardOf(page, world.names.first);
  await first.getByLabel("إجابتك").fill("إجابة الطالب الأول");
  await first.getByRole("button", { name: "ابعت الإجابة" }).click();
  await expect(first.getByText("وصلت إجابتك")).toBeVisible();
  await cardOf(page, world.names.second).getByLabel("إجابتك").fill("مسودة الطالب الأول");
}

async function expectNothingOfStudentOne(page: Page, world: World) {
  await expect(cardOf(page, world.names.first).getByLabel("إجابتك")).toHaveValue("");
  await expect(cardOf(page, world.names.second).getByLabel("إجابتك")).toHaveValue("");
  await expect(page.getByText("وصلت إجابتك")).toHaveCount(0);
  expect(await page.content()).not.toContain("الطالب الأول");
}

test.describe("one account never sees another in the same tab", () => {
  test("after sign out, the next student gets a clean page and the draft waits for its owner", async ({ page }) => {
    const world = await setUp();
    await page.goto("/login");
    await signInHere(page, "s1@example.com");
    await leaveWork(page, world);

    await page.getByRole("link", { name: "كورساتي" }).click();
    // The session page has its own sign-out button: wait until it is off screen.
    await expect(page).toHaveURL("/courses");
    await mark(page);
    await signOutHere(page);
    expect(await marked(page)).toBe(false);

    await mark(page);
    await signInHere(page, "s2@example.com");
    expect(await marked(page)).toBe(false);
    await openByLink(page, world);
    await expectNothingOfStudentOne(page, world);

    await page.getByRole("link", { name: "كورساتي" }).click();
    // The session page has its own sign-out button: wait until it is off screen.
    await expect(page).toHaveURL("/courses");
    await signOutHere(page);
    await signInHere(page, "s1@example.com");
    await openByLink(page, world);
    await expect(cardOf(page, world.names.second).getByLabel("إجابتك")).toHaveValue("مسودة الطالب الأول");
  });

  test("after the session expires, a different student gets a clean page", async ({ page, context }) => {
    const world = await setUp();
    await page.goto("/login");
    await signInHere(page, "s1@example.com");
    await leaveWork(page, world);
    await page.getByRole("link", { name: "كورساتي" }).click();

    await context.clearCookies();
    await page.locator(`a[href="/s/${world.sessionId}"]`).click();
    await expect(page).toHaveURL(/\/login/);
    await signInHere(page, "s2@example.com", new RegExp(`/s/${world.sessionId}$|/courses$`));
    if (page.url().endsWith("/courses")) await openByLink(page, world);
    await expectNothingOfStudentOne(page, world);
  });

  test("an account changed in another tab does not inherit the form", async ({ page, context }) => {
    const world = await setUp();
    await page.goto("/login");
    await signInHere(page, "s1@example.com");
    await leaveWork(page, world);
    await page.getByRole("link", { name: "كورساتي" }).click();

    const other = await context.newPage();
    await other.goto("/courses");
    await signOutHere(other);
    await signInHere(other, "s2@example.com");

    await openByLink(page, world);
    await expect(cardOf(page, world.names.first).getByLabel("إجابتك")).toHaveValue("");
    await expect(cardOf(page, world.names.second).getByLabel("إجابتك")).toHaveValue("");
    await expect(page.getByText("وصلت إجابتك")).toHaveCount(0);
  });

  test("admin pages are gone after sign out, also with the Back button", async ({ page }) => {
    const world = await setUp();
    await page.goto("/login");
    await signInHere(page, "admin1@example.com", /\/admin$/);
    await page.locator(`a[href="/admin/cohorts/${world.cohortId}"]`).click();
    await page.locator(`a[href="/admin/sessions/${world.sessionId}"]`).click();
    await expect(page.getByTestId("session-activity").first()).toBeVisible();

    await signOutHere(page);
    await signInHere(page, "s1@example.com");

    const noAdminContent = async () => {
      await page.waitForLoadState("networkidle");
      await expect(page.getByTestId("session-activity")).toHaveCount(0);
      await expect(page.getByTestId("submission-row")).toHaveCount(0);
      await expect(page.getByTestId("student-row")).toHaveCount(0);
      await expect(page.getByRole("link", { name: "لوحة التحكم" })).toHaveCount(0);
    };
    await noAdminContent();
    for (let step = 0; step < 4 && page.url() !== "about:blank"; step++) {
      await page.goBack();
      await noAdminContent();
    }
  });

  test("a page restored from the back/forward cache reloads", async ({ page }) => {
    await page.goto("/login");
    await mark(page);
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
    await expect.poll(() => marked(page).catch(() => true)).toBe(false);
  });

  test("a failed sign out says so", async ({ page }) => {
    await page.goto("/login");
    await signInHere(page, "s1@example.com");
    await page.route("**/courses", (route) =>
      route.request().method() === "POST" ? route.abort() : route.continue()
    );
    await page.getByRole("button", { name: "تسجيل الخروج" }).click();
    await expect(page.getByText("حصل خطأ غير متوقع")).toBeVisible();
    await expect(page.getByRole("button", { name: "تسجيل الخروج" })).toBeEnabled();
  });

  test("sign up, sign in from a join link and password reset each load a new document", async ({ page }) => {
    const world = await setUp();
    const { data } = await world.api.from("cohorts").select("join_code").eq("id", world.cohortId).single();
    const email = `switch-${Date.now()}@example.com`;

    await page.goto(`/join/${data!.join_code}`);
    await page.getByLabel("الاسم الكامل").fill("طالب جديد");
    await page.getByLabel("الإيميل").fill(email);
    await page.getByLabel("الباسورد", { exact: true }).fill("password123");
    await mark(page);
    await page.getByRole("button", { name: "إنشاء حساب والانضمام" }).click();
    await expect(page).toHaveURL(/\/courses$/);
    expect(await marked(page)).toBe(false);

    await signOutHere(page);
    await page.goto(`/join/${data!.join_code}`);
    await page.getByRole("button", { name: "عندك حساب بالفعل؟ سجل دخول" }).click();
    await page.getByLabel("الإيميل").fill(email);
    await page.getByLabel("الباسورد", { exact: true }).fill("password123");
    await mark(page);
    await page.getByRole("button", { name: "دخول وانضمام" }).click();
    await expect(page).toHaveURL(/\/courses$/);
    expect(await marked(page)).toBe(false);

    const service = createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SECRET_KEY"), {
      auth: { persistSession: false },
    });
    const link = await service.auth.admin.generateLink({ type: "recovery", email });
    await page.goto(`/reset?token_hash=${link.data.properties!.hashed_token}`);
    await page.getByLabel("الباسورد الجديد", { exact: true }).fill("password456");
    await mark(page);
    await page.getByRole("button", { name: "تغيير الباسورد" }).click();
    await expect(page).toHaveURL(/\/login\?reset=1$/);
    expect(await marked(page)).toBe(false);
  });
});

test.describe("choosing files and text direction", () => {
  let world: World;
  let context: BrowserContext;

  test.beforeAll(async ({ browser }) => {
    world = await setUp();
    context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("/login");
    await signInHere(page, "s1@example.com");
    await page.close();
  });

  test.afterAll(async () => {
    await context?.close();
  });

  const file = (name: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from("x") });

  async function open(width?: number) {
    const page = await context.newPage();
    if (width) await page.setViewportSize({ width, height: 740 });
    await page.goto(`/s/${world.sessionId}`);
    return page;
  }

  test("files chosen one at a time add up, each can be removed, and the limit counts saved ones", async () => {
    const page = await open();
    const box = cardOf(page, world.names.second);
    const input = box.getByLabel("ملفات الإجابة");
    const chosen = box.getByTestId("chosen-file");
    const remove = (name: string) => box.getByRole("button", { name: `شيل ${name}` }).click();

    await input.setInputFiles(file("a.txt"));
    await input.setInputFiles(file("b.txt"));
    await expect(chosen).toHaveText([/a\.txt/, /b\.txt/]);
    await remove("a.txt");
    await expect(chosen).toHaveText([/b\.txt/]);
    await input.setInputFiles(file("a.txt"));
    await expect(chosen).toHaveText([/b\.txt/, /a\.txt/]);

    await box.getByRole("button", { name: "ابعت الإجابة" }).click();
    await expect(box.getByRole("link", { name: "a.txt" })).toBeVisible();
    await expect(chosen).toHaveCount(0);

    await input.setInputFiles(file("c.txt"));
    await input.setInputFiles(file("d.txt"));
    await expect(box.getByText("أقصى عدد 3 ملفات")).toBeVisible();
    await expect(box.getByRole("button", { name: "حدّث الإجابة" })).toBeDisabled();
    await remove("d.txt");
    await box.getByRole("button", { name: "حدّث الإجابة" }).click();
    await expect(box.getByRole("link", { name: "c.txt" })).toBeVisible();
    await page.close();
  });

  test("an Arabic button opens the file picker from the keyboard and the native input is hidden", async () => {
    const page = await open(360);
    const box = cardOf(page, world.names.first);
    const size = await box.getByLabel("ملفات الإجابة").boundingBox();
    expect(size === null || size.width <= 1).toBe(true);

    const button = box.getByRole("button", { name: "اختار ملفات" });
    // The button is on screen before React is listening to it, so press until it answers.
    const picker = await (async () => {
      let chooser: FileChooser | undefined;
      await expect(async () => {
        const next = page.waitForEvent("filechooser", { timeout: 1_000 });
        await button.focus();
        await page.keyboard.press("Enter");
        chooser = await next;
      }).toPass();
      return chooser!;
    })();
    await picker.setFiles(file("من الكيبورد.txt"));
    await expect(box.getByTestId("chosen-file")).toContainText("من الكيبورد.txt");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
    await page.close();
  });

  test("instructions and titles choose their direction from Arabic letters", async () => {
    const page = await open();
    const box = cardOf(page, world.names.first);
    const dir = (selector: string, text: string) => box.locator(selector).filter({ hasText: text });

    await expect(dir("p", "reviews.csv")).toHaveAttribute("dir", "rtl");
    await expect(dir("p", "Load the file first.")).toHaveAttribute("dir", "ltr");
    await expect(dir("h4", "TextDataset")).toHaveAttribute("dir", "rtl");
    await expect(dir("li", "DataLoader")).toHaveAttribute("dir", "rtl");
    await expect(dir("li", "Train for 3 epochs")).toHaveAttribute("dir", "ltr");
    expect(await dir("li", "pip install torch").getAttribute("dir")).toBeNull();
    await expect(dir("li", "pip install torch")).toHaveCSS("direction", "rtl");
    await expect(dir("th", "model")).toHaveAttribute("dir", "rtl");
    await expect(dir("th", "accuracy")).toHaveAttribute("dir", "ltr");
    expect(await dir("td", "90").getAttribute("dir")).toBeNull();

    await expect(box.getByText(world.names.first, { exact: true })).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("heading", { level: 1, name: world.names.lesson })).toHaveAttribute("dir", "rtl");
    await page.goto("/courses");
    await expect(page.getByText(world.names.lesson, { exact: true })).toHaveAttribute("dir", "rtl");
    await page.close();
  });

  test("each line of an answer chooses its own direction", async ({ browser }) => {
    const student = await apiAs("s2@example.com");
    const sent = await student.rpc("submit_work", {
      p_session_activity_id: world.opened[0],
      p_body: "Colab الرابط بتاعي\nIt works fine.\n\nhttps://colab.research.google.com/x",
      p_files: [],
    });
    expect(sent.error).toBeNull();

    const admin = await browser.newContext();
    const page = await admin.newPage();
    await page.goto("/login");
    await signInHere(page, "admin1@example.com", /\/admin$/);
    await page.goto(`/admin/sessions/${world.sessionId}`);
    const card = page.getByTestId("session-activity").filter({ hasText: world.names.first });
    await expect(card.getByText(world.names.first, { exact: true })).toHaveAttribute("dir", "rtl");
    const row = card.getByTestId("submission-row").filter({ hasText: "It works fine." });
    await row.getByTestId("student-chip").click();
    const line = (text: string) => row.getByTestId("answer-line").filter({ hasText: text });
    await expect(line("الرابط")).toHaveAttribute("dir", "rtl");
    await expect(line("It works fine.")).toHaveAttribute("dir", "ltr");
    await expect(line("https://")).toHaveAttribute("dir", "ltr");
    await admin.close();
  });
});
