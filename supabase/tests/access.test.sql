begin;
create extension if not exists pgtap with schema extensions;
select plan(40);

-- Student s1 access checks ----------------------------------------------------

select tests.login('s1');

select is(
  (select count(*)::int from public.submissions),
  1,
  'a student sees only their own submission'
);
select is_empty(
  'select 1 from public.grades',
  'a student does not see another student''s grade'
);
select is_empty(
  'select 1 from public.attendance_windows',
  'a student never sees an attendance code'
);
select is_empty(
  $$select 1 from public.activities where title = 'Locked exercise'$$,
  'unopened work is hidden'
);
select is(
  (select array_agg(visibility order by visibility) from public.materials),
  array['always'],
  'only allowed materials show'
);
select is(
  (select count(*)::int from public.cohorts),
  1,
  'a student sees only their own cohort'
);
select throws_ok(
  $$insert into public.grades (submission_id, points) values (tests.id('sub-s1'), 10)$$,
  '42501',
  null,
  'a student cannot insert a grade'
);
select throws_ok(
  $$update public.profiles set role = 'admin' where id = tests.id('s1')$$,
  '42501',
  null,
  'a student cannot change their role'
);
select throws_ok(
  $$update public.submissions set is_late = false$$,
  '42501',
  null,
  'a student cannot directly update submissions'
);
select lives_ok(
  $$update public.profiles set full_name = 'Student One Updated' where id = tests.id('s1')$$,
  'a student can update their own full_name'
);

-- Removed student s4 sees nothing ---------------------------------------------

select tests.login('s4');

select is_empty(
  'select 1 from public.sessions',
  'a removed student sees nothing'
);

-- Admin isolation: admin2 sees only their own courses -------------------------

select tests.login('admin2');

select is_empty(
  $$select 1 from public.submissions where user_id = tests.id('s1')$$,
  'an admin sees only their own courses'
);

-- Admin INSERT ... RETURNING on owner-editable tables -------------------------

select tests.login('admin1');

select lives_ok(
  $$insert into public.courses (id, owner_id, title)
    values ('10000000-0000-4000-8000-000000000901', tests.id('admin1'), 'New Course')
    returning id$$,
  'admin1 can insert ... returning id on courses'
);
select lives_ok(
  $$insert into public.lessons (id, course_id, position, title)
    values ('20000000-0000-4000-8000-000000000901', '10000000-0000-4000-8000-000000000901', 1, 'New Lesson')
    returning id$$,
  'admin1 can insert ... returning id on lessons'
);
select lives_ok(
  $$insert into public.materials (lesson_id, position, title, kind, url, visibility)
    values ('20000000-0000-4000-8000-000000000901', 1, 'New Link', 'link', 'https://example.com', 'always')
    returning id$$,
  'admin1 can insert ... returning id on materials'
);
select lives_ok(
  $$insert into public.activities (lesson_id, kind, position, title, instructions)
    values ('20000000-0000-4000-8000-000000000901', 'exercise', 1, 'New Exercise', 'Do it')
    returning id$$,
  'admin1 can insert ... returning id on activities'
);
select lives_ok(
  $$insert into public.cohorts (id, course_id, name, meet_url, join_code)
    values ('40000000-0000-4000-8000-000000000901', '10000000-0000-4000-8000-000000000901', 'New Cohort', 'https://meet.google.com/new-meet-url', 'join-new')
    returning id$$,
  'admin1 can insert ... returning id on cohorts'
);
select lives_ok(
  $$insert into public.sessions (cohort_id, lesson_id, starts_at, ends_at)
    values ('40000000-0000-4000-8000-000000000901', '20000000-0000-4000-8000-000000000901', now(), now() + interval '2 hours')
    returning id$$,
  'admin1 can insert ... returning id on sessions'
);

-- Material visibility: after_session becomes visible once ends_at passes ------

select tests.logout();
update public.sessions
set ends_at = now() - interval '1 minute'
where id = tests.id('session-now');

select tests.login('s1');

select is(
  (select array_agg(visibility order by visibility) from public.materials),
  array['after_session', 'always'],
  'after_session material becomes visible once the session ends'
);

-- Anonymous role has no access to public tables -------------------------------

select tests.logout();
set local role anon;

select throws_ok(
  'select 1 from public.courses',
  '42501',
  null,
  'anon cannot read public tables'
);

-- Storage bucket and object rules (tested inside this transaction; rolled back)

select tests.logout();

