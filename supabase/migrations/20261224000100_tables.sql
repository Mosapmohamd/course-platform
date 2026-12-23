-- Tables for courses (reusable content) and cohorts (what happens on a date).
-- Access rules and grants come in the next migration. Until then RLS denies everything.

create schema if not exists private;
revoke all on schema private from public;

-- People ---------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (char_length(full_name) between 1 and 200),
  email text not null,
  role text not null default 'student' check (role in ('admin', 'student')),
  created_at timestamptz not null default now()
);

-- Reusable content -----------------------------------------------------------

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete restrict,
  title text not null check (title <> ''),
  description text not null default '',
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  position int not null default 0,
  title text not null check (title <> ''),
  created_at timestamptz not null default now()
);

create table public.materials (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  position int not null default 0,
  title text not null check (title <> ''),
  kind text not null check (kind in ('file', 'link')),
  storage_path text unique,
  -- Storage paths are ASCII only, so the original name is kept here for downloads.
  file_name text,
  mime_type text,
  url text check (url ~* '^https?://'),
  visibility text not null default 'always'
    check (visibility in ('always', 'after_session', 'admin_only')),
  created_at timestamptz not null default now(),
  constraint materials_source check (
    (kind = 'file' and storage_path is not null and file_name is not null and url is null)
    or (kind = 'link' and url is not null and storage_path is null)
  )
);

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  kind text not null check (kind in ('exercise', 'task')),
  position int not null default 0,
  title text not null check (title <> ''),
  instructions text not null default '',
  max_points int not null default 10 check (max_points > 0),
  accepts_text boolean not null default true,
  accepts_files boolean not null default true,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  constraint activities_accept_something check (accepts_text or accepts_files)
);

-- Cohorts and sessions -------------------------------------------------------

create table public.cohorts (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete restrict,
  name text not null check (name <> ''),
  meet_url text not null check (meet_url like 'https://meet.google.com/%'),
  join_code text not null unique,
  join_open boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.cohorts (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'removed')),
  joined_at timestamptz not null default now(),
  unique (cohort_id, user_id)
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  cohort_id uuid not null references public.cohorts (id) on delete cascade,
  lesson_id uuid not null references public.lessons (id) on delete restrict,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  -- Overrides the cohort's link when set.
  meet_url text check (meet_url like 'https://meet.google.com/%'),
  created_at timestamptz not null default now(),
  constraint sessions_end_after_start check (ends_at > starts_at),
  unique (cohort_id, lesson_id)
);

-- A row exists only once the admin opens the activity for that session.
create table public.session_activities (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  activity_id uuid not null references public.activities (id) on delete restrict,
  opened_at timestamptz not null default now(),
  due_at timestamptz,
  closed_at timestamptz,
  unique (session_id, activity_id)
);

-- Student work ---------------------------------------------------------------

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  session_activity_id uuid not null references public.session_activities (id) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null default '',
  submitted_at timestamptz not null default now(),
  is_late boolean not null default false,
  unique (session_activity_id, user_id)
);

create table public.submission_files (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete cascade,
  storage_path text not null unique,
  name text not null check (name <> ''),
  size_bytes bigint not null check (size_bytes between 0 and 10485760)
);

-- Separate from submissions, so students can write one and only read the other.
create table public.grades (
  submission_id uuid primary key references public.submissions (id) on delete cascade,
  points numeric(5, 1) not null check (points >= 0),
  feedback text not null default '',
  graded_at timestamptz not null default now()
);

-- Attendance -----------------------------------------------------------------

-- Separate from sessions, so the code never reaches a student's browser.
create table public.attendance_windows (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  code text not null check (code ~ '^[0-9]{6}$'),
  opens_at timestamptz not null default now(),
  closes_at timestamptz not null
);

create table public.attendance (
  session_id uuid not null references public.sessions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  status text not null check (status in ('present', 'late', 'absent', 'excused')),
  source text not null check (source in ('code', 'manual')),
  marked_at timestamptz not null default now(),
  primary key (session_id, user_id)
);

-- Indexes for foreign keys that no unique constraint already covers ------------

create index on public.courses (owner_id);
create index on public.lessons (course_id);
create index on public.materials (lesson_id);
create index on public.activities (lesson_id);
create index on public.cohorts (course_id);
create index on public.enrollments (user_id);
create index on public.sessions (lesson_id);
create index on public.session_activities (activity_id);
create index on public.submissions (user_id);
create index on public.submission_files (submission_id);
create index on public.attendance_windows (session_id);
create index on public.attendance (user_id);

-- Row-level security -----------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.courses enable row level security;
alter table public.lessons enable row level security;
alter table public.materials enable row level security;
alter table public.activities enable row level security;
alter table public.cohorts enable row level security;
alter table public.enrollments enable row level security;
alter table public.sessions enable row level security;
alter table public.session_activities enable row level security;
alter table public.submissions enable row level security;
alter table public.submission_files enable row level security;
alter table public.grades enable row level security;
alter table public.attendance_windows enable row level security;
alter table public.attendance enable row level security;

-- New accounts -----------------------------------------------------------------

-- The role is never read from the metadata: whoever signs up can write that.
create function private.create_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''), new.email),
    new.email
  );
  return new;
end;
$$;

revoke execute on function private.create_profile() from public;

create trigger create_profile_for_new_user
  after insert on auth.users
  for each row execute function private.create_profile();
