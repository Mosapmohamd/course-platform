begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- Shape and privileges --------------------------------------------------------

select is(
  (select prosecdef from pg_proc where oid = 'public.session_pulse(uuid)'::regprocedure),
  false,
  'session_pulse runs with the caller''s own access'
);
select is(
  (select array_to_string(proconfig, ',') from pg_proc where oid = 'public.session_pulse(uuid)'::regprocedure),
  'search_path=""',
  'session_pulse has an empty search path'
);
select ok(not has_function_privilege('anon', 'public.session_pulse(uuid)', 'execute'), 'anon cannot run it');
select ok(has_function_privilege('authenticated', 'public.session_pulse(uuid)', 'execute'), 'signed-in users can run it');

-- Who gets a hash -------------------------------------------------------------

select tests.login('s3');
select is(public.session_pulse(tests.id('session-now')), null, 'another cohort gets null');
select tests.login('s4');
select is(public.session_pulse(tests.id('session-now')), null, 'a removed student gets null');
select tests.login('admin2');
select is(public.session_pulse(tests.id('session-now')), null, 'another admin gets null');

select tests.login('s1');
select matches(public.session_pulse(tests.id('session-now')), '^[0-9a-f]{32}$', 'a student gets a short hash');
select is(
  public.session_pulse(tests.id('session-now')),
  public.session_pulse(tests.id('session-now')),
  'the hash does not change when nothing changed'
);

-- What changes it -------------------------------------------------------------

create function pg_temp.remember() returns void language plpgsql as $$
begin
  perform tests.login('s1');
  perform set_config('pulse.s1', public.session_pulse(tests.id('session-now')), true);
  perform tests.login('admin1');
  perform set_config('pulse.admin', public.session_pulse(tests.id('session-now')), true);
  perform tests.logout();
end $$;

create function pg_temp.changed(p_user text) returns boolean language plpgsql as $$
declare
  v_result boolean;
begin
  perform tests.login(case p_user when 'admin' then 'admin1' else p_user end);
  v_result := public.session_pulse(tests.id('session-now')) is distinct from current_setting('pulse.' || p_user);
  perform tests.logout();
  return v_result;
end $$;

select tests.logout();

select pg_temp.remember();
insert into public.session_activities (session_id, activity_id) values (tests.id('session-now'), tests.id('act-locked-ex'));
select ok(pg_temp.changed('s1'), 'opening an exercise changes it');

select pg_temp.remember();
update public.session_activities set closed_at = now() where id = tests.id('sa-open-ex');
select ok(pg_temp.changed('s1'), 'closing an exercise changes it');

select pg_temp.remember();
update public.activities set instructions = 'edited' where id = tests.id('act-open-ex');
select ok(pg_temp.changed('s1'), 'editing an opened exercise changes it');

select pg_temp.remember();
update public.materials set title = 'Slides v2' where id = tests.id('mat-always');
select ok(pg_temp.changed('s1'), 'a visible material changes it');

select pg_temp.remember();
update public.materials set title = 'Private v2' where id = tests.id('mat-admin');
select ok(not pg_temp.changed('s1'), 'a hidden material does not change the student''s hash');
select ok(pg_temp.changed('admin'), 'but it changes the owner''s');

select pg_temp.remember();
update public.cohorts set meet_url = 'https://meet.google.com/zzz-zzzz-zzz' where id = tests.id('c1');
select ok(pg_temp.changed('s1'), 'the cohort link changes it when the session has none');

select pg_temp.remember();
update public.sessions set meet_url = 'https://meet.google.com/yyy-yyyy-yyy' where id = tests.id('session-now');
select ok(pg_temp.changed('s1'), 'the session''s own link changes it');

select pg_temp.remember();
update public.submissions set body = 'mine, edited' where id = tests.id('sub-s1');
select ok(pg_temp.changed('s1'), 'the student''s own submission changes it');

select pg_temp.remember();
update public.submissions set body = 'theirs, edited' where id = tests.id('sub-s2');
select ok(not pg_temp.changed('s1'), 'another student''s submission does not');
select ok(pg_temp.changed('admin'), 'and the admin sees that change');

select pg_temp.remember();
insert into public.grades (submission_id, points) values (tests.id('sub-s1'), 7);
select ok(pg_temp.changed('s1'), 'a grade changes it');

select pg_temp.remember();
insert into public.attendance (session_id, user_id, status, source) values (tests.id('session-now'), tests.id('s2'), 'present', 'manual');
select ok(not pg_temp.changed('s1'), 'another student''s attendance does not');

select pg_temp.remember();
insert into public.attendance (session_id, user_id, status, source) values (tests.id('session-now'), tests.id('s1'), 'late', 'manual');
select ok(pg_temp.changed('s1'), 'own attendance changes it');

select pg_temp.remember();
insert into public.attendance_windows (session_id, code, closes_at) values (tests.id('session-now'), '111111', now() + interval '1 minute');
select ok(not pg_temp.changed('s1'), 'an attendance code never reaches the student''s hash');

select * from finish();
rollback;
