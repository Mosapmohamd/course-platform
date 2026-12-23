# Build plan: course platform V1

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task by task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run Sunday's session (27 December 2026) of Python for AI (intermediate) from one page that holds the Meet link, slides, exercises, submissions and attendance.

**Architecture:** One Next.js app serves students and the admin. Supabase holds accounts, data and files, and decides access with row-level security (RLS). Student actions that need checking run as database functions.

**Tech stack:** Next.js 16, React 19, TypeScript, Tailwind 4, shadcn/ui, Supabase, pdf.js, Vitest, Playwright, pgTAP.

**Spec:** `docs/design.md`

## Two releases

Session 1 has already run, so the pilot covers sessions 2 to 6. Release 1 must pass its rehearsal by Saturday night. Release 2 is due before session 3.

| Target | Tasks | Result |
| --- | --- | --- |
| Thursday 24 December | 1 to 4 | Students can join a cohort, and the admin can set up the course |
| Friday 25 December | 5 and 6 | Slides present, exercises and tasks collect answers |
| Saturday 26 December | 7 to 9 | Attendance, session page, deployment, rehearsal, join link sent |
| Before session 3 | 10 to 13 | Grading, instant updates, admin overview, safeguards |

If Saturday runs short, drop work in this order. Each has a fallback that already works today.

| Drop | Use instead on Sunday |
| --- | --- |
| WhatsApp messages (Task 8) | Type the message by hand |
| Attendance (Task 7) | Names in the Meet chat, entered by hand later |
| My courses page (Task 8) | The direct link to the session page |

Joining, the session page, slides, and submitting cannot be dropped. If any of them fails Saturday's rehearsal, run Sunday on WhatsApp as usual and start the pilot with session 3.

## Global constraints

- Node 22.13 or later, and Docker Desktop running. The local Supabase needs both.
- Supabase CLI 3.8: its settings file is `supabase/config.jsonc`, and commands act on the local database unless given `--remote`.
- Never run `supabase db reset --remote`. It erases the live database.
- Next.js 16 names its request hook `proxy.ts`, at the project root. A `middleware.ts` file is the old name.
- Code, comments, commits and documentation are in English. Interface text is Arabic, right to left, and lives only in `lib/strings.ar.ts`.
- Commits credit only Mosap Abdel-Ghany: no co-author, session or "Generated with" lines, in commits or pull requests.
- Every table has RLS on and explicit grants. The service key is read only in `lib/supabase/admin.ts`, which only `lib/actions/auth.ts` imports.
- Times are stored as `timestamptz` in UTC and shown in `Africa/Cairo`.
- Fixed values: attendance code 6 digits, open 10 minutes, late after 15 minutes; student files 3 per answer, 10 MB each; course files 50 MB; password 8 characters; reset link 1 hour.

## Review focus

These are the five situations most likely to hurt a real student that the design does not spell out. Each has a test in the task named.

1. A phone reloads the browser tab while the student is in the Meet app. Their half-written answer must still be there (Task 6).
2. The session lasts 3.5 hours. A file link pressed in the third hour must still open (Task 5).
3. A file is named in Arabic, such as `محاضرة 2.pdf`. It must upload, and download under the same name (Task 5).
4. A removed student opens the join link again. They must stay removed (Task 2).
5. WhatsApp opens a reset link to build its preview. The link must still work for the student (Task 3).

## File map

| Path | Responsibility |
| --- | --- |
| `supabase/migrations/` | Tables, access rules, student functions, storage buckets |
| `supabase/seed.sql` | Local test users and data; never sent to the live database |
| `supabase/tests/` | pgTAP tests for tables, access and functions |
| `proxy.ts`, `lib/supabase/` | Session refresh, and the browser, server and admin clients |
| `lib/auth.ts` | `requireUser`, `requireAdmin` |
| `lib/actions/` | Server Actions, one file per subject: `auth`, `courses`, `cohorts`, `materials`, `activities`, `attendance`, `grades` |
| `lib/time.ts`, `lib/files.ts`, `lib/messages.ts` | Cairo time, storage paths, WhatsApp texts |
| `lib/errors.ts`, `lib/strings.ar.ts` | Error codes and all Arabic text |
| `app/login`, `app/join/[code]`, `app/reset` | Accounts |
| `app/courses`, `app/s/[sessionId]` | Student pages |
| `app/view/[materialId]`, `app/files/[kind]/[id]` | Viewer and presenter, file downloads |
| `app/admin/` | Admin pages |
| `components/` | `deck`, `answer-form`, `attendance`, `copy-message`, plus shadcn/ui |
| `tests/unit`, `tests/e2e` | Vitest and Playwright tests |

