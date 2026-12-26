-- A short fingerprint of what the caller can see in one session, so an open page
-- can ask cheaply whether anything changed. It runs with the caller's own access,
-- so row-level security decides what goes into it. Null when the caller cannot
-- see the session.

create function public.session_pulse(p_session_id uuid)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select md5(jsonb_build_array(
    s.starts_at,
    s.ends_at,
    coalesce(s.meet_url, c.meet_url),
    (select l.title from public.lessons l where l.id = s.lesson_id),
    (
      select jsonb_agg(
        jsonb_build_array(m.id, m.position, m.title, m.kind, m.url, m.storage_path, m.file_name, m.mime_type)
        order by m.id)
      from public.materials m
      where m.lesson_id = s.lesson_id
    ),
    (
      select jsonb_agg(
        jsonb_build_array(
          sa.id, sa.due_at, sa.closed_at,
          a.kind, a.position, a.title, a.instructions, a.max_points, a.accepts_text, a.accepts_files)
        order by sa.id)
      from public.session_activities sa
      join public.activities a on a.id = sa.activity_id
      where sa.session_id = s.id
    ),
    (
      select jsonb_agg(
        jsonb_build_array(
          sub.id, sub.body, sub.submitted_at, sub.is_late,
          (
            select jsonb_agg(jsonb_build_array(f.id, f.name) order by f.id)
            from public.submission_files f
            where f.submission_id = sub.id
          ),
          (
            select jsonb_build_array(g.points, g.feedback, g.graded_at)
            from public.grades g
            where g.submission_id = sub.id
          ))
        order by sub.id)
      from public.submissions sub
      join public.session_activities sa on sa.id = sub.session_activity_id
      where sa.session_id = s.id
    ),
    (
      select jsonb_agg(
        jsonb_build_array(t.user_id, t.status, t.source, t.marked_at)
        order by t.user_id)
      from public.attendance t
      where t.session_id = s.id
    ),
    -- Who is in the cohort, as far as the caller may know: the admin's lists and
    -- counts follow a student who joins or is removed.
    (
      select jsonb_agg(jsonb_build_array(e.user_id, e.status) order by e.user_id)
      from public.enrollments e
      where e.cohort_id = s.cohort_id
    )
  )::text)
  from public.sessions s
  join public.cohorts c on c.id = s.cohort_id
  where s.id = p_session_id;
$$;

revoke execute on function public.session_pulse(uuid) from public, anon;
grant execute on function public.session_pulse(uuid) to authenticated;
