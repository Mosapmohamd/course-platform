# Course platform: V1 design

23 December 2026 · Mosap Abdel-Ghany

V1 puts the meeting link, materials, exercises, submissions and attendance for every session on one page. Google Meet still runs the call, and WhatsApp only carries the link to that page.

## Purpose

Running a session today means posting to WhatsApp, the Meet chat and Google Forms, then collecting the answers from all three by hand. Submissions arrive in the group, in private messages or in a form, and attendance is typed into the Meet chat.

The platform serves one instructor (the admin) and the students in his cohorts.

V1 has worked if the pilot course, Python for AI (intermediate), runs sessions 2 to 6 on it and:

- every submission arrives through the platform, with no Google Form and none sent on WhatsApp
- attendance takes under 2 minutes of session time
- one screen shows who has not submitted
- the admin wants to use it for the next cohort

If students still submit on WhatsApp after three sessions, fix that before adding any feature.

## Scope

**In V1**

- Courses made of reusable lessons, and cohorts that take a course on their own dates
- Student accounts with email and password, created through a cohort link
- Materials: upload, view, download, and present PDF or HTML slides full screen
- In-session exercises the admin opens and closes
- After-session tasks with a deadline
- Answers as text, files, links, or a mix
- Points and written feedback
- Attendance by spoken code, with manual correction
- Ready-to-paste WhatsApp messages

**Later, if the pilot goes well**

- Certificates, polls and quizzes, CSV export, password reset by email
- AI-suggested grading and a course assistant that answers from the materials
- Running Python in the browser

**Not planned**

- Video calls: Google Meet keeps that job
- A slide editor: decks are made elsewhere and uploaded
- Automatic messages into WhatsApp groups
- Slide sync to student screens: Meet screen sharing already shows them

## One session, end to end

Every step happens on the session page, and each one replaces a message or form used today.

| When | Admin does | Student does | Replaces |
| --- | --- | --- | --- |
| Before | Copies the “session today” message and pastes it in the WhatsApp group | Opens the session page from the link | Posting the Meet link by hand |
| Start | Copies the “we are starting” message | Presses Join Google Meet | Writing a reminder each time |
| First minutes | Presses Take attendance and reads out a 6-digit code | Types the code on the session page | Names in the Meet chat |
| Teaching | Presses Present on the slides and shares that tab in Meet | Watches in Meet, or opens the same file | Sending files to the group |
| Practice | Opens an exercise and watches answers arrive | Sees the exercise appear, answers, submits | Exercises in the Meet chat or WhatsApp |
| After | Opens the task with a deadline and copies its message | Submits text, files or links | Group posts, private messages, Google Forms |
| Review | Goes through submissions one by one, adds points and feedback | Reads points and feedback on the same page | Replying to each student separately |

## Screens

The session page is the center of the product, so students reach everything from one link.

*Diagram: Student and admin work from the same session (Session page for both roles, with sample data; the real interface is in Arabic)*

Student: session page · Python for AI, December cohort, Session 2 · Join Google Meet · Enter attendance code · Materials · Slides.pdf · View · Notebook.ipynb · Download · Exercise 1 · Open now · Write your answer · Add files · Submit · Task · Due Friday 11:59 PM · Submitted on time · 9 of 10 points · Feedback: clear solution, name variables better\
Admin: live session · The same session, with controls · Present slides · Copy WhatsApp text · Attendance · Code 482 913 · 24 of 30 present · End now · 6 without a record · Mark by hand · Exercise 1 · 18 of 30 submitted · Student A · Submitted · Student B · Not submitted · Close exercise · Open exercise 2 · Task · Due Friday 11:59 PM · 21 submitted, 9 missing · Review · Copy the reminder message

| Screen | Who | What it does |
| --- | --- | --- |
| Sign in and join | Student | New students set a name, email and password from the join link; returning students sign in |
| My courses | Student | Their cohorts, the next session, tasks still due |
| Session page | Student | Meet link, attendance code, materials, exercises, task, feedback |
| Admin home | Admin | Courses, cohorts, today’s session, submissions waiting for review |
| Course editor | Admin | Lessons with their materials, exercises and tasks |
| Cohort | Admin | Dates, Meet link, join link, students, password reset links, attendance and submission grid |
| Live session | Admin | Present, attendance, open and close exercises, copy messages |
| Presenter | Admin | One PDF or HTML deck, full screen, arrow keys |
| Review | Admin | One submission at a time, with points, feedback and Next |