All Server Actions return this type, defined in `lib/errors.ts`:

```ts
export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: ErrorCode }
```

`ErrorCode` is the union of the codes named in the tasks below, plus `unexpected`. `lib/strings.ar.ts` holds one Arabic message per code.

## Release 1: ready for Sunday

### Task 1: Project, local database and tables

**Files**

- Create: the Next.js project, `supabase/config.jsonc`, `supabase/migrations/<time>_tables.sql`, `lib/database.types.ts`
- Test: `supabase/tests/tables.test.sql`

**Interfaces**

- Produces: the 14 tables of the design's Data model, and `Database` types for the app.

- [ ] **Step 1: Create the project**

```bash
npx create-next-app@16 course-platform --ts --tailwind --eslint --app --use-npm
cd course-platform
npm i @supabase/supabase-js @supabase/ssr zod react-markdown remark-gfm rehype-sanitize pdfjs-dist
npm i -D supabase vitest @playwright/test
npx shadcn init
npx supabase init
```

- [ ] **Step 2: Set four values in `supabase/config.jsonc`**

`auth.enable_signup: false`, `auth.minimum_password_length: 8`, `api.auto_expose_new_tables: false`, `storage.file_size_limit: "50MiB"`. Leave the `email` provider enabled, or nobody can sign in.

- [ ] **Step 3: Write the failing test**

```sql
begin;
create extension if not exists pgtap with schema extensions;
select plan(2);
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'), 14, 'there are 14 tables');
select is_empty(
  $$select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity$$,
  'RLS is on for every table');
select * from finish();
rollback;
```

- [ ] **Step 4: Run it and see it fail**

Run `npx supabase start`, then `npx supabase test db`. Expected: "there are 14 tables" fails with 0.

- [ ] **Step 5: Write the tables migration**

Use the table and field names of the design, with these decisions:

- Every `id` is `uuid default gen_random_uuid()`. `profiles.id` references `auth.users`.
- Fixed value lists are `text` with a `check`, not enum types.
- `materials` also has `file_name` and `mime_type`, so a download keeps its original name.
- `session_activities.opened_at` is not null: a row exists only once the admin opens the activity. `due_at` and `closed_at` are nullable.
- Unique pairs: `enrollments (cohort_id, user_id)`, `sessions (cohort_id, lesson_id)`, `session_activities (session_id, activity_id)`, `submissions (session_activity_id, user_id)`.
- `grades.submission_id` and `attendance (session_id, user_id)` are primary keys.
- Deleting a course removes its lessons, materials and unused activities. Deleting a lesson with a session, or an activity that was opened, is refused (`on delete restrict`).
- Checks: `sessions.ends_at > starts_at`; `attendance_windows.code ~ '^[0-9]{6}$'`; `grades.points >= 0`.
- A trigger on `auth.users` creates the profile, taking `full_name` from the user's metadata. It always sets `role` to `student`, whatever the metadata says.

- [ ] **Step 6: Run the tests again**

Run `npx supabase db reset`, then `npx supabase test db`. Expected: 2 tests pass.

- [ ] **Step 7: Generate types and commit**

```bash
npx supabase gen types typescript > lib/database.types.ts
git add . && git commit -m "Set up project and database tables"
```

### Task 2: Access rules and student functions

This task protects students' work and grades, so review it most carefully.

**Files**

- Create: `supabase/migrations/<time>_access.sql`, `supabase/migrations/<time>_student_functions.sql`, `supabase/seed.sql`
- Test: `supabase/tests/access.test.sql`, `supabase/tests/functions.test.sql`

**Interfaces**

- Produces, callable by signed-in users only:

```sql
join_cohort(p_code text) returns uuid                       -- the cohort id
submit_work(p_session_activity_id uuid, p_body text, p_files jsonb) returns uuid  -- the submission id
mark_attendance(p_session_id uuid, p_code text) returns text -- 'present' or 'late'
```

- `p_files` is an array of `{"path", "name", "size"}`.
- Produces two private buckets: `materials` (50 MB per file) and `submissions` (10 MB per file).
- Submission files are stored at `{session_activity_id}/{user_id}/{uuid}.{ext}`.

- [ ] **Step 1: Write the seed data**

Two admins each own one course. `admin1` owns cohort `c1`, and `admin2` owns cohort `c2`. All users share the password `password123`.

