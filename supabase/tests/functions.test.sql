begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

-- not_enrolled check before s3 joins c1 ---------------------------------------

select tests.login('s3');
select throws_ok(
  $$select public.submit_work(tests.id('sa-open-ex'), 'not enrolled', '[]'::jsonb)$$,
  'P0001',
  'not_enrolled',
  'a student not enrolled in the cohort raises not_enrolled'
);

-- join_cohort -----------------------------------------------------------------

select tests.login('s3');

select is(
  public.join_cohort('join-c1'),
  tests.id('c1'),
  's3 joins c1 with join-c1'
);

select tests.logout();
select is(
  (select count(*)::int from public.enrollments
   where cohort_id = tests.id('c1') and user_id = tests.id('s3') and status = 'active'),
  1,
  's3 has an active enrollment in c1'
);

select tests.login('s3');
select is(
  public.join_cohort('join-c1'),
  tests.id('c1'),
  's3 joining twice succeeds with no error'
);

select tests.logout();
select is(
  (select count(*)::int from public.enrollments
   where cohort_id = tests.id('c1') and user_id = tests.id('s3') and status = 'active'),
  1,
  's3 joining twice leaves one enrollment'
);

select tests.login('s4');
select throws_ok(
  $$select public.join_cohort('join-c1')$$,
  'P0001',
  'removed',
  'a removed student cannot rejoin via join_cohort'
);

select tests.login('s3');
select throws_ok(
  $$select public.join_cohort('nope')$$,
  'P0001',
  'bad_code',
  'a bad join code raises bad_code'
);
select throws_ok(
  $$select public.join_cohort('join-closed')$$,
  'P0001',
  'joining_closed',
  'a closed cohort raises joining_closed'
);

-- submit_work -----------------------------------------------------------------

select tests.login('s1');

select is(
  public.submit_work(tests.id('sa-open-ex'), 'second text', '[]'::jsonb),
  tests.id('sub-s1'),
  's1 submitting twice to the open exercise updates the same submission'
);

select is(
  (select body from public.submissions where id = tests.id('sub-s1')),
  'second text',
  'the updated submission holds the second text'
);

select throws_ok(
  $$select public.submit_work(tests.id('sa-closed-ex'), 'late text', '[]'::jsonb)$$,
  'P0001',
  'activity_closed',
  'submitting to a closed exercise raises activity_closed'
);

select lives_ok(
  $$select public.submit_work(tests.id('sa-task-overdue'), 'late task answer', '[]'::jsonb)$$,
  's1 can submit first to an overdue task'
);

select is(
  (select is_late from public.submissions
   where session_activity_id = tests.id('sa-task-overdue') and user_id = tests.id('s1')),
  true,
  'first submission to an overdue task is marked is_late = true'
);

select throws_ok(
  $$select public.submit_work(tests.id('sa-task-overdue'), 'edited late answer', '[]'::jsonb)$$,
  'P0001',
  'deadline_passed',
  'editing a submission after the deadline raises deadline_passed'
);

select tests.login('s2');
select throws_ok(
  $$select public.submit_work(tests.id('sa-open-ex'), 'try to edit graded', '[]'::jsonb)$$,
  'P0001',
  'already_graded',
  'editing a graded submission raises already_graded'
);

select tests.login('s1');
select throws_ok(
  $$select public.submit_work(tests.id('sa-open-ex'), '   ', '[]'::jsonb)$$,
  'P0001',
  'empty_answer',
  'submitting spaces and no files raises empty_answer'
);

select throws_ok(
  $$select public.submit_work(tests.id('sa-open-ex'), E'\n\t\n', '[]'::jsonb)$$,
  'P0001',
  'empty_answer',
  'submitting only newlines and tabs with no files raises empty_answer'
);