Student pages are designed for phones first, because students arrive from WhatsApp. Admin pages are designed for a laptop.

## Rules

The server applies every rule below, using its own clock. Times are stored in UTC and shown in Cairo time.

**Joining**

- Each cohort has one join link, and it is the only way to create an account.
- A new student opens the link and sets a full name, an email and a password of at least 8 characters. They are signed in at once, with no confirmation email.
- A student who already has an account signs in from the same link and is added to the cohort.
- The admin can close joining, replace the link, or remove a student. A removed student loses access, and their work is kept.
- A student who forgets the password asks the admin, who sends them a one-time reset link.

**Materials**

- Each item is visible always, only after the session ends, or only to the admin.
- PDF and HTML slides open in the platform and can be presented full screen with the arrow keys.
- An HTML deck must be one self-contained file, with its images inside it or linked by full web address.
- PowerPoint files are exported to PDF before upload, which drops animations. Notebooks and other files download.
- Exercise solutions are uploaded as their own item, visible after the session. A file that mixes exercises and solutions would show the answers early.
- Recordings and large files are added as links to Drive or Colab.

**Exercises and tasks**

- Students cannot see an exercise until the admin opens it for that cohort. It then appears without a page refresh.
- An exercise accepts answers and edits until the admin closes it. A graded answer can no longer be edited.
- A task has a deadline. A student can edit a submission until then.
- A first submission after the deadline is accepted and marked late, until the admin closes the task. It cannot be edited afterwards.
- An answer can hold text, links and up to 3 files of 10 MB each. The admin chooses whether text, files or both are allowed.
- Points and feedback are visible to the student as soon as they are saved. Students never see each other’s work or points.

**Attendance**

- Taking attendance creates a 6-digit code that works for 10 minutes. The admin can end it early or start another.
- A student who enters the code more than 15 minutes after the scheduled start is marked late.
- Whoever has no record counts as absent. The admin can set anyone to present, late, absent or excused.
- The code shows that a student received it, not that they stayed. A student could pass it to a friend, so the admin’s correction is final.

**Editing and deleting**

- Editing a lesson changes it for every cohort that uses it.
- An exercise or task that has submissions can be archived but not deleted.

## Architecture

One Next.js app serves both roles, and Supabase provides accounts, data, files and live updates.

*Diagram: Supabase holds all data; Meet and WhatsApp stay outside (V1 architecture: one web app, one backend, three kinds of outside link)*

Browser, phone or laptop · Student pages · Admin pages and presenter\
Next.js on Vercel · Builds the pages, saves admin changes, · keeps no data of its own\
Outside services · Google Meet: opened by a link · WhatsApp: message pasted by hand · Drive and Colab: linked files\
Supabase · Auth · Email and password · Postgres · 14 tables with RLS, · 3 student functions · Storage · 2 private buckets, · signed links · Realtime · Opened exercises, · new submissions\
pages, sign-up, admin saves\
as the signed-in user\
file uploads,\
live updates,\
attend, submit\
links only

- **Web app:** Next.js App Router, TypeScript, Tailwind and shadcn/ui, right to left by default. pdf.js shows PDFs, and HTML decks run in a sandboxed frame.
- **Admin changes** go through Server Actions, using the signed-in user’s own access. Two actions need the service key instead: creating a student account and creating a password reset link.
- **Live updates:** the session page listens for opened exercises, and the admin page listens for submissions. Both also check when the tab regains focus, in case a connection dropped. For session 2 they check every 10 seconds instead, and Realtime replaces that before session 3.
- **Text formatting:** instructions and feedback are written in Markdown and cleaned before display. Text direction follows the content, so Arabic text and English code both read correctly.
- **Database changes** are migration files in the repository, applied with the Supabase CLI.

## Data model

Lesson content belongs to the course, and everything that happens on a date belongs to the cohort. Teaching the course again means adding a cohort, with no copying.