| Name | State |
| --- | --- |
| `s1`, `s2` | Active in `c1`; each has a submission to the open exercise, and `s2`'s is graded |
| `s3` | Active in `c2` |
| `s4` | Removed from `c1` |
| `c1` | Join code `join-c1`, open; one session now, one that ended yesterday |
| `closed` | A cohort of `admin1` with join code `join-closed`, joining closed |
| Activities in `c1` | An open exercise, a closed exercise, a task due in 1 hour, a task due 1 hour ago, and "Locked exercise", never opened |
| Materials in `c1` | One of each visibility, on the current session's lesson |

Add a `tests` schema with `tests.login(name)`, which switches to that user for the rest of the transaction, `tests.logout()`, and `tests.id(name)`, which returns a seeded row's id.

- [ ] **Step 2: Write the failing access tests**

```sql
select tests.login('s1');
select is((select count(*)::int from submissions), 1, 'a student sees only their own submission');
select is_empty('select 1 from grades', 'a student does not see another student''s grade');
select is_empty('select 1 from attendance_windows', 'a student never sees an attendance code');
select is_empty($$select 1 from activities where title = 'Locked exercise'$$, 'unopened work is hidden');
select is((select array_agg(visibility) from materials), array['always'], 'only allowed materials show');
select is((select count(*)::int from cohorts), 1, 'a student sees only their own cohort');
select throws_ok($$insert into grades (submission_id, points) values (tests.id('sub-s1'), 10)$$, '42501');
select throws_ok($$update profiles set role = 'admin' where id = tests.id('s1')$$, '42501');
select throws_ok($$update submissions set is_late = false$$, '42501');

select tests.login('s4');
select is_empty('select 1 from sessions', 'a removed student sees nothing');

select tests.login('admin2');
select is_empty($$select 1 from submissions where user_id = tests.id('s1')$$, 'an admin sees only their own courses');
```

Add one more for `after_session`: move the current session's `ends_at` into the past, and `s1` sees that material too. Add the same kind of check for files: `s1` finds `s1`'s object in `storage.objects`, and neither `s2`'s nor the `admin_only` material.

- [ ] **Step 3: Write the failing function tests**

| Caller and call | Expected |
| --- | --- |
| `s3` joins with `join-c1` | An active enrollment in `c1` |
| `s3` joins twice | One enrollment, no error |
| `s4` joins with `join-c1` | Error `removed` |
| Anyone joins with `nope` | Error `bad_code` |
| Anyone joins with `join-closed` | Error `joining_closed` |
| `s1` submits twice to the open exercise | One submission holding the second text |
| `s1` submits to the closed exercise | Error `activity_closed` |
| `s1` submits first to the overdue task | Saved with `is_late = true` |
| `s1` submits again to the overdue task | Error `deadline_passed` |
| `s2` edits the graded submission | Error `already_graded` |
| `s3` submits to `c1`'s exercise | Error `not_enrolled` |
| `s1` submits spaces and no files | Error `empty_answer` |
| `s1` submits 4 files | Error `too_many_files` |
| `s1` submits a file path inside `s2`'s folder | Error `bad_file` |
| `s1` sends the right code 5 minutes after the start | `present` |
| `s1` sends the right code 16 minutes after the start | `late` |
| `s1` sends a wrong or an expired code | Error `wrong_code` or `code_expired` |
| `s1` sends the code after the admin marked them `excused` | Stays `excused` |

Each row is one pgTAP assertion: `throws_ok(..., 'P0001', '<code>')` for errors, `is(...)` for the rest. Move `sessions.starts_at` inside the test for the two timing rows.

- [ ] **Step 4: Run both files and see them fail**

Run `npx supabase db reset`, then `npx supabase test db`.

- [ ] **Step 5: Write the access migration**

- Put helpers in a `private` schema, as `security definer` functions with an empty `search_path`: `private.owns_course(uuid)`, `private.owns_cohort(uuid)`, `private.is_active_in(cohort uuid)`, `private.can_read_material(uuid)`. Policies call these, which also avoids rules that loop into each other.
- `can_read_material` is true for the course owner. For a student it needs a session for that lesson in an active cohort of theirs, and a visibility of `always`, or `after_session` once `ends_at` has passed.
- Grants for `authenticated`: read on every table; write on tables the admin edits, limited to owners by policy. No direct write on `submissions` and `submission_files`. Update on `profiles` covers the `full_name` column only.
- Nothing is granted to `anon`.
- Storage: a student may upload to, read and delete in only their own folder of `submissions`, never overwrite files there, upload only while that activity is open, and delete only while that activity is open and no `submission_files` row references that path. `materials` follows `can_read_material`.

- [ ] **Step 6: Write the three functions**

