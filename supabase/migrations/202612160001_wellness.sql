-- Run only against a new, isolated project. Fail closed if tables already exist.
begin;
create table public.profiles (
 id uuid primary key references auth.users on delete cascade, name text not null check (length(name) between 1 and 80),
 age_group text not null check (age_group in ('adult','elder')),
 preferences jsonb not null default '{}', created_at timestamptz not null default now(),
 check (jsonb_typeof(preferences)='object')
);
create table public.family_profiles (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid() references profiles on delete cascade,
 name text not null check (length(name) between 1 and 80), age_group text not null check(age_group in ('child','teen','adult','elder')),
 guardian_confirmed boolean not null, preferences jsonb not null default '{}', created_at timestamptz not null default now(),
 unique(owner_id,id),check(guardian_confirmed and jsonb_typeof(preferences)='object'),
 check(age_group not in ('child','teen') or not preferences ?| array['weight','height','kcal','target'])
);
create table public.family_memberships (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null default auth.uid(), family_id uuid not null,
 member_id uuid not null references auth.users on delete cascade, created_at timestamptz not null default now(),
 foreign key(owner_id,family_id) references family_profiles(owner_id,id) on delete cascade,
 unique(family_id,member_id), check(owner_id<>member_id)
);
create table public.user_preferences (
 id uuid primary key default gen_random_uuid(),owner_id uuid unique not null default auth.uid() references profiles on delete cascade,
 retain_images boolean not null default false, created_at timestamptz not null default now()
);
create table public.consent_records (
 id uuid primary key default gen_random_uuid(),owner_id uuid not null default auth.uid() references profiles on delete cascade,
 family_id uuid, purpose text not null, granted boolean not null,created_at timestamptz not null default now(),
 foreign key(owner_id,family_id) references family_profiles(owner_id,id) on delete cascade
);
create table public.nutrition_sources (
 id uuid primary key default gen_random_uuid(), name text unique not null, url text not null, license text not null, created_at timestamptz not null default now()
);
create table public.food_catalog (
 id uuid primary key default gen_random_uuid(),name text not null,category text not null,source_id uuid not null references nutrition_sources,
 external_id text not null, unique(source_id,external_id),created_at timestamptz not null default now()
);
create table public.food_aliases (
 id uuid primary key default gen_random_uuid(),food_id uuid not null references food_catalog on delete cascade,alias text not null,
 unique(food_id,alias),created_at timestamptz not null default now()
);
create index food_aliases_name on food_aliases(lower(alias));
create table public.food_nutrients (
 id uuid primary key default gen_random_uuid(),food_id uuid not null references food_catalog on delete cascade,
 nutrient text not null,amount_per_100g numeric not null check(amount_per_100g between 0 and 1000000),
 unit text not null check(unit in ('g','mg','µg','kcal')), unique(food_id,nutrient),created_at timestamptz not null default now()
);
create table public.model_versions (
 id uuid primary key default gen_random_uuid(), name text unique not null, evaluation jsonb not null, created_at timestamptz not null default now()
);
create table public.audit_logs (
 id uuid primary key default gen_random_uuid(),actor_id uuid references auth.users on delete set null,event text not null,created_at timestamptz not null default now()
);
create index audit_actor on audit_logs(actor_id);
alter table audit_logs enable row level security;
revoke all on audit_logs from public,anon,authenticated;
grant select,insert on audit_logs to service_role;

-- Access boundaries for identity, membership and reference data.
alter table profiles enable row level security;
revoke all on profiles from public, anon, authenticated;
grant select,insert,update on profiles to authenticated;
create policy self on profiles for all to authenticated using (id=(select auth.uid())) with check(id=(select auth.uid()));
do $$
declare tab text;
begin
 foreach tab in array array['food_catalog','food_nutrients','nutrition_sources','food_aliases','model_versions'] loop
   execute format('alter table %I enable row level security',tab);
   execute format('revoke all on %I from public,anon,authenticated',tab);
   execute format('grant select on %I to authenticated',tab);
   execute format('create policy catalog_read on %I for select to authenticated using ((select auth.uid()) is not null)',tab);
 end loop;
 foreach tab in array array['family_profiles','family_memberships','user_preferences','consent_records'] loop
   execute format('alter table %I enable row level security',tab);
   execute format('revoke all on %I from public,anon,authenticated',tab);
   execute format('grant select,insert,update,delete on %I to authenticated',tab);
   execute format('create policy owned on %I for all to authenticated using (owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()))',tab);
 end loop;
