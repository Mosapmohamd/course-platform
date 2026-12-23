begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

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

insert into storage.objects (bucket_id, name, owner, metadata) values
  ('submissions', tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/answer1.txt', tests.id('s1'), '{"size": 120}'::jsonb),
  ('submissions', tests.id('sa-open-ex')::text || '/' || tests.id('s2')::text || '/answer2.txt', tests.id('s2'), '{"size": 240}'::jsonb),
  ('materials',   'course1/lesson1-now/slides.pdf',    tests.id('admin1'), '{"size": 1000}'::jsonb),
  ('materials',   'course1/lesson1-now/notes.pdf',     tests.id('admin1'), '{"size": 500}'::jsonb);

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
  $$insert into storage.objects (bucket_id, name, owner, metadata)
    values ('submissions', tests.id('sa-open-ex')::text || '/' || tests.id('s1')::text || '/new.txt', tests.id('s1'), '{"size": 50}'::jsonb)$$,
  's1 can upload to their own folder for an open activity'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner, metadata)
    values ('submissions', tests.id('sa-open-ex')::text || '/' || tests.id('s2')::text || '/hack.txt', tests.id('s1'), '{"size": 50}'::jsonb)$$,
  '42501',
  null,
  's1 cannot upload into s2''s folder'
);
select throws_ok(
  $$insert into storage.objects (bucket_id, name, owner, metadata)
    values ('submissions', tests.id('sa-closed-ex')::text || '/' || tests.id('s1')::text || '/late.txt', tests.id('s1'), '{"size": 50}'::jsonb)$$,
  '42501',
  null,
  's1 cannot upload to a closed activity'
);

-- Admin storage access: admin1 sees c1 files, admin2 does not -----------------

select tests.login('admin1');

select is(
  (select count(*)::int from storage.objects
   where bucket_id in ('submissions', 'materials')),
  5,
  'admin1 sees all submission and material objects for their course'
);

select tests.login('admin2');

select is_empty(
  $$select 1 from storage.objects where bucket_id in ('submissions', 'materials')$$,
  'admin2 cannot see admin1''s storage objects'
);

select * from finish();
rollback;