They are `security definer` with an empty `search_path`, callable by `authenticated` only. Errors use `raise exception` with the code as the message. `submit_work` checks in this order: enrolled, still open, not graded, deadline, content, files. It replaces the file list on an edit. It also refuses text or files that the activity does not accept (`text_not_allowed`, `files_not_allowed`).

- [ ] **Step 7: Run the tests, then commit**

Run `npx supabase db reset`, `npx supabase test db` and `npx supabase db advisors`. Expected: all tests pass and no security warnings about public tables or functions.

```bash
git add supabase && git commit -m "Add access rules and student functions"
```

### Task 3: Accounts

**Files**

- Create: `proxy.ts`, `lib/supabase/client.ts`, `lib/supabase/server.ts`, `lib/supabase/proxy.ts`, `lib/supabase/admin.ts`, `lib/auth.ts`, `lib/errors.ts`, `lib/strings.ar.ts`, `lib/actions/auth.ts`, `app/login/page.tsx`, `app/join/[code]/page.tsx`, `app/reset/page.tsx`
- Modify: `app/layout.tsx` (`lang="ar"`, `dir="rtl"`)
- Test: `tests/e2e/accounts.spec.ts`

**Interfaces**

- Consumes: `join_cohort`.
- Produces:

```ts
requireUser(): Promise<{ id: string; role: 'admin' | 'student'; fullName: string }>
requireAdmin(): Promise<{ id: string; fullName: string }>   // a student gets the 404 page
signUpAndJoin(code: string, form: { fullName: string; email: string; password: string }): Promise<ActionResult<{ cohortId: string }>>
signInAndJoin(code: string, form: { email: string; password: string }): Promise<ActionResult<{ cohortId: string }>>
signIn(form: { email: string; password: string }, next: string): Promise<ActionResult>
createResetLink(userId: string): Promise<ActionResult<{ url: string }>>
resetPassword(tokenHash: string, password: string): Promise<ActionResult>
```

- [ ] **Step 1: Write the failing tests**

```ts
test('a new student joins from the link and is signed in', ...)      // ends on /courses showing the cohort name
test('an existing email is told to sign in', ...)                    // error email_taken
test('a closed join link creates no account', ...)                   // error joining_closed; signing in afterwards fails
test('the public sign-up endpoint is closed', ...)                   // supabase.auth.signUp returns an error
test('a student opening /admin gets the 404 page', ...)
test('login only follows links inside the site', ...)                // next=//evil.example lands on /courses
test('a reset link survives being opened, and works once', async ({ page, request }) => {
  await request.get(resetUrl)                                        // what WhatsApp's preview does
  // the student opens it, sets a new password, and signs in with it
  // using the same link a second time shows link_used
})
```

- [ ] **Step 2: Run them and see them fail**

Run `npx playwright test accounts`.

- [ ] **Step 3: Add the Supabase clients and `proxy.ts`**

Follow Supabase's [server-side client guide](https://supabase.com/docs/guides/auth/server-side/creating-a-client): `proxy.ts` calls `getClaims()` to refresh the session and copies the cache headers it is given. `requireUser` also uses `getClaims()`, never `getSession()`.

- [ ] **Step 4: Write the actions**

- `signUpAndJoin` checks the join code with the admin client before creating anything. It then creates the user as confirmed, signs them in, and calls `join_cohort` as that user. Emails are trimmed and lowercased.
- `createResetLink` first reads the student through the admin's own access, so an admin can reset only their own students, and never another admin. It then generates a `recovery` link and returns `${SITE_URL}/reset?token_hash=...`.
- `resetPassword` checks the 8-character minimum before spending the link.

- [ ] **Step 5: Build the three pages**

The reset page does nothing with the link until the student presses "تغيير الباسورد". Password fields allow paste and have a show button.

- [ ] **Step 6: Run the tests, then commit**

```bash
git add . && git commit -m "Add accounts, cohort join and password reset"
```

### Task 4: Courses, lessons, cohorts and sessions

**Files**

- Create: `lib/time.ts`, `lib/actions/courses.ts`, `lib/actions/cohorts.ts`, `app/admin/layout.tsx`, `app/admin/page.tsx`, `app/admin/courses/[courseId]/page.tsx`, `app/admin/cohorts/[cohortId]/page.tsx`
- Test: `tests/unit/time.test.ts`, `tests/e2e/admin-setup.spec.ts`

**Interfaces**

- Produces:

