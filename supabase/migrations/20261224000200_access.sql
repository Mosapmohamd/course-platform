-- Access rules, grants, helper functions, RLS policies, and private storage buckets.

-- 1. Baseline privilege lockdown ----------------------------------------------

revoke all on all tables in schema public from anon, authenticated, service_role;
revoke all on all sequences in schema public from anon, authenticated, service_role;

-- Server client (service_role) reads cohorts only, to check join codes.
grant select on public.cohorts to service_role;

-- Grants for authenticated (nothing is granted to anon).
grant select on
  public.profiles,
  public.courses,
  public.lessons,
  public.materials,
  public.activities,
  public.cohorts,
  public.enrollments,
  public.sessions,
  public.session_activities,
  public.submissions,
  public.submission_files,
  public.grades,
  public.attendance_windows,
  public.attendance
to authenticated;

-- Admin-editable tables (further restricted to owners by RLS policies).
grant insert, update, delete on
  public.courses,
  public.lessons,
  public.materials,
  public.activities,
  public.cohorts,
  public.enrollments,
  public.sessions,
  public.session_activities,
  public.grades,
  public.attendance_windows,
  public.attendance
to authenticated;

-- Users may update only their own full_name (never role or email).
grant update (full_name) on public.profiles to authenticated;

-- No direct writes on submissions or submission_files; students use submit_work().

-- 2. Private schema helpers ---------------------------------------------------

grant usage on schema private to authenticated;

create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
  );
$$;

create function private.owns_course(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.courses c
    join public.profiles p on p.id = c.owner_id
    where c.id = p_course_id
      and c.owner_id = (select auth.uid())
      and p.role = 'admin'
  );
$$;

create function private.owns_cohort(p_cohort_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.cohorts co
    join public.courses c on c.id = co.course_id
    join public.profiles p on p.id = c.owner_id
    where co.id = p_cohort_id
      and c.owner_id = (select auth.uid())
      and p.role = 'admin'
  );
$$;

create function private.is_active_in(p_cohort_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.enrollments e
    where e.cohort_id = p_cohort_id
      and e.user_id = (select auth.uid())
      and e.status = 'active'
  );
$$;

create function private.is_active_in_course(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.enrollments e
    join public.cohorts co on co.id = e.cohort_id
    where co.course_id = p_course_id
      and e.user_id = (select auth.uid())
      and e.status = 'active'
  );
$$;

create function private.can_read_material(p_material_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.materials m
    join public.lessons l on l.id = m.lesson_id
    where m.id = p_material_id
      and (
        private.owns_course(l.course_id)
        or (
          m.visibility in ('always', 'after_session')
          and exists (
            select 1
            from public.sessions s
            join public.enrollments e on e.cohort_id = s.cohort_id
            where s.lesson_id = m.lesson_id
              and e.user_id = (select auth.uid())
              and e.status = 'active'
              and (
                m.visibility = 'always'
                or (m.visibility = 'after_session' and s.ends_at <= now())
              )
          )
        )
      )
  );
$$;

create function private.can_read_material_path(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.materials m
    where m.storage_path = p_path
      and private.can_read_material(m.id)
  );
$$;