end $$;
revoke update,delete on consent_records from authenticated;
revoke update on family_memberships from authenticated;
revoke update on family_profiles from authenticated;
grant update(name,preferences) on family_profiles to authenticated;
create index membership_member on family_memberships(member_id);
create index membership_owner on family_memberships(owner_id,family_id);
create index consent_owner on consent_records(owner_id,family_id);
create policy view_grant on family_memberships for select to authenticated using (member_id=(select auth.uid()));
create policy shared_profile on family_profiles for select to authenticated using (id in (select family_id from family_memberships where member_id=(select auth.uid())));

-- Each entry is a private dated snapshot. Separate item rows preserve its exact nutrient provenance.
do $$
declare tab text;
begin
 foreach tab in array array['meal_logs','recipes','food_scans','meal_plans','saved_foods','hydration_logs','nutrition_goals','notifications','user_feedback'] loop
   execute format('create table public.%I (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null default auth.uid() references profiles on delete cascade,
    family_id uuid, day date not null default current_date,
    title text not null check(length(title) between 1 and 160),
    details jsonb not null default ''{}'' check(jsonb_typeof(details)=''object'' and octet_length(details::text)<180000),
    created_at timestamptz not null default now(), unique(owner_id,id),
    foreign key(owner_id,family_id) references family_profiles(owner_id,id) on delete cascade)',tab);
   execute format('create index on %I(owner_id,family_id,day desc)',tab);
   execute format('alter table %I enable row level security',tab);
   execute format('revoke all on %I from public,anon,authenticated',tab);
   execute format('grant select,insert,delete,update(day,title,details) on %I to authenticated',tab);
   execute format('create policy owned on %I for all to authenticated using (owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()))',tab);
   if tab in ('meal_logs','recipes','hydration_logs','meal_plans') then
    execute format('create policy shared_read on %I for select to authenticated using (family_id in (select family_id from family_memberships where member_id=(select auth.uid())))',tab);
   end if;
 end loop;
end $$;
alter table hydration_logs add column ml integer generated always as ((details->>'ml')::int) stored not null check(ml between 1 and 5000);
alter table nutrition_goals add constraint adult_only check (family_id is null);
alter table meal_logs add constraint meal_type check(title in ('Breakfast','Lunch','Dinner','Snack'));

-- One transaction updates a parent and all its ingredient rows. Avoid joining mutable catalogue records for historical totals.
create function public.sync_portions() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if jsonb_typeof(new.details->'items') is distinct from 'array' or jsonb_array_length(new.details->'items') not between 1 and 60 then
  raise exception 'Expected 1 to 60 entries';
 end if;
 execute format('delete from public.%I where owner_id=$1 and parent_id=$2',tg_argv[0]) using new.owner_id,new.id;
 execute format('insert into public.%I (owner_id,parent_id,position,name,grams,snapshot)
   select $1,$2,ord,item->>''name'',(item->>''grams'')::numeric,item from jsonb_array_elements($3) with ordinality q(item,ord)',tg_argv[0])
   using new.owner_id,new.id,new.details->'items';
 return new;
end $$;
revoke execute on function sync_portions() from public,anon,authenticated;
do $$
declare tab text; parent text;
begin
 for tab,parent in select * from (values ('meal_items','meal_logs'),('scan_items','food_scans'),('recipe_ingredients','recipes')) as t(a,b) loop
   execute format('create table public.%I (
    id uuid primary key default gen_random_uuid(),owner_id uuid not null,parent_id uuid not null,
    position int not null check(position between 1 and 60), name text not null check(length(name) between 1 and 160),
    grams numeric not null check(grams>0 and grams<=50000),snapshot jsonb not null,
    unique(parent_id,position),foreign key(owner_id,parent_id) references public.%I(owner_id,id) on delete cascade,
    created_at timestamptz not null default now())',tab,parent);
   execute format('create index on %I(owner_id,parent_id)',tab);
   execute format('alter table %I enable row level security',tab);
   execute format('revoke all on %I from public,anon,authenticated',tab);
   execute format('grant select,insert,delete on %I to authenticated',tab);
   execute format('create policy read_parent on %I for select to authenticated using (parent_id in (select id from public.%I))',tab,parent);
   execute format('create policy via_parent on %I for all to authenticated using (owner_id=(select auth.uid()) and pg_trigger_depth()>0) with check(owner_id=(select auth.uid()) and pg_trigger_depth()>0)',tab);
   execute format('create trigger portions after insert or update of details on public.%I for each row execute function public.sync_portions(%L)',parent,tab);
 end loop;
end $$;
grant select on profiles,food_scans,meal_logs,user_feedback to service_role;
commit;