```ts
cairoToUtc(local: string): string      // '2026-12-27T19:00' -> ISO string in UTC
formatCairo(utc: string): string       // Arabic day, date and time
saveCourse(input: { id?: string; title: string; description: string }): Promise<ActionResult<{ id: string }>>
saveLesson(input: { id?: string; courseId: string; title: string; position: number }): Promise<ActionResult<{ id: string }>>
saveCohort(input: { id?: string; courseId: string; name: string; meetUrl: string }): Promise<ActionResult<{ id: string }>>
setJoinOpen(cohortId: string, open: boolean): Promise<ActionResult>
replaceJoinCode(cohortId: string): Promise<ActionResult<{ code: string }>>
removeStudent(cohortId: string, userId: string): Promise<ActionResult>
restoreStudent(cohortId: string, userId: string): Promise<ActionResult>
saveSession(input: { id?: string; cohortId: string; lessonId: string; startsAtLocal: string; endsAtLocal: string; meetUrl?: string }): Promise<ActionResult<{ id: string }>>
```

- [ ] **Step 1: Write the failing time tests**

Egypt is 2 hours ahead of UTC in winter and 3 in summer.

```ts
expect(cairoToUtc('2026-12-27T19:00')).toBe('2026-12-27T17:00:00.000Z')
expect(cairoToUtc('2027-07-01T19:00')).toBe('2027-07-01T16:00:00.000Z')
expect(formatCairo('2026-12-27T17:00:00.000Z')).toContain('الأحد')
```

- [ ] **Step 2: Write the failing setup test**

The admin creates a course, two lessons, a cohort and a session, copies the join link, and a new student joins with it. After "Remove", that student's `/courses` page is empty.

- [ ] **Step 3: Implement `lib/time.ts` and the actions**

Every action starts with `requireAdmin()` and validates its input with zod. Meet links must start with `https://meet.google.com/` (error `bad_meet_url`). Join codes come from `crypto.randomBytes(9).toString('base64url')`.

- [ ] **Step 4: Build the pages**

The cohort page shows the dates, the Meet link, the join link with a copy button, and the students by name and email. Each student has "Reset link" and "Remove". Removing asks for confirmation.

- [ ] **Step 5: Run the tests, then commit**

Run `npx vitest run` and `npx playwright test admin-setup`.

```bash
git add . && git commit -m "Add course, cohort and session setup"
```

### Task 5: Materials, viewer and presenter

**Files**

- Create: `lib/files.ts`, `lib/actions/materials.ts`, `app/files/[kind]/[id]/route.ts`, `app/view/[materialId]/page.tsx`, `components/deck/html-deck.tsx`, `components/deck/pdf-deck.tsx`, `components/deck/present-button.tsx`
- Modify: `app/admin/courses/[courseId]/page.tsx`
- Test: `tests/unit/files.test.ts`, `tests/e2e/materials.spec.ts`, `tests/fixtures/deck.html`, `tests/fixtures/deck.pdf`

**Interfaces**

- Produces:

```ts
storagePath(folder: string, fileName: string): string   // `${folder}/${uuid}.${ext}`, ASCII only
saveMaterial(input: {
  id?: string; lessonId: string; title: string; position: number
  visibility: 'always' | 'after_session' | 'admin_only'
  source: { kind: 'link'; url: string } | { kind: 'file'; path: string; name: string; mimeType: string }
}): Promise<ActionResult<{ id: string }>>
deleteMaterial(id: string): Promise<ActionResult>
```

- `GET /files/material/<id>` and `GET /files/submission/<id>` redirect to the file. Pages always link here, never to a Storage address.

- [ ] **Step 1: Write the failing unit test**

```ts
expect(storagePath('a/b', 'محاضرة 2.pdf')).toMatch(/^a\/b\/[0-9a-f-]{36}\.pdf$/)
expect(storagePath('a', 'ملف')).toMatch(/^a\/[0-9a-f-]{36}\.bin$/)
```

- [ ] **Step 2: Write the failing browser tests**

`deck.html` has two slides, moves on ArrowRight, and prints "isolated" if reading `window.parent.document` throws an error.

```ts
test('an HTML deck runs, moves with the arrow keys, and is isolated', ...)  // shows "Slide 2" and "isolated"
test('a PDF deck moves with the arrow keys', ...)                           // page counter reads 2 / 3
test('present fills the screen', ...)                                       // document.fullscreenElement is set
test('an Arabic file name survives a download', ...)                        // suggestedFilename() is 'محاضرة 2.pdf'
test('a file link still works on a page opened two hours ago', ...)         // advance the page clock with page.clock
test('a student gets 404 for an admin_only file address', ...)
```

- [ ] **Step 3: Implement `lib/files.ts`, the actions and the file route**

The browser uploads straight to Storage. The route reads the row as the signed-in user, then redirects to a signed link that lasts 60 seconds and carries the original file name. A row the user cannot see gives 404. Making the link at the moment of the click is what keeps it working late in a long session.