insert into storage.objects (bucket_id, name, owner_id, metadata) values
  ('submissions', tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/answer1.txt', tests.id('s1')::text, '{"size": 120}'::jsonb),
  ('submissions', tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/draft.txt',   tests.id('s1')::text, '{"size": 80}'::jsonb),
  ('submissions', tests.id('sa-open-ex')::text || '/' || tests.id('s2')::text || '/answer2.txt', tests.id('s2')::text, '{"size": 240}'::jsonb),
  ('materials',   'course1/lesson1-now/slides.pdf',    tests.id('admin1')::text, '{"size": 1000}'::jsonb),
  ('materials',   'course1/lesson1-now/notes.pdf',     tests.id('admin1')::text, '{"size": 500}'::jsonb),
  ('materials',   'course1/lesson1-now/unlinked.pdf',  tests.id('admin1')::text, '{"size": 300}'::jsonb);

-- Mark answer1.txt (ungraded) and answer2.txt (graded) as submitted files.
insert into public.submission_files (submission_id, storage_path, name, size_bytes) values
  (tests.id('sub-s1'), tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/answer1.txt', 'answer1.txt', 120),
  (tests.id('sub-s2'), tests.id('sa-open-ex')::text || '/' || tests.id('s2')::text || '/answer2.txt', 'answer2.txt', 240);

select tests.login('s1');

select is(
  (select count(*)::int from storage.objects
   where bucket_id = 'submissions'
     and name = tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/answer1.txt'),
  1,
  's1 finds their own object in storage.objects'
);
select is_empty(
  $$select 1 from storage.objects
    where bucket_id = 'submissions'
      and name = tests.id('sa-open-ex')::text || '/' || tests.id('s2')::text || '/answer2.txt'$$,
  's1 cannot see s2''s submission object'
);
select is_empty(
  $$select 1 from storage.objects
    where bucket_id = 'materials'
      and name = 'course1/lesson1-now/notes.pdf'$$,
  's1 cannot see an admin_only material object'
);
select is(
  (select count(*)::int from storage.objects
   where bucket_id = 'materials'
     and name = 'course1/lesson1-now/slides.pdf'),
  1,
  's1 can see an allowed material object'
);
select lives_ok(
  $$insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('submissions', tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/new.txt', tests.id('s1')::text, '{"size": 50}'::jsonb)$$,
  's1 can upload to their own folder for an open activity'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('submissions', tests.id('sa-open-ex')::text || '/' || tests.id('s2')::text || '/hack.txt', tests.id('s1')::text, '{"size": 50}'::jsonb)$$,
  '42501',
  null,
  's1 cannot upload into s2''s folder'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner_id, metadata)
    values ('submissions', tests.id('sa-closed-ex')::text || '/' || tests.id('s1')::text || '/late.txt', tests.id('s1')::text, '{"size": 50}'::jsonb)$$,
  '42501',
  null,
  's1 cannot upload to a closed activity'
);

-- Submitted files cannot be updated by their student (open or graded) ---------

update storage.objects
set metadata = '{"size": 999}'::jsonb
where bucket_id = 'submissions'
  and name = tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/answer1.txt';

select is(
  (select (metadata ->> 'size')::int from storage.objects
   where bucket_id = 'submissions'
     and name = tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/answer1.txt'),
  120,
  's1 cannot update a submitted file while the activity is open'
);

select tests.login('s2');

update storage.objects
set metadata = '{"size": 999}'::jsonb
where bucket_id = 'submissions'
  and name = tests.id('sa-open-ex')::text || '/' || tests.id('s2')::text || '/answer2.txt';

select is(
  (select (metadata ->> 'size')::int from storage.objects
   where bucket_id = 'submissions'
     and name = tests.id('sa-open-ex')::text || '/' || tests.id('s2')::text || '/answer2.txt'),
  240,
  's2 cannot update a submitted file after grading'
);

-- Policy definition checks (storage.protect_delete blocks direct SQL DELETE) --

select tests.logout();

select is(
  (select qual ~ 'can_delete_submission_path' from pg_policies
   where schemaname = 'storage' and tablename = 'objects' and policyname = 'storage_objects_delete'),
  true,
  'storage_objects_delete policy enforces can_delete_submission_path'
);
select is(
  (select qual ~ 'submissions' from pg_policies
   where schemaname = 'storage' and tablename = 'objects' and policyname = 'storage_objects_update'),
  false,
  'storage_objects_update policy does not allow updating submissions'
);

-- Admin storage access (including unlinked materials object via owner_id) -----

select tests.login('admin1');

select is(
  (select count(*)::int from storage.objects
   where bucket_id = 'materials' and name = 'course1/lesson1-now/unlinked.pdf'),
  1,
  'admin1 can read a materials object they uploaded before creating a materials row'
);
select is(
  (select count(*)::int from storage.objects
   where bucket_id in ('submissions', 'materials')),
  7,
  'admin1 sees all submission and material objects for their course'
);

select tests.login('admin2');

select is_empty(
  $$select 1 from storage.objects
    where bucket_id = 'materials' and name = 'course1/lesson1-now/unlinked.pdf'$$,
  'admin2 cannot read admin1''s unlinked materials object'
);
select is_empty(
  $$select 1 from storage.objects where bucket_id in ('submissions', 'materials')$$,
  'admin2 cannot see admin1''s storage objects'
);

-- Delete helper checks (open submitted, open draft, graded submitted) ---------

select tests.login('s1');

select is(
  private.can_delete_submission_path(tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/answer1.txt'),
  false,
  's1 cannot delete a submitted file while the activity is open'
);
select is(
  private.can_delete_submission_path(tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/draft.txt'),
  true,
  's1 can delete an unsubmitted draft file while the activity is open'
);

select tests.login('s2');

select is(
  private.can_delete_submission_path(tests.id('sa-open-ex')::text || '/' || tests.id('s2')::text || '/answer2.txt'),
  false,
  's2 cannot delete a submitted file after grading'
);

-- service_role can read cohorts only, not other public tables -----------------

select tests.logout();
set local role service_role;

select is(
  (select count(*)::int from public.cohorts),
  4,
  'service_role can read cohorts'
);
select throws_ok(
  'select 1 from public.grades',
  '42501',
  null,
  'service_role cannot read grades'
);

select * from finish();
rollback;
