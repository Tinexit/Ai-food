-- A single SELECT policy per role and table. Shared access is always read-only.
begin;
create policy audit_private on public.audit_logs for all to anon, authenticated
  using (false) with check (false);

do $$
declare
  tab text;
  sharing text;
  read_policy text;
begin
  foreach tab in array array['family_memberships','family_profiles','meal_logs','recipes','hydration_logs','meal_plans'] loop
    if tab = 'family_memberships' then
      read_policy := 'view_grant';
      sharing := 'member_id = (select auth.uid())';
    else
      read_policy := case when tab = 'family_profiles' then 'shared_profile' else 'shared_read' end;
      sharing := format('%I in (select family_id from public.family_memberships where member_id = (select auth.uid()))',
        case when tab = 'family_profiles' then 'id' else 'family_id' end);
    end if;

    execute format('alter policy %I on public.%I using (owner_id = (select auth.uid()) or %s)', read_policy, tab, sharing);
    execute format('drop policy owned on public.%I', tab);
    execute format('create policy owner_insert on public.%I for insert to authenticated with check (owner_id = (select auth.uid()))', tab);
    execute format('create policy owner_delete on public.%I for delete to authenticated using (owner_id = (select auth.uid()))', tab);
    if tab <> 'family_memberships' then
      execute format('create policy owner_update on public.%I for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))', tab);
    end if;
  end loop;

  -- Parent visibility controls reads. Item changes must still originate inside the parent trigger.
  foreach tab in array array['meal_items','scan_items','recipe_ingredients'] loop
    execute format('drop policy via_parent on public.%I', tab);
    execute format('create policy trigger_insert on public.%I for insert to authenticated with check (owner_id = (select auth.uid()) and pg_trigger_depth() > 0)', tab);
    execute format('create policy trigger_delete on public.%I for delete to authenticated using (owner_id = (select auth.uid()) and pg_trigger_depth() > 0)', tab);
  end loop;
end $$;
commit;