select throws_ok(
  $$select public.submit_work(
    tests.id('sa-open-ex'),
    'four files',
    jsonb_build_array(
      jsonb_build_object('path', tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/1.txt', 'name', '1.txt', 'size', 10),
      jsonb_build_object('path', tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/2.txt', 'name', '2.txt', 'size', 10),
      jsonb_build_object('path', tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/3.txt', 'name', '3.txt', 'size', 10),
      jsonb_build_object('path', tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/4.txt', 'name', '4.txt', 'size', 10)
    )
  )$$,
  'P0001',
  'too_many_files',
  'submitting 4 files raises too_many_files'
);

select throws_ok(
  $$select public.submit_work(
    tests.id('sa-open-ex'),
    'stolen file',
    jsonb_build_array(
      jsonb_build_object('path', tests.id('sa-open-ex')::text || '/' || tests.id('s2')::text || '/other.txt', 'name', 'other.txt', 'size', 10)
    )
  )$$,
  'P0001',
  'bad_file',
  'submitting a file path inside s2''s folder raises bad_file'
);

select throws_ok(
  $$select public.submit_work(
    tests.id('sa-open-ex'),
    'missing object',
    jsonb_build_array(
      jsonb_build_object('path', tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/does-not-exist.txt', 'name', 'missing.txt', 'size', 10)
    )
  )$$,
  'P0001',
  'bad_file',
  'submitting a missing storage object raises bad_file'
);

-- Accepts flags (text_not_allowed / files_not_allowed) ------------------------

select tests.logout();
insert into public.activities (id, lesson_id, kind, position, title, instructions, max_points, accepts_text, accepts_files) values
  ('30000000-0000-4000-8000-000000000901', tests.id('lesson1-now'), 'exercise', 10, 'Files only', 'Upload only', 10, false, true),
  ('30000000-0000-4000-8000-000000000902', tests.id('lesson1-now'), 'exercise', 11, 'Text only',  'Write only',  10, true, false);
insert into public.session_activities (id, session_id, activity_id) values
  ('60000000-0000-4000-8000-000000000901', tests.id('session-now'), '30000000-0000-4000-8000-000000000901'),
  ('60000000-0000-4000-8000-000000000902', tests.id('session-now'), '30000000-0000-4000-8000-000000000902');

select tests.login('s1');
select throws_ok(
  $$select public.submit_work('60000000-0000-4000-8000-000000000901', 'not allowed', '[]'::jsonb)$$,
  'P0001',
  'text_not_allowed',
  'submitting text when accepts_text is false raises text_not_allowed'
);
select throws_ok(
  $$select public.submit_work(
    '60000000-0000-4000-8000-000000000902',
    'ok text',
    jsonb_build_array(
      jsonb_build_object('path', '60000000-0000-4000-8000-000000000902/' || tests.id('s1')::text || '/a.txt', 'name', 'a.txt', 'size', 10)
    )
  )$$,
  'P0001',
  'files_not_allowed',
  'submitting files when accepts_files is false raises files_not_allowed'
);

-- mark_attendance -------------------------------------------------------------

select tests.logout();
update public.sessions
set starts_at = now() - interval '5 minutes', ends_at = now() + interval '3 hours'
where id = tests.id('session-now');
update public.attendance_windows
set opens_at = now() - interval '1 minute', closes_at = now() + interval '9 minutes'
where id = tests.id('aw-now');

select tests.login('s1');
select is(
  public.mark_attendance(tests.id('session-now'), '482913'),
  'present',
  'sending the right code 5 minutes after start returns present'
);

select tests.logout();
update public.sessions
set starts_at = now() - interval '16 minutes'
where id = tests.id('session-now');

select tests.login('s2');
select is(
  public.mark_attendance(tests.id('session-now'), '482913'),
  'late',
  'sending the right code 16 minutes after start returns late'
);

select throws_ok(
  $$select public.mark_attendance(tests.id('session-now'), '000000')$$,
  'P0001',
  'wrong_code',
  'sending a wrong code raises wrong_code'
);

-- Admin marks s1 excused, then s1 sends the valid code again: stays excused ---

select tests.logout();
update public.attendance
set status = 'excused', source = 'manual'
where session_id = tests.id('session-now') and user_id = tests.id('s1');

select tests.login('s1');
select is(
  public.mark_attendance(tests.id('session-now'), '482913'),
  'excused',
  'sending the code after admin marked excused keeps status excused'
);

-- Expired code raises code_expired --------------------------------------------

select tests.logout();
update public.attendance_windows
set closes_at = now() - interval '1 minute'
where id = tests.id('aw-now');

select tests.login('s2');
select throws_ok(
  $$select public.mark_attendance(tests.id('session-now'), '482913')$$,
  'P0001',
  'code_expired',
  'sending an expired code raises code_expired'
);

-- submit_work reads real file size from storage.objects and replaces files ----

select tests.logout();
insert into storage.objects (bucket_id, name, owner_id, metadata) values
  ('submissions', tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/real1.pdf', tests.id('s1')::text, '{"size": 2048}'::jsonb),
  ('submissions', tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/real2.pdf', tests.id('s1')::text, '{"size": 4096}'::jsonb);

select tests.login('s1');
select lives_ok(
  $$select public.submit_work(
    tests.id('sa-open-ex'),
    'with real file',
    jsonb_build_array(
      jsonb_build_object('path', tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/real1.pdf', 'name', 'real1.pdf', 'size', 1)
    )
  )$$,
  'submitting a real uploaded file succeeds'
);
select is(
  (select size_bytes from public.submission_files where submission_id = tests.id('sub-s1')),
  2048::bigint,
  'submit_work stores real size from storage.objects metadata instead of client size'
);
select lives_ok(
  $$select public.submit_work(
    tests.id('sa-open-ex'),
    'replaced file',
    jsonb_build_array(
      jsonb_build_object('path', tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/real2.pdf', 'name', 'real2.pdf', 'size', 1)
    )
  )$$,
  'editing a submission replaces its file list'
);
select is(
  (select array_agg(name) from public.submission_files where submission_id = tests.id('sub-s1')),
  array['real2.pdf'],
  'only the new file remains after editing'
);

select * from finish();
rollback;
