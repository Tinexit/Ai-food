-- Run the entire file as one statement batch in an empty development project.
-- UUID-only fixtures cannot sign in. All writes are rolled back inside the block
-- even if the caller omits the outer transaction. This is a database policy test.
begin;
do $test$
declare
  owner uuid := gen_random_uuid();
  viewer uuid := gen_random_uuid();
  child uuid := gen_random_uuid();
  meal uuid := gen_random_uuid();
begin
  if exists (select 1 from auth.users) or exists (select 1 from public.profiles)
    or exists (select 1 from storage.objects)
    or exists (select 1 from information_schema.triggers where event_object_schema='auth'
       and event_object_table='users' and event_manipulation='INSERT') then
    raise exception 'Use an empty development project without Auth hooks';
  end if;

  begin
    insert into auth.users (id) values (owner),(viewer);
    set local role authenticated;
    perform set_config('request.jwt.claims',jsonb_build_object('sub',owner,'role','authenticated')::text,true);
    if auth.uid() is distinct from owner or current_user <> 'authenticated'
        or not row_security_active('public.profiles') then
      raise exception 'Owner role setup failed';
    end if;

    insert into public.profiles(id,name,age_group) values (owner,'Owner','adult');
    insert into public.family_profiles(id,name,age_group,guardian_confirmed) values (child,'Managed','teen',true);
    insert into public.hydration_logs(title,details,family_id) values ('Water','{"ml":250}',child);
    insert into public.meal_logs(id,title,details,family_id)
      values (meal,'Lunch','{"items":[{"name":"Rice","grams":90}]}',child);
    update public.meal_logs set details='{"items":[{"name":"Rice","grams":110},{"name":"Dal","grams":75}]}' where id=meal;
    insert into public.food_scans(title,details) values ('QA','{"items":[{"name":"Apple","grams":80}]}');
    begin
      update public.meal_logs set details='{"items":[{"name":"invalid","grams":-1}]}' where id=meal;
      raise exception 'Invalid edit was allowed';
    exception when check_violation then null;
    end;
    if (select sum(grams) from public.meal_items where parent_id=meal) is distinct from 185::numeric
        or (select ml from public.hydration_logs where family_id=child) is distinct from 250
        or (select count(*) from public.scan_items) <> 1
        or not exists (select 1 from public.food_catalog) then
      raise exception 'Owner data, atomic edit or seed read failed';
    end if;

    perform set_config('request.jwt.claims',jsonb_build_object('sub',viewer,'role','authenticated')::text,true);
    if auth.uid() is distinct from viewer or exists (select 1 from public.profiles)
        or exists (select 1 from public.family_profiles) or exists (select 1 from public.meal_logs)
        or exists (select 1 from public.meal_items) or exists (select 1 from public.hydration_logs)
        or exists (select 1 from public.food_scans) or exists (select 1 from public.scan_items) then
      raise exception 'Unrelated account can see private data';
    end if;
    insert into public.profiles(id,name,age_group) values (viewer,'Viewer','adult');
    begin
      insert into public.hydration_logs(owner_id,title,details) values (owner,'Water','{"ml":100}');
      raise exception 'Cross-account write was allowed';
    exception when insufficient_privilege then null;
    end;

    perform set_config('request.jwt.claims',jsonb_build_object('sub',owner,'role','authenticated')::text,true);
    insert into public.family_memberships(family_id,member_id) values (child,viewer);
    perform set_config('request.jwt.claims',jsonb_build_object('sub',viewer,'role','authenticated')::text,true);
    if (select count(*) from public.meal_items where parent_id=meal) <> 2
        or (select count(*) from public.family_profiles where id=child) <> 1
        or (select count(*) from public.hydration_logs where family_id=child) <> 1
        or exists (select 1 from public.food_scans) or exists (select 1 from public.scan_items) then
      raise exception 'Scoped family visibility failed';
    end if;
    update public.meal_logs set title='Snack' where id=meal;
    if found then raise exception 'Family reader changed a meal'; end if;
    raise exception using errcode='NQ001',message='Roll back the test fixtures';
  exception when sqlstate 'NQ001' then null;
  end;

  if exists (select 1 from auth.users where id in (owner,viewer)) then
    raise exception 'Fixture rollback failed';
  end if;
end;
$test$;
select 'Owner writes, edits, isolation, read-only sharing and rollback passed' as database_check;
rollback;