- [ ] **Step 4: Build the two decks**

- `HtmlDeck` downloads the file's text and passes it to an iframe as `srcDoc`, with `sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"`. The popup values let Colab links in a deck open. Never add `allow-same-origin`.
- `PdfDeck` draws one page at a time with pdf.js, sized to the screen, and moves with the arrow keys, Page Up, Page Down and Space.
- `PresentButton` puts the deck's container in full screen and moves keyboard focus into the deck.

- [ ] **Step 5: Add materials to the course editor**

Upload, add a link, set the visibility, reorder, delete. Show a warning beside any file over 20 MB, because every student downloads it.

- [ ] **Step 6: Run the tests, then try one real deck**

Open one of the course's own HTML decks. If it is blank, check the browser console for `localStorage` errors, since browser storage is blocked inside the frame.

- [ ] **Step 7: Commit**

```bash
git add . && git commit -m "Add materials, viewer and presenter"
```

### Task 6: Exercises, tasks and answers

**Files**

- Create: `lib/actions/activities.ts`, `components/answer-form.tsx`, `components/markdown.tsx`, `components/submissions-list.tsx`, `app/admin/sessions/[sessionId]/page.tsx`, `app/s/[sessionId]/page.tsx`
- Modify: `app/admin/courses/[courseId]/page.tsx`
- Test: `tests/e2e/activities.spec.ts`

**Interfaces**

- Consumes: `submit_work`, `storagePath`, `cairoToUtc`.
- Produces:

```ts
saveActivity(input: {
  id?: string; lessonId: string; kind: 'exercise' | 'task'; title: string; instructions: string
  position: number; maxPoints: number; acceptsText: boolean; acceptsFiles: boolean
}): Promise<ActionResult<{ id: string }>>
openActivity(input: { sessionId: string; activityId: string; dueAtLocal?: string }): Promise<ActionResult<{ sessionActivityId: string }>>
closeActivity(sessionActivityId: string): Promise<ActionResult>
```

- [ ] **Step 1: Write the failing tests**

```ts
test('an exercise shows for students only after it is opened', ...)
test('a student submits text and a file, then edits both', ...)
test('the admin sees the answer text and can open the file', ...)
test('a half-written answer survives a page reload', ...)
test('an answer sent after the exercise closed shows why, and keeps the text', ...)  // activity_closed
test('a file over 10 MB is refused before it uploads', ...)                          // file_too_large
test('a script inside instructions does not run', ...)
test('a task cannot be opened without a deadline', ...)                              // due_required
```

- [ ] **Step 2: Implement the actions**

Opening an activity again clears `closed_at` and keeps the submissions.

- [ ] **Step 3: Build the answer form**

- Save the text to the browser under `draft:<sessionActivityId>` on every change. Clear it only after a successful submit.
- Upload the files, then call `submit_work`. Disable the button while sending. After an edit, delete the files that are no longer listed.
- After a success, show the time it arrived and "متأخر" if it is late.

- [ ] **Step 4: Build both sides of the page**

- Students see open work with the form, and closed work with their own answer read-only.
- The admin sees each activity with Open or Close. Under it is one row per student: submitted, late or missing. A row opens to show the text and files.

- [ ] **Step 5: Run the tests, then commit**

```bash
git add . && git commit -m "Add exercises, tasks and answers"
```

### Task 7: Attendance

**Files**

- Create: `lib/actions/attendance.ts`, `components/attendance/admin-panel.tsx`, `components/attendance/code-form.tsx`
- Modify: `app/admin/sessions/[sessionId]/page.tsx`, `app/s/[sessionId]/page.tsx`
- Test: `tests/e2e/attendance.spec.ts`

**Interfaces**

- Consumes: `mark_attendance`.
- Produces:

```ts
startAttendance(sessionId: string): Promise<ActionResult<{ code: string; closesAt: string }>>
endAttendance(sessionId: string): Promise<ActionResult>
setAttendance(sessionId: string, userId: string, status: 'present' | 'late' | 'absent' | 'excused'): Promise<ActionResult>
```

- [ ] **Step 1: Write the failing tests**

```ts
test('a student enters the code and is marked present', ...)
test('starting again ends the old code', ...)                      // the old code gives code_expired
test('the admin changes a student to excused', ...)
test('the code is in nothing the student page receives', ...)      // search every response body for it
test('a code typed with Arabic digits works', ...)                 // '٤٨٢٩١٣' equals '482913'
```

- [ ] **Step 2: Implement the actions and panels**

The code comes from `crypto.randomInt`, padded to 6 digits. The admin panel shows it large, with the time left, the present count and the students without a record. The student field uses `inputMode="numeric"`, converts Arabic digits, and disappears once they are marked.

