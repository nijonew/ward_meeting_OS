create function public.save_ward_business_section_order(p_expected text[], p_order text[])
returns void language plpgsql security invoker set search_path = ''
as $$
declare
  settings_id uuid;
  stored text[];
begin
  perform public.require_people_admin_feature('sacrament_planning');
  perform public.require_people_admin_feature('sacrament_rabnm');
  if p_order is null or cardinality(p_order) <> 7 or
    array(select key from unnest(p_order) as keys(key) order by key collate "C") is distinct from
      array['advancement','baby_blessing','baptism','new_calling','new_member','recognition','release']::text[] then
    raise invalid_parameter_value using message = 'Choose an order for all Ward Business sections.';
  end if;
  select id, ward_business_section_order into settings_id, stored
    from public.ward_settings order by id limit 1 for update;
  if not found then raise no_data_found using message = 'Ward settings are unavailable.'; end if;
  if stored is not distinct from p_order then return; end if;
  if stored is distinct from p_expected then
    raise serialization_failure using message = 'The Ward Business order changed. Reload it before reordering.';
  end if;
  update public.ward_settings set ward_business_section_order = p_order, updated_at = now() where id = settings_id;
end;
$$;

revoke all on function public.save_ward_business_section_order(text[], text[]) from public, anon;
grant execute on function public.save_ward_business_section_order(text[], text[]) to authenticated;