create function private.can_read_submission_path(p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parts text[];
  v_sa_id uuid;
  v_student_id uuid;
begin
  v_parts := string_to_array(p_path, '/');
  if array_length(v_parts, 1) <> 3 or v_parts[3] = '' then
    return false;
  end if;

  begin
    v_sa_id := v_parts[1]::uuid;
    v_student_id := v_parts[2]::uuid;
  exception when invalid_text_representation then
    return false;
  end;

  return exists (
    select 1
    from public.session_activities sa
    join public.sessions s on s.id = sa.session_id
    where sa.id = v_sa_id
      and (
        private.owns_cohort(s.cohort_id)
        or (
          v_student_id = (select auth.uid())
          and private.is_active_in(s.cohort_id)
        )
      )
  );
end;
$$;

create function private.can_write_submission_path(p_path text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parts text[];
  v_sa_id uuid;
  v_student_id uuid;
begin
  v_parts := string_to_array(p_path, '/');
  if array_length(v_parts, 1) <> 3 or v_parts[3] = '' then
    return false;
  end if;

  begin
    v_sa_id := v_parts[1]::uuid;
    v_student_id := v_parts[2]::uuid;
  exception when invalid_text_representation then
    return false;
  end;

  if v_student_id <> (select auth.uid()) then
    return false;
  end if;

  return exists (
    select 1
    from public.session_activities sa
    join public.sessions s on s.id = sa.session_id
    where sa.id = v_sa_id
      and sa.closed_at is null
      and private.is_active_in(s.cohort_id)
  );
end;
$$;

create function private.can_delete_submission_path(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    private.can_write_submission_path(p_path)
    and not exists (
      select 1
      from public.submission_files sf
      where sf.storage_path = p_path
    );
$$;

revoke execute on function
  private.is_admin(),
  private.owns_course(uuid),
  private.owns_cohort(uuid),
  private.is_active_in(uuid),
  private.is_active_in_course(uuid),
  private.can_read_material(uuid),
  private.can_read_material_path(text),
  private.can_read_submission_path(text),
  private.can_write_submission_path(text),
  private.can_delete_submission_path(text)
from public, anon;

grant execute on function
  private.is_admin(),
  private.owns_course(uuid),
  private.owns_cohort(uuid),
  private.is_active_in(uuid),
  private.is_active_in_course(uuid),
  private.can_read_material(uuid),
  private.can_read_material_path(text),
  private.can_read_submission_path(text),
  private.can_write_submission_path(text),
  private.can_delete_submission_path(text)
to authenticated;

-- 3. RLS policies on public tables --------------------------------------------

-- profiles
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or exists (
      select 1
      from public.enrollments e
      where e.user_id = profiles.id
        and private.owns_cohort(e.cohort_id)
    )
  );

create policy profiles_update on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- courses
create policy courses_select on public.courses
  for select to authenticated
  using (
    (owner_id = (select auth.uid()) and private.is_admin())
    or private.is_active_in_course(id)
  );

create policy courses_insert on public.courses
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and private.is_admin()
  );

create policy courses_update on public.courses
  for update to authenticated
  using (private.owns_course(id))
  with check (
    owner_id = (select auth.uid())
    and private.is_admin()
  );

create policy courses_delete on public.courses
  for delete to authenticated
  using (private.owns_course(id));

-- lessons
create policy lessons_select on public.lessons
  for select to authenticated
  using (
    private.owns_course(course_id)
    or private.is_active_in_course(course_id)
  );

create policy lessons_insert on public.lessons
  for insert to authenticated
  with check (private.owns_course(course_id));

create policy lessons_update on public.lessons
  for update to authenticated
  using (private.owns_course(course_id))
  with check (private.owns_course(course_id));

create policy lessons_delete on public.lessons
  for delete to authenticated
  using (private.owns_course(course_id));

-- materials
create policy materials_select on public.materials
  for select to authenticated
  using (
    exists (
      select 1 from public.lessons l
      where l.id = materials.lesson_id and private.owns_course(l.course_id)
    )
    or private.can_read_material(id)
  );

create policy materials_insert on public.materials
  for insert to authenticated
  with check (
    exists (
      select 1 from public.lessons l
      where l.id = lesson_id and private.owns_course(l.course_id)
    )
  );

create policy materials_update on public.materials
  for update to authenticated
  using (
    exists (
      select 1 from public.lessons l
      where l.id = lesson_id and private.owns_course(l.course_id)
    )
  )
  with check (
    exists (
      select 1 from public.lessons l
      where l.id = lesson_id and private.owns_course(l.course_id)
    )
  );

create policy materials_delete on public.materials
  for delete to authenticated
  using (
    exists (
      select 1 from public.lessons l
      where l.id = lesson_id and private.owns_course(l.course_id)
    )
  );

-- activities
create policy activities_select on public.activities
  for select to authenticated
  using (
    exists (
      select 1 from public.lessons l
      where l.id = activities.lesson_id
        and private.owns_course(l.course_id)
    )
    or exists (
      select 1
      from public.session_activities sa
      join public.sessions s on s.id = sa.session_id
      where sa.activity_id = activities.id
        and private.is_active_in(s.cohort_id)
    )
  );

create policy activities_insert on public.activities
  for insert to authenticated
  with check (
    exists (
      select 1 from public.lessons l
      where l.id = lesson_id and private.owns_course(l.course_id)
    )
  );

create policy activities_update on public.activities
  for update to authenticated
  using (
    exists (
      select 1 from public.lessons l
      where l.id = lesson_id and private.owns_course(l.course_id)
    )
  )
  with check (
    exists (
      select 1 from public.lessons l
      where l.id = lesson_id and private.owns_course(l.course_id)
    )
  );

create policy activities_delete on public.activities
  for delete to authenticated
  using (
    exists (
      select 1 from public.lessons l
      where l.id = lesson_id and private.owns_course(l.course_id)
    )
  );

-- cohorts
create policy cohorts_select on public.cohorts
  for select to authenticated
  using (
    private.owns_course(course_id)
    or private.is_active_in(id)
  );

create policy cohorts_insert on public.cohorts
  for insert to authenticated
  with check (private.owns_course(course_id));

create policy cohorts_update on public.cohorts
  for update to authenticated
  using (private.owns_course(course_id))
  with check (private.owns_course(course_id));

create policy cohorts_delete on public.cohorts
  for delete to authenticated
  using (private.owns_course(course_id));

-- enrollments
create policy enrollments_select on public.enrollments
  for select to authenticated
  using (
    private.owns_cohort(cohort_id)
    or (user_id = (select auth.uid()) and status = 'active')
  );

create policy enrollments_insert on public.enrollments
  for insert to authenticated
  with check (private.owns_cohort(cohort_id));

create policy enrollments_update on public.enrollments
  for update to authenticated
  using (private.owns_cohort(cohort_id))
  with check (private.owns_cohort(cohort_id));

create policy enrollments_delete on public.enrollments
  for delete to authenticated
  using (private.owns_cohort(cohort_id));

-- sessions
create policy sessions_select on public.sessions
  for select to authenticated
  using (
    private.owns_cohort(cohort_id)
    or private.is_active_in(cohort_id)
  );

create policy sessions_insert on public.sessions
  for insert to authenticated
  with check (private.owns_cohort(cohort_id));

create policy sessions_update on public.sessions
  for update to authenticated
  using (private.owns_cohort(cohort_id))
  with check (private.owns_cohort(cohort_id));

create policy sessions_delete on public.sessions
  for delete to authenticated
  using (private.owns_cohort(cohort_id));

-- session_activities
create policy session_activities_select on public.session_activities
  for select to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_activities.session_id
        and (
          private.owns_cohort(s.cohort_id)
          or private.is_active_in(s.cohort_id)
        )
    )
  );