| Table | Key fields | Constraint |
| --- | --- | --- |
| `profiles` | `id` (auth user), `full_name`, `email`, `role` | `role` is `admin` or `student` |
| `courses` | `owner_id`, `title`, `description`, `archived_at` | Owner must be an admin |
| `lessons` | `course_id`, `position`, `title` |  |
| `materials` | `lesson_id`, `position`, `title`, `kind`, `storage_path`, `url`, `visibility` | `kind` is `file` or `link`; `visibility` is `always`, `after_session` or `admin_only` |
| `activities` | `lesson_id`, `kind`, `position`, `title`, `instructions`, `max_points`, `accepts_text`, `accepts_files`, `archived_at` | `kind` is `exercise` or `task` |
| `cohorts` | `course_id`, `name`, `meet_url`, `join_code`, `join_open` | `join_code` is unique and random |
| `enrollments` | `cohort_id`, `user_id`, `status`, `joined_at` | One row per student per cohort; `status` is `active` or `removed` |
| `sessions` | `cohort_id`, `lesson_id`, `starts_at`, `ends_at`, `meet_url` | One session per lesson per cohort; `meet_url` overrides the cohort’s |
| `session_activities` | `session_id`, `activity_id`, `opened_at`, `due_at`, `closed_at` | One row per activity per session; `due_at` only for tasks |
| `submissions` | `session_activity_id`, `user_id`, `body`, `submitted_at`, `is_late` | One per student per activity |
| `submission_files` | `submission_id`, `storage_path`, `name`, `size_bytes` | Up to 3 per submission |
| `grades` | `submission_id`, `points`, `feedback`, `graded_at` | One per submission; `points` from 0 to `max_points` |
| `attendance_windows` | `session_id`, `code`, `opens_at`, `closes_at` | One open window per session |
| `attendance` | `session_id`, `user_id`, `status`, `source`, `marked_at` | One per student per session; `source` is `code` or `manual` |

Two tables exist to keep fields away from students. `grades` is separate from `submissions` so students can write one and only read the other. `attendance_windows` is separate from `sessions` so the code never reaches a student’s browser.

## Access and security

Access is enforced in the database with row-level security (RLS) on every table, so a bug in a page cannot expose another student’s work.

| Data | Student | Admin (course owner) |
| --- | --- | --- |
| Course, lessons, sessions | Read, if enrolled and active | Full |
| Materials | Read, when the visibility rule allows | Full |
| Exercises and tasks | Read, once opened for their cohort | Full |
| Submissions and files | Read their own; add or edit only while the activity accepts it | Read |
| Grades | Read their own | Full |
| Attendance | Read their own | Full |
| Attendance codes | None | Full |
| Profiles | Read their own, edit `full_name` only | Read students in their cohorts |

Three student actions run as database functions, because each checks something the student may not read or change:

- `join_cohort(code)` checks the code and that joining is open, then enrols the caller.
- `mark_attendance(session_id, code)` checks enrolment, the code and the window, then records present or late.
- `submit_work(session_activity_id, body, files)` checks enrolment, open state and limits, then sets `submitted_at` and `is_late`.

**Files** sit in two private Storage buckets, `materials` and `submissions`. Each click creates a new signed link that lasts 60 seconds, so files still open late in a long session. A student can upload only under their own user ID, and only while the activity is open. The browser uploads straight to Storage, so files never pass through a Vercel function.

