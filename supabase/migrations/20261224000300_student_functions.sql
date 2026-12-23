-- Student-callable database functions for actions that require server checks.

-- 1. join_cohort --------------------------------------------------------------

create function public.join_cohort(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_cohort record;
  v_status text;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select id, join_open
  into v_cohort
  from public.cohorts
  where join_code = p_code;

  if not found then
    raise exception 'bad_code';
  end if;

  select status
  into v_status
  from public.enrollments
  where cohort_id = v_cohort.id
    and user_id = v_uid;

  if v_status = 'removed' then
    raise exception 'removed';
  end if;

  if v_status = 'active' then
    return v_cohort.id;
  end if;

  if not v_cohort.join_open then
    raise exception 'joining_closed';
  end if;

  -- Concurrency-safe insert: two simultaneous calls leave one row and no error.
  insert into public.enrollments (cohort_id, user_id, status)
  values (v_cohort.id, v_uid, 'active')
  on conflict (cohort_id, user_id) do nothing;

  select status
  into v_status
  from public.enrollments
  where cohort_id = v_cohort.id
    and user_id = v_uid;

  if v_status = 'removed' then
    raise exception 'removed';
  end if;

  return v_cohort.id;
end;
$$;

-- 2. submit_work --------------------------------------------------------------

create function public.submit_work(
  p_session_activity_id uuid,
  p_body text,
  p_files jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_now timestamptz := now();
  v_sa record;
  v_existing_id uuid;
  v_submission_id uuid;
  v_is_late boolean;
  v_body text := coalesce(p_body, '');
  v_files jsonb := coalesce(p_files, '[]'::jsonb);
  v_has_text boolean;
  v_has_files boolean;
  v_file_count int;
  v_elem jsonb;
  v_path text;
  v_name text;
  v_parts text[];
  v_real_size bigint;
  v_paths text[] := '{}';
  v_names text[] := '{}';
  v_sizes bigint[] := '{}';
  v_idx int;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  -- Load session activity, session cohort, and activity rules.
  select
    sa.id,
    sa.due_at,
    sa.closed_at,
    s.cohort_id,
    a.accepts_text,
    a.accepts_files
  into v_sa
  from public.session_activities sa
  join public.sessions s on s.id = sa.session_id
  join public.activities a on a.id = sa.activity_id
  where sa.id = p_session_activity_id;

  -- 1. Enrolled
  if not found or not exists (
    select 1
    from public.enrollments e
    where e.cohort_id = v_sa.cohort_id
      and e.user_id = v_uid
      and e.status = 'active'
  ) then
    raise exception 'not_enrolled';
  end if;

  -- 2. Still open
  if v_sa.closed_at is not null then
    raise exception 'activity_closed';
  end if;

  -- Lock any existing submission row for this student and activity.
  select id
  into v_existing_id
  from public.submissions
  where session_activity_id = p_session_activity_id
    and user_id = v_uid
  for update;

  -- 3. Not graded
  if v_existing_id is not null and exists (
    select 1
    from public.grades g
    where g.submission_id = v_existing_id
  ) then
    raise exception 'already_graded';
  end if;

  -- 4. Deadline
  v_is_late := (v_sa.due_at is not null and v_now > v_sa.due_at);
  if v_existing_id is not null and v_is_late then
    raise exception 'deadline_passed';
  end if;

  -- 5. Content
  if jsonb_typeof(v_files) <> 'array' then
    raise exception 'bad_file';
  end if;

  v_has_text := (btrim(v_body) <> '');
  v_file_count := jsonb_array_length(v_files);
  v_has_files := (v_file_count > 0);

  if v_has_text and not v_sa.accepts_text then
    raise exception 'text_not_allowed';
  end if;

  if v_has_files and not v_sa.accepts_files then
    raise exception 'files_not_allowed';
  end if;

  if not v_has_text and not v_has_files then
    raise exception 'empty_answer';
  end if;

  -- 6. Files
  if v_file_count > 3 then
    raise exception 'too_many_files';
  end if;

  for v_elem in select value from jsonb_array_elements(v_files)
  loop
    if jsonb_typeof(v_elem) <> 'object' then
      raise exception 'bad_file';
    end if;

    v_path := v_elem ->> 'path';
    v_name := btrim(coalesce(v_elem ->> 'name', ''));

    if v_path is null or v_path = '' or v_name = '' then
      raise exception 'bad_file';
    end if;

    v_parts := string_to_array(v_path, '/');
    if array_length(v_parts, 1) <> 3
      or v_parts[1] <> p_session_activity_id::text
      or v_parts[2] <> v_uid::text
      or v_parts[3] = ''
      or v_parts[3] in ('.', '..')
    then
      raise exception 'bad_file';
    end if;

    if v_path = any(v_paths) then
      raise exception 'bad_file';
    end if;

    -- Read real object size from storage.objects; never trust the client size.
    select
      case
        when (o.metadata ->> 'size') ~ '^[0-9]+$' then (o.metadata ->> 'size')::bigint
        else null
      end
    into v_real_size
    from storage.objects o
    where o.bucket_id = 'submissions'
      and o.name = v_path;

    if not found or v_real_size is null or v_real_size < 0 or v_real_size > 10485760 then
      raise exception 'bad_file';
    end if;

    v_paths := array_append(v_paths, v_path);
    v_names := array_append(v_names, v_name);
    v_sizes := array_append(v_sizes, v_real_size);
  end loop;

  -- Concurrency-safe upsert: two simultaneous calls leave one row and no error.
  insert into public.submissions (session_activity_id, user_id, body, submitted_at, is_late)
  values (p_session_activity_id, v_uid, v_body, v_now, v_is_late)
  on conflict (session_activity_id, user_id) do update
    set body = excluded.body,
        submitted_at = excluded.submitted_at,
        is_late = excluded.is_late
  returning id into v_submission_id;

  -- Replace the file list on every submit/edit.
  delete from public.submission_files
  where submission_id = v_submission_id;

  if v_file_count > 0 then
    for v_idx in 1..v_file_count loop
      insert into public.submission_files (submission_id, storage_path, name, size_bytes)
      values (v_submission_id, v_paths[v_idx], v_names[v_idx], v_sizes[v_idx]);
    end loop;
  end if;

  return v_submission_id;
end;
$$;

-- 3. mark_attendance ----------------------------------------------------------

create function public.mark_attendance(p_session_id uuid, p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_now timestamptz := now();
  v_session record;
  v_status text;
  v_existing_status text;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select id, cohort_id, starts_at
  into v_session
  from public.sessions
  where id = p_session_id;

  if not found or not exists (
    select 1
    from public.enrollments e
    where e.cohort_id = v_session.cohort_id
      and e.user_id = v_uid
      and e.status = 'active'
  ) then
    raise exception 'not_enrolled';
  end if;

  -- Check for an active window matching the code.
  if not exists (
    select 1
    from public.attendance_windows aw
    where aw.session_id = p_session_id
      and aw.code = p_code
      and aw.opens_at <= v_now
      and aw.closes_at >= v_now
  ) then
    -- Distinguish an expired code for this session from a wrong code.
    if exists (
      select 1
      from public.attendance_windows aw
      where aw.session_id = p_session_id
        and aw.code = p_code
    ) then
      raise exception 'code_expired';
    end if;

    raise exception 'wrong_code';
  end if;

  v_status := case
    when v_now > v_session.starts_at + interval '15 minutes' then 'late'
    else 'present'
  end;

  -- Never overwrite an existing attendance row (e.g. manual 'excused').
  insert into public.attendance (session_id, user_id, status, source, marked_at)
  values (p_session_id, v_uid, v_status, 'code', v_now)
  on conflict (session_id, user_id) do nothing;

  select status
  into v_existing_status
  from public.attendance
  where session_id = p_session_id
    and user_id = v_uid;

  return v_existing_status;
end;
$$;

-- Function execution privileges (authenticated only) --------------------------

revoke execute on function
  public.join_cohort(text),
  public.submit_work(uuid, text, jsonb),
  public.mark_attendance(uuid, text)
from public, anon;

grant execute on function
  public.join_cohort(text),
  public.submit_work(uuid, text, jsonb),
  public.mark_attendance(uuid, text)
to authenticated;
