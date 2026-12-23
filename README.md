# Course Platform

One page per live online session: the Google Meet link, slides, in-session exercises, after-session tasks and attendance. Video stays on Google Meet, and WhatsApp only carries the link.

Status: in development. The first release is planned for a live cohort on 27 December 2026.

## Stack

Next.js 16, React 19, TypeScript, Tailwind CSS 4, and Supabase for accounts, data, files and access rules.

## Run it locally

You need Node 22.13 or later and Docker running.

```bash
npm install
npx supabase start   # local database, accounts and storage
npm run dev
```

## Tests

```bash
npx supabase test db   # tables, access rules and database functions
```

## Documents

- [Design](docs/design.md)
- [Build plan](docs/superpowers/plans/2026-12-23-course-platform-v1.md)
