-- Het aanmaken van een login mag NOOIT mislukken door de klantkaart-koppeling.
-- Gaat het koppelen mis, dan wordt de login toch aangemaakt en komt er een
-- regel in het auditlog; de beheerder kan de klant daarna handmatig koppelen.
create or replace function app.handle_auth_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_customer uuid; v_name text;
begin
  begin
    if exists (select 1 from public.customers c where c.user_id = new.id) then return new; end if;
    -- beheerders krijgen geen klantkaart
    if exists (select 1 from public.admin_users a where a.user_id = new.id) then return new; end if;
    v_name := coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), split_part(coalesce(new.email, ''), '@', 1), 'Klant');
    if new.email is null then return new; end if;

    select c.id into v_customer from public.customers c
     where lower(c.email) = lower(new.email) and c.user_id is null and c.status = 'active'
     limit 1 for update;

    if v_customer is not null then
      if new.email_confirmed_at is null then return new; end if;
      update public.customers set user_id = new.id where id = v_customer;
    else
      insert into public.customers (user_id, full_name, email)
      values (new.id, left(coalesce(nullif(v_name, ''), 'Klant'), 120), lower(new.email));
    end if;
  exception when others then
    insert into public.audit_log (actor, action, table_name, row_id, new_data)
    values (new.id, 'WARNING', 'auth_link', new.id::text, jsonb_build_object('error', sqlerrm, 'state', sqlstate));
  end;
  return new;
end $$;

grant usage on schema app to supabase_auth_admin;
grant execute on function app.handle_auth_user() to supabase_auth_admin;