- [ ] **Step 3: Run the tests, then commit**

```bash
git add . && git commit -m "Add attendance by code"
```

### Task 8: Session page, live refresh and WhatsApp messages

**Files**

- Create: `supabase/migrations/<time>_session_pulse.sql`, `lib/use-session-live.ts`, `lib/messages.ts`, `components/copy-message.tsx`, `app/courses/page.tsx`
- Modify: `app/s/[sessionId]/page.tsx`, `app/admin/sessions/[sessionId]/page.tsx`
- Test: `tests/unit/messages.test.ts`, `tests/e2e/live.spec.ts`

**Interfaces**

- Produces:

```ts
useSessionLive(sessionId: string, onChange: () => void): void
buildMessage(kind: 'today' | 'starting' | 'task' | 'reminder', data: {
  sessionTitle: string; when: string; url: string; taskTitle?: string; due?: string
}): string
```

- `session_pulse(p_session_id uuid) returns text`: a short fingerprint of what the caller may see in that session. It runs with the caller's own access.

- [ ] **Step 1: Write the failing tests**

```ts
test('an opened exercise appears on a second device within 15 seconds, without a refresh', ...)
test('typing in an answer is not lost when the page updates itself', ...)
```

The unit test compares each message with this exact text:

| Kind | Text |
| --- | --- |
| `today` | `السيشن النهاردة: {sessionTitle}` / `الميعاد: {when}` / `لينك الميتينج والماتيريال هنا:` / `{url}` |
| `starting` | `بدأنا السيشن، ادخلوا من هنا:` / `{url}` |
| `task` | `التاسك نزل: {taskTitle}` / `آخر ميعاد: {due}` / `التسليم من هنا:` / `{url}` |
| `reminder` | `فاكرين التاسك؟ {taskTitle}` / `آخر ميعاد: {due}` / `اللي لسه ماسلمش يسلم من هنا:` / `{url}` |

A slash marks a new line, and `{url}` is `${SITE_URL}/s/<sessionId>`.

- [ ] **Step 2: Implement the live refresh**

The hook asks `session_pulse` every 10 seconds, and when the tab becomes visible again. When the fingerprint changes, it calls `router.refresh()`, which keeps what the student is typing.

- [ ] **Step 3: Finish the pages**

- The student session page follows the design's order: join Meet and attendance code, materials, exercises, task. Build it at 360 px wide first.
- `/courses` lists the student's cohorts, the next session, and tasks still due.
- The admin's session page gets the four copy buttons. The reminder button shows how many students are missing.

- [ ] **Step 4: Run everything, then commit**

Run `npx supabase test db`, `npx vitest run`, `npx playwright test` and `npm run build`.

```bash
git add . && git commit -m "Add live session page and WhatsApp messages"
```

### Task 9: Deploy, load the pilot and rehearse

Finish this by Saturday night, 26 December.

- [ ] **Step 1: Create the live Supabase project**

Name it `course-platform`, in region `eu-central-1` (Frankfurt). The Free plan allows 2 active projects.

- [ ] **Step 2: Send the tables and settings**

```bash
npx supabase link
npx supabase db push --remote --dry-run
npx supabase db push --remote
```

Do not add `--include-seed`: the seed holds test users with a known password. Then set the same Auth values as Task 1, Step 2 in the dashboard: new sign-ups off, minimum password length 8.

- [ ] **Step 3: Create the admin account**

Add the user in the dashboard under Authentication, marked as confirmed. Then run this in the SQL editor:

```sql
update public.profiles set role = 'admin', full_name = 'Mosap Abdel-Ghany'
where email = '<admin email>';
```

- [ ] **Step 4: Deploy to Vercel**