create policy session_activities_insert on public.session_activities
  for insert to authenticated
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and private.owns_cohort(s.cohort_id)
    )
  );

create policy session_activities_update on public.session_activities
  for update to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and private.owns_cohort(s.cohort_id)
    )
  )
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and private.owns_cohort(s.cohort_id)
    )
  );

create policy session_activities_delete on public.session_activities
  for delete to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and private.owns_cohort(s.cohort_id)
    )
  );

-- submissions (read-only via table; students write via submit_work)
create policy submissions_select on public.submissions
  for select to authenticated
  using (
    exists (
      select 1
      from public.session_activities sa
      join public.sessions s on s.id = sa.session_id
      where sa.id = submissions.session_activity_id
        and (
          private.owns_cohort(s.cohort_id)
          or (
            submissions.user_id = (select auth.uid())
            and private.is_active_in(s.cohort_id)
          )
        )
    )
  );

-- submission_files (read-only via table; students write via submit_work)
create policy submission_files_select on public.submission_files
  for select to authenticated
  using (
    exists (
      select 1
      from public.submissions sub
      join public.session_activities sa on sa.id = sub.session_activity_id
      join public.sessions s on s.id = sa.session_id
      where sub.id = submission_files.submission_id
        and (
          private.owns_cohort(s.cohort_id)
          or (
            sub.user_id = (select auth.uid())
            and private.is_active_in(s.cohort_id)
          )
        )
    )
  );

-- grades
create policy grades_select on public.grades
  for select to authenticated
  using (
    exists (
      select 1
      from public.submissions sub
      join public.session_activities sa on sa.id = sub.session_activity_id
      join public.sessions s on s.id = sa.session_id
      where sub.id = grades.submission_id
        and (
          private.owns_cohort(s.cohort_id)
          or (
            sub.user_id = (select auth.uid())
            and private.is_active_in(s.cohort_id)
          )
        )
    )
  );