**HTML decks:** Supabase Storage [returns HTML as plain text](https://supabase.com/docs/guides/storage/quickstart). The page therefore loads the file’s text and runs it in an iframe with `sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"`. The deck’s code works and its links open, but it cannot reach the signed-in account. Browser storage is blocked there, so a deck that relies on it must be tested before class.

**Accounts:** public sign-up is turned off in Supabase. A server action checks the cohort’s join code, then creates the account and enrols the student. The first admin is set by hand in the database, and no screen can change a role. The service key is used only on the server.

**Forgotten passwords:** the admin creates a reset link on the cohort page and sends it to the student in a private message. Supabase can [create the link without sending an email](https://supabase.com/docs/reference/javascript/auth-admin-generatelink). It works once and expires after [1 hour](https://supabase.com/docs/guides/auth/users). The reset page uses the link only when the student presses a button, so WhatsApp’s link preview cannot spend it.

**Unconfirmed emails:** a student can mistype an address or enter one that is not theirs. In V1 the address is only a sign-in name, and the admin sees every name and email in the cohort and can remove anyone.

**Personal data** is limited to name, email, attendance and work. No phone numbers are collected, since WhatsApp messages go to the group.

## Limits and cost

The pilot is free for students, so it can start at $0 a month. File storage is the first limit it will meet.

| Limit | Free plan | What it means here |
| --- | --- | --- |
| File storage | [1 GB](https://supabase.com/pricing.md) | 30 students × 6 sessions × 2 submissions × 2 MB is 720 MB |
| Supabase data transfer | [5 GB, plus 5 GB cached](https://supabase.com/pricing.md) | A 20 MB deck opened once by 30 students in 6 sessions is 3.6 GB, so compress PDFs |
| Largest file | [50 MB](https://supabase.com/pricing.md) | V1 caps student files at 10 MB; recordings stay on Drive |
| Idle project | [Paused after 1 week](https://supabase.com/pricing.md) | Resume it from the dashboard before a new cohort starts |
| Backups | [None automatic](https://supabase.com/pricing.md) | Export the database by hand every week while a cohort runs |
| Live connections | [200 at once](https://supabase.com/pricing.md) | Enough for one or two cohorts live together |
| Sign-in emails | [Project team addresses only](https://supabase.com/docs/guides/auth/auth-smtp) | V1 sends no email: accounts need no confirmation, and the admin passes on reset links |

Vercel’s free Hobby plan is for [personal or non-commercial use](https://vercel.com/legal/terms) only. A free pilot should fit that. If students or a training center pay for a later course, plan on Vercel Pro at [$20 a month per developer](https://vercel.com/docs/plans/hobby).

Supabase Pro starts at [$25 a month](https://supabase.com/pricing.md). It brings 100 GB of storage, daily backups and no pausing, so move to it once losing a cohort’s work would be a real problem.

## Approaches considered

Next.js with Supabase was chosen because it reaches a usable pilot with the least code to write and run.

| Approach | Gains | Costs | Decision |
| --- | --- | --- | --- |
| Google Classroom | Ready today; covers materials, submissions and grades | No attendance by code, no live session page | Not chosen |
| Next.js + Supabase on Vercel | Accounts, database, files and live updates come built in | Tied to Supabase; free storage is small | **Chosen** |
| FastAPI + React + PostgreSQL | Full control; Python is ready for AI features | Accounts, file handling and a server to build and maintain first | Not chosen |

AI features can come later as a separate FastAPI service that reads from the same database.

## Build order

Each step ends in something that works and has a check that must pass before the next one starts.

Session 2 is on Sunday 27 December 2026, and the platform must pass a rehearsal the night before. Grading, Realtime, the admin overview and archiving are not needed during that session, so they follow before session 3.

1. **Accounts and structure.** Email and password accounts, reset links, courses, lessons, cohorts, sessions, join link.
   - Check: a student joins from the link and sees only their cohort. A removed student sees nothing. No account can be created without an open join link, and a reset link works only once.
2. **Materials and presenting.** Upload, links, visibility, PDF and HTML viewers, full-screen mode.
   - Check: a PDF and one of the pilot course’s own HTML decks both present clearly in a real Meet call. An `admin_only` file cannot be opened by a student, even with its address.
3. **Exercises, tasks and grading.** Open and close, submit, late marking, review screen, points and feedback.
   - Check: an opened exercise appears on a second device without a refresh. Student A cannot read student B’s text, files or points.
4. **Attendance and WhatsApp messages.** Codes, manual correction, copy buttons.
   - Check: a wrong or expired code is refused, and the code appears in no response sent to a student.
5. **Pilot.** Python for AI (intermediate), sessions 2 to 6, on phones as well as laptops.
   - Check: the four measures under Purpose.

The access checks in steps 1 to 4 are automated tests that run against a local Supabase database on every change.

## Decisions to confirm

Three points are settled: students sign in with email and password, the pilot is free, and it runs with Python for AI (intermediate). The design uses the defaults below for the rest, and changing one now is cheap.

| Question | Default here | Alternative |
| --- | --- | --- |
| When is the pilot’s first session? | Session 2 of the course, Sunday 27 December 2026 | Session 3, if the Saturday rehearsal fails |
| How is a forgotten password reset? | The admin sends a one-time link | Reset by email, which needs an email service and a domain |
| What language is the interface? | Arabic, right to left, with text kept in one file so English can be added | English first |
| Are late tasks accepted? | Yes, marked late until the admin closes the task | Close automatically at the deadline |
| When do students see points? | As soon as they are saved | Release them to the whole cohort at once |

## Sources

Plan limits and prices were read on 23 December 2026 and can change.

- [Supabase pricing](https://supabase.com/pricing.md)
- [Supabase: send emails with custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)
- [Supabase: generate auth links](https://supabase.com/docs/reference/javascript/auth-admin-generatelink)
- [Supabase: users and link expiry](https://supabase.com/docs/guides/auth/users)
- [Supabase: storage buckets](https://supabase.com/docs/guides/storage/buckets/fundamentals)
- [Supabase: storage quickstart](https://supabase.com/docs/guides/storage/quickstart)
- [Vercel Hobby plan](https://vercel.com/docs/plans/hobby)
- [Vercel terms of service](https://vercel.com/legal/terms)
