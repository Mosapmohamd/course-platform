begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into public.attendance (session_id, user_id, status, source)
values (tests.id('session-now'), tests.id('s2'), 'present', 'code')
on conflict (session_id, user_id) do update set status = 'present', source = 'code';
delete from public.attendance where session_id = tests.id('session-now') and user_id = tests.id('s1');

select tests.login('s1');
select is_empty(
  'select 1 from public.attendance_windows',
  'a student cannot read attendance windows'
);
select throws_ok(
  $$insert into public.attendance (session_id, user_id, status, source)
    values (tests.id('session-now'), tests.id('s1'), 'present', 'code')$$,
  '42501', null, 'a student cannot insert attendance directly'
);
select is_empty(
  'select 1 from public.attendance where user_id <> tests.id(''s1'')',
  'a student cannot see another student''s attendance'
);

select tests.login('s2');
update public.attendance set status = 'excused' where user_id = tests.id('s2');
select is(
  (select status from public.attendance where user_id = tests.id('s2') and session_id = tests.id('session-now')),
  'present',
  'a student cannot change their own attendance row'
);

select tests.login('admin2');
select throws_ok(
  $$insert into public.attendance_windows (session_id, code, closes_at)
    values (tests.id('session-now'), '111111', now() + interval '10 minutes')$$,
  '42501', null, 'another admin cannot start attendance'
);
select throws_ok(
  $$insert into public.attendance (session_id, user_id, status, source)
    values (tests.id('session-now'), tests.id('s1'), 'present', 'manual')$$,
  '42501', null, 'another admin cannot set attendance'
);

select tests.login('s4');
select throws_ok(
  $$select public.mark_attendance(tests.id('session-now'), '482913')$$,
  'P0001', 'not_enrolled', 'a removed student cannot mark attendance'
);

select * from finish();
rollback;