create policy grades_insert on public.grades
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.submissions sub
      join public.session_activities sa on sa.id = sub.session_activity_id
      join public.sessions s on s.id = sa.session_id
      where sub.id = submission_id
        and private.owns_cohort(s.cohort_id)
    )
  );

create policy grades_update on public.grades
  for update to authenticated
  using (
    exists (
      select 1
      from public.submissions sub
      join public.session_activities sa on sa.id = sub.session_activity_id
      join public.sessions s on s.id = sa.session_id
      where sub.id = submission_id
        and private.owns_cohort(s.cohort_id)
    )
  )
  with check (
    exists (
      select 1
      from public.submissions sub
      join public.session_activities sa on sa.id = sub.session_activity_id
      join public.sessions s on s.id = sa.session_id
      where sub.id = submission_id
        and private.owns_cohort(s.cohort_id)
    )
  );

create policy grades_delete on public.grades
  for delete to authenticated
  using (
    exists (
      select 1
      from public.submissions sub
      join public.session_activities sa on sa.id = sub.session_activity_id
      join public.sessions s on s.id = sa.session_id
      where sub.id = submission_id
        and private.owns_cohort(s.cohort_id)
    )
  );

-- attendance_windows (admin only; invisible to students)
create policy attendance_windows_select on public.attendance_windows
  for select to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = attendance_windows.session_id
        and private.owns_cohort(s.cohort_id)
    )
  );

create policy attendance_windows_insert on public.attendance_windows
  for insert to authenticated
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and private.owns_cohort(s.cohort_id)
    )
  );

create policy attendance_windows_update on public.attendance_windows
  for update to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and private.owns_cohort(s.cohort_id)
    )
  )
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and private.owns_cohort(s.cohort_id)
    )
  );

create policy attendance_windows_delete on public.attendance_windows
  for delete to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and private.owns_cohort(s.cohort_id)
    )
  );

-- attendance
create policy attendance_select on public.attendance
  for select to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = attendance.session_id
        and (
          private.owns_cohort(s.cohort_id)
          or (
            attendance.user_id = (select auth.uid())
            and private.is_active_in(s.cohort_id)
          )
        )
    )
  );

create policy attendance_insert on public.attendance
  for insert to authenticated
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and private.owns_cohort(s.cohort_id)
    )
  );

create policy attendance_update on public.attendance
  for update to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and private.owns_cohort(s.cohort_id)
    )
  )
  with check (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and private.owns_cohort(s.cohort_id)
    )
  );

create policy attendance_delete on public.attendance
  for delete to authenticated
  using (
    exists (
      select 1 from public.sessions s
      where s.id = session_id and private.owns_cohort(s.cohort_id)
    )
  );

-- 4. Private storage buckets and policies -------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values
  ('materials', 'materials', false, 52428800),
  ('submissions', 'submissions', false, 10485760)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit;

create policy storage_objects_select on storage.objects
  for select to authenticated
  using (
    (
      bucket_id = 'materials'
      and (
        private.can_read_material_path(name)
        or (private.is_admin() and owner_id = (select auth.uid())::text)
      )
    )
    or (
      bucket_id = 'submissions'
      and private.can_read_submission_path(name)
    )
  );

create policy storage_objects_insert on storage.objects
  for insert to authenticated
  with check (
    (bucket_id = 'materials' and private.is_admin())
    or (bucket_id = 'submissions' and private.can_write_submission_path(name))
  );

-- Submission files have unique names and are never overwritten.
create policy storage_objects_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'materials'
    and private.is_admin()
    and (private.can_read_material_path(name) or owner_id = (select auth.uid())::text)
  )
  with check (
    bucket_id = 'materials'
    and private.is_admin()
  );

create policy storage_objects_delete on storage.objects
  for delete to authenticated
  using (
    (
      bucket_id = 'materials'
      and private.is_admin()
      and (private.can_read_material_path(name) or owner_id = (select auth.uid())::text)
    )
    or (bucket_id = 'submissions' and private.can_delete_submission_path(name))
  );