Set the function region to `fra1`, next to the database. Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` and `SITE_URL`. The secret key must not start with `NEXT_PUBLIC_`.

- [ ] **Step 5: Load the course**

- Create Python for AI (intermediate), its 6 lessons, and the current cohort.
- Add session 1 with its slides, so students find them, and session 2 on Sunday 27 December.
- Upload session 2's deck, exercises and task. Upload the solutions as a separate file set to "after the session".

- [ ] **Step 6: Rehearse in a real Meet call**

Use the admin laptop, plus a phone signed in as a test student. Every line must pass.

- [ ] The student joins from the WhatsApp link and reaches the session page in under 2 minutes.
- [ ] Session 2's deck presents full screen, and the text is readable on the phone in Meet.
- [ ] The attendance code marks the student present.
- [ ] An opened exercise appears on the phone by itself.
- [ ] The student switches to Meet and back while writing, and the answer is still there.
- [ ] A photo and a `.ipynb` file both upload from the phone, and open on the laptop.
- [ ] The solutions file is not visible to the student.
- [ ] A reset link sent on WhatsApp works.

- [ ] **Step 7: Decide, then send the join link**

If the rehearsal passes, remove the test student from the cohort and post the join link in the WhatsApp group on Saturday evening. Students then arrive on Sunday with accounts ready. If it fails, use the fallbacks at the top of this plan.

After Sunday's session, write down what students asked for or got stuck on before starting Release 2.

## Release 2: before session 3

### Task 10: Review and grading

**Files**

- Create: `lib/actions/grades.ts`, `app/admin/review/[sessionActivityId]/page.tsx`
- Modify: `app/s/[sessionId]/page.tsx`
- Test: `tests/e2e/grading.spec.ts`

**Interfaces**

- Produces: `saveGrade(submissionId: string, input: { points: number; feedback: string }): Promise<ActionResult<{ nextSubmissionId: string | null }>>`

- [ ] **Step 1: Write the failing tests**

```ts
test('saving a grade moves to the next ungraded answer', ...)
test('the student sees the points and feedback at once', ...)
test('points above the maximum are refused', ...)                   // points_out_of_range
test('a second student cannot see the first student\'s points', ...)
test('a graded answer can no longer be edited', ...)                // already_graded
```

- [ ] **Step 2: Implement the action and the review page**

One answer per screen: name, late mark, text, files, points, feedback. Ctrl+Enter saves and moves on. Ungraded answers come first, oldest first.

- [ ] **Step 3: Run the tests, then commit** as `Add review and grading`.

### Task 11: Instant updates

- [ ] **Step 1: Tighten the failing test.** In `tests/e2e/live.spec.ts`, an opened exercise must appear within 3 seconds instead of 15.
- [ ] **Step 2: Add a migration** that adds `session_activities`, `submissions` and `attendance` to the `supabase_realtime` publication.
- [ ] **Step 3: Change `lib/use-session-live.ts` only.** Subscribe to changes in those tables for this session, and keep `session_pulse` as a fallback every 60 seconds. Its name and parameters stay the same, so no page changes.
- [ ] **Step 4: Confirm access still holds.** Add a test that `s3`, in another cohort, receives nothing when `c1` opens an exercise.
- [ ] **Step 5: Run the tests, then commit** as `Use Realtime for live updates`.

### Task 12: Admin overview

**Files**

- Modify: `app/admin/page.tsx`, `app/admin/cohorts/[cohortId]/page.tsx`
- Test: `tests/e2e/overview.spec.ts`

- [ ] **Step 1: Write the failing tests.** The home page shows today's session, and the number of answers waiting for a grade. The cohort grid shows a student as absent when a finished session has no record for them.
- [ ] **Step 2: Build both views.** The grid has one row per student and one column per session, with attendance and submitted work in each cell. Session 1 can be filled in by hand here.
- [ ] **Step 3: Run the tests, then commit** as `Add admin overview and cohort grid`.

### Task 13: Safeguards

**Files**

- Create: `.github/workflows/test.yml`, `docs/operations.md`
- Modify: `lib/actions/activities.ts`, `lib/actions/courses.ts`, `.gitignore`

- [ ] **Step 1: Archive instead of delete.** Add `archiveActivity(id)` and `deleteActivity(id)`. Test that deleting an activity that was opened returns `has_submissions`, and that an archived one disappears from the editor but keeps its answers on past sessions.
- [ ] **Step 2: Run all tests on every push.** The workflow starts the local Supabase, then runs `npx supabase test db`, Vitest, Playwright and `npm run build`.
- [ ] **Step 3: Write down the weekly backup** in `docs/operations.md`, and add `backups/` to `.gitignore`, because the file holds students' data:

```bash
npx supabase db dump --remote --data-only -f backups/<date>.sql
```

This saves the database, not the uploaded files. Download important submissions from the dashboard until the project moves to a paid plan.

- [ ] **Step 4: Run the tests, then commit** as `Add archiving, automated tests and backup guide`.

## How the plan covers the design

| Design section | Tasks |
| --- | --- |
| Joining, accounts, forgotten passwords | 2, 3, 4 |
| Materials and HTML decks | 2, 5 |
| Exercises and tasks | 2, 6 |
| Attendance | 2, 7 |
| WhatsApp messages, live updates | 8, 11 |
| Points and feedback | 2, 10 |
| Admin home and cohort grid | 4, 12 |
| Archiving, automated tests, backups | 13 |
| Pilot | 9 |
