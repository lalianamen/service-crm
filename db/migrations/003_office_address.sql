-- A business has an office, where its invoices go, and does its jobs somewhere else every time.
alter table public.addresses add column is_office boolean not null default false;
comment on column public.addresses.is_office is 'Goes on invoices. Never suggested as the place of a job.';
create unique index addresses_one_office_idx on public.addresses (customer_id) where is_office and deleted_at is null;

-- Same as in 001, plus the office mark.
create or replace function public.save_customer(p_company uuid, p_id uuid, p_request_id uuid, p_data jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := p_id;
  v_item jsonb;
  v_keep uuid[];
  v_item_id uuid;
begin
  if btrim(concat(p_data ->> 'first_name', p_data ->> 'last_name', p_data ->> 'company_name')) = ''
     and not exists (select 1 from jsonb_array_elements(coalesce(p_data -> 'contacts', '[]')) c
                     where c ->> 'type' = 'phone' and btrim(c ->> 'value') <> '') then
    raise exception 'name_company_or_phone_required';
  end if;

  if v_id is null then
    insert into public.customers (company_id, request_id, created_by, first_name, last_name, company_name,
      display_name, type, source, payment_terms_days, do_not_service, sms_consent, email_consent, bills_to_customer_id)
    values (p_company, p_request_id, private.user_id(),
      coalesce(p_data ->> 'first_name', ''), coalesce(p_data ->> 'last_name', ''),
      coalesce(p_data ->> 'company_name', ''), coalesce(p_data ->> 'display_name', ''),
      coalesce(p_data ->> 'type', 'homeowner')::public.customer_type, coalesce(p_data ->> 'source', ''),
      (p_data ->> 'payment_terms_days')::integer, coalesce((p_data ->> 'do_not_service')::boolean, false),
      coalesce((p_data ->> 'sms_consent')::boolean, false), coalesce((p_data ->> 'email_consent')::boolean, false),
      (p_data ->> 'bills_to_customer_id')::uuid)
    on conflict (company_id, request_id) do nothing
    returning id into v_id;
    if v_id is null then
      select c.id into v_id from public.customers c where c.company_id = p_company and c.request_id = p_request_id;
      return v_id;
    end if;
  else
    update public.customers set
      first_name = coalesce(p_data ->> 'first_name', ''), last_name = coalesce(p_data ->> 'last_name', ''),
      company_name = coalesce(p_data ->> 'company_name', ''), display_name = coalesce(p_data ->> 'display_name', ''),
      type = coalesce(p_data ->> 'type', 'homeowner')::public.customer_type, source = coalesce(p_data ->> 'source', ''),
      payment_terms_days = (p_data ->> 'payment_terms_days')::integer,
      do_not_service = coalesce((p_data ->> 'do_not_service')::boolean, false),
      sms_consent = coalesce((p_data ->> 'sms_consent')::boolean, false),
      email_consent = coalesce((p_data ->> 'email_consent')::boolean, false),
      bills_to_customer_id = (p_data ->> 'bills_to_customer_id')::uuid
    where id = v_id and company_id = p_company and deleted_at is null;
    if not found then raise exception 'not_found'; end if;
  end if;

  -- contacts: listed ones stay, the rest are soft-deleted
  select coalesce(array_agg((c ->> 'id')::uuid) filter (where c ->> 'id' is not null), '{}') into v_keep
  from jsonb_array_elements(coalesce(p_data -> 'contacts', '[]')) c;
  update public.customer_contacts set deleted_at = now(), is_primary = false
  where company_id = p_company and customer_id = v_id and deleted_at is null and id <> all (v_keep);
  -- drop the primary mark first, so that moving it never breaks the one-primary index
  update public.customer_contacts k set is_primary = false
  where k.company_id = p_company and k.customer_id = v_id and k.deleted_at is null and k.is_primary
    and not exists (select 1 from jsonb_array_elements(p_data -> 'contacts') c
                    where (c ->> 'id')::uuid = k.id and (c ->> 'is_primary')::boolean);
  for v_item in select * from jsonb_array_elements(coalesce(p_data -> 'contacts', '[]')) loop
    v_item_id := (v_item ->> 'id')::uuid;
    if v_item_id is null then
      insert into public.customer_contacts (company_id, customer_id, type, label, value, is_primary)
      values (p_company, v_id, (v_item ->> 'type')::public.contact_type, coalesce(v_item ->> 'label', ''),
        v_item ->> 'value', coalesce((v_item ->> 'is_primary')::boolean, false));
    else
      update public.customer_contacts set type = (v_item ->> 'type')::public.contact_type,
        label = coalesce(v_item ->> 'label', ''), value = v_item ->> 'value',
        is_primary = coalesce((v_item ->> 'is_primary')::boolean, false)
      where id = v_item_id and company_id = p_company and customer_id = v_id and deleted_at is null;
    end if;
  end loop;

  select coalesce(array_agg((a ->> 'id')::uuid) filter (where a ->> 'id' is not null), '{}') into v_keep
  from jsonb_array_elements(coalesce(p_data -> 'addresses', '[]')) a;
  update public.addresses set deleted_at = now()
  where company_id = p_company and customer_id = v_id and deleted_at is null and id <> all (v_keep);
  -- the same for the office mark
  update public.addresses a set is_office = false
  where a.company_id = p_company and a.customer_id = v_id and a.deleted_at is null and a.is_office
    and not exists (select 1 from jsonb_array_elements(p_data -> 'addresses') i
                    where (i ->> 'id')::uuid = a.id and (i ->> 'is_office')::boolean);
  for v_item in select * from jsonb_array_elements(coalesce(p_data -> 'addresses', '[]')) loop
    v_item_id := (v_item ->> 'id')::uuid;
    if v_item_id is null then
      insert into public.addresses (company_id, customer_id, street, unit, city, state, zip, note, is_office)
      values (p_company, v_id, v_item ->> 'street', coalesce(v_item ->> 'unit', ''), coalesce(v_item ->> 'city', ''),
        coalesce(v_item ->> 'state', ''), coalesce(v_item ->> 'zip', ''), coalesce(v_item ->> 'note', ''),
        coalesce((v_item ->> 'is_office')::boolean, false));
    else
      update public.addresses set street = v_item ->> 'street', unit = coalesce(v_item ->> 'unit', ''),
        city = coalesce(v_item ->> 'city', ''), state = coalesce(v_item ->> 'state', ''),
        zip = coalesce(v_item ->> 'zip', ''), note = coalesce(v_item ->> 'note', ''),
        is_office = coalesce((v_item ->> 'is_office')::boolean, false)
      where id = v_item_id and company_id = p_company and customer_id = v_id and deleted_at is null;
    end if;
  end loop;
  return v_id;
end $$;
