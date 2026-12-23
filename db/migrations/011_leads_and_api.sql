-- Stage 8: requests from new customers, keys for other programs, notices to other programs.

-- Leads -------------------------------------------------------------------------------
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null default '' check (length(name) <= 200),
  phone text not null default '' check (length(phone) <= 50),
  email text not null default '' check (length(email) <= 320),
  address text not null default '' check (length(address) <= 500),
  note text not null default '' check (length(note) <= 10000),
  source text not null default '' check (length(source) <= 100),
  status text not null default 'open' check (status in ('open', 'converted', 'lost')),
  -- somebody already known, found by the phone
  customer_id uuid,
  job_id uuid,
  estimate_id uuid,
  request_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, id),
  unique (company_id, request_id),
  check (name <> '' or phone <> '' or email <> ''),
  foreign key (company_id, customer_id) references public.customers (company_id, id) on delete set null (customer_id),
  foreign key (company_id, job_id) references public.jobs (company_id, id) on delete set null (job_id),
  foreign key (company_id, estimate_id) references public.estimates (company_id, id) on delete set null (estimate_id)
);
create index leads_list_idx on public.leads (company_id, status, created_at desc) where deleted_at is null;

create function private.customer_by_phone(p_company uuid, p_phone text) returns uuid
language sql stable security definer set search_path = '' as $$
  -- one phone of two customers says nothing
  select case when count(distinct c.id) = 1 then min(c.id::text)::uuid end
  from public.customer_contacts x join public.customers c on c.id = x.customer_id
  where x.company_id = p_company and x.type = 'phone' and x.deleted_at is null and c.deleted_at is null
    and length(p_phone) >= 7 and x.value_normalized = private.normalize_contact('phone', p_phone)
$$;
create function private.lead_customer() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.customer_id is null then new.customer_id := private.customer_by_phone(new.company_id, new.phone); end if;
  return new;
end $$;
create trigger leads_customer before insert on public.leads for each row execute function private.lead_customer();
create trigger leads_touch before update on public.leads for each row execute function private.touch_row();
create trigger leads_log after insert or update on public.leads for each row execute function private.log_change('lead', 'id', '');

alter table public.leads enable row level security;
create policy "owner and office" on public.leads for all to authenticated
  using (company_id in (select private.my_company_ids('{owner,office}')))
  with check (company_id in (select private.my_company_ids('{owner,office}')));
grant select, insert, update on public.leads to authenticated;
grant execute on function private.customer_by_phone(uuid, text) to authenticated;

create function private.follow_merge() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.leads set customer_id = new.merged_into where company_id = new.company_id and customer_id = new.id;
  return null;
end $$;
create trigger customers_follow_merge after update of merged_into on public.customers
  for each row when (new.merged_into is not null and old.merged_into is null) execute function private.follow_merge();

-- Who did it: a person, or a program with the key of this person ---------------------------
create or replace function private.add_event(
  p_company uuid, p_entity_type text, p_entity_id uuid, p_event_type text, p_data jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.user_id();
  v_actor text := nullif(current_setting('app.actor', true), '');
  v_name text := nullif(current_setting('app.actor_name', true), '');
begin
  if v_name is null then
    select coalesce(nullif(m.display_name, ''), m.email) into v_name
    from public.memberships m where m.company_id = p_company and m.user_id = v_user;
  end if;
  insert into public.activity_events
    (company_id, entity_type, entity_id, event_type, actor_type, actor_user_id, actor_name, data)
  values (p_company, p_entity_type, p_entity_id, p_event_type,
    coalesce(v_actor, case when v_user is null then 'system' else 'user' end)::public.actor_type,
    v_user, coalesce(v_name, ''), coalesce(p_data, '{}'));
end $$;

-- Keys ----------------------------------------------------------------------------------
create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  -- the key can do what this person can, in this company only, and stops with their membership
  user_id uuid not null default private.user_id() references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  -- the beginning, to recognise the key; the key itself is shown once and never stored
  prefix text not null check (length(prefix) between 4 and 16),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  can_write boolean not null default false,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index api_keys_company_idx on public.api_keys (company_id);
alter table public.api_keys enable row level security;
create policy "owner" on public.api_keys for all to authenticated
  using (company_id in (select private.my_company_ids('{owner}')))
  with check (company_id in (select private.my_company_ids('{owner}')) and user_id is not null);
grant select (id, company_id, user_id, name, prefix, can_write, created_at, last_used_at, revoked_at) on public.api_keys to authenticated;
-- user_id is left to its default: a key is always of the one who makes it
grant insert (company_id, name, prefix, key_hash, can_write) on public.api_keys to authenticated;
grant update (revoked_at) on public.api_keys to authenticated;

create function public.open_api_key(p_hash text)
returns table (id uuid, company_id uuid, user_id uuid, name text, can_write boolean)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  update public.api_keys k set last_used_at = now()
    where k.key_hash = p_hash and k.revoked_at is null and (k.last_used_at is null or k.last_used_at < now() - interval '1 minute');
  return query select k.id, k.company_id, k.user_id, k.name, k.can_write from public.api_keys k
    join public.memberships m on m.company_id = k.company_id and m.user_id = k.user_id and m.deleted_at is null and m.role = 'owner'
    where k.key_hash = p_hash and k.revoked_at is null;
end $$;
grant execute on function public.open_api_key(text) to anon;

-- Notices to other programs ---------------------------------------------------------------
create table public.webhooks (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  url text not null check (url ~ '^https://' and length(url) <= 1000),
  events text[] not null check (cardinality(events) between 1 and 20),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, id)
);
create table public.webhook_deliveries (
  id bigint generated always as identity primary key,
  company_id uuid not null,
  webhook_id uuid not null,
  -- what happened and to which record; the program asks for the details with its key
  payload jsonb not null,
  attempts integer not null default 0,
  next_at timestamptz not null default now(),
  -- the answer of the other side, 0 when there was none
  code integer,
  delivered_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (company_id, webhook_id) references public.webhooks (company_id, id) on delete cascade
);
create index webhook_deliveries_due_idx on public.webhook_deliveries (next_at) where delivered_at is null and attempts < 6;
create index webhook_deliveries_hook_idx on public.webhook_deliveries (webhook_id, id desc);
alter table public.webhooks enable row level security;
alter table public.webhook_deliveries enable row level security;
create policy "owner" on public.webhooks for all to authenticated
  using (company_id in (select private.my_company_ids('{owner}')))
  with check (company_id in (select private.my_company_ids('{owner}')));
create policy "owner" on public.webhook_deliveries for select to authenticated
  using (company_id in (select private.my_company_ids('{owner}')));
grant select, insert on public.webhooks to authenticated;
grant update (deleted_at) on public.webhooks to authenticated;
grant select on public.webhook_deliveries to authenticated;

create function private.queue_webhooks() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_type text := case when new.event_type in ('invoice_created', 'payment_created') then replace(new.event_type, '_', '.')
    else new.entity_type || '.' || new.event_type end;
begin
  insert into public.webhook_deliveries (company_id, webhook_id, payload)
  select w.company_id, w.id, jsonb_build_object('id', new.id, 'type', v_type, 'company_id', new.company_id,
    'record', jsonb_build_object('type', new.entity_type, 'id', new.entity_id), 'created_at', new.created_at)
  from public.webhooks w where w.company_id = new.company_id and w.deleted_at is null and v_type = any (w.events);
  return null;
end $$;
create trigger activity_events_webhooks after insert on public.activity_events
  for each row execute function private.queue_webhooks();

create function public.has_webhooks(p_company uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.webhooks w where w.company_id = p_company and w.deleted_at is null)
    and p_company in (select private.my_company_ids())
$$;
grant execute on function public.has_webhooks(uuid) to authenticated;

-- Takes what is due and puts off the next attempt at once: two servers never send the same notice together.
create function public.take_webhooks()
returns table (id bigint, webhook_id uuid, url text, payload jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  delete from public.webhook_deliveries d where d.created_at < now() - interval '30 days';
  return query
    update public.webhook_deliveries d set attempts = d.attempts + 1, next_at = now() + make_interval(mins => (5 ^ d.attempts)::integer)
    from public.webhooks w
    where w.id = d.webhook_id and w.deleted_at is null and d.id in (
      select x.id from public.webhook_deliveries x where x.delivered_at is null and x.attempts < 6 and x.next_at <= now()
      order by x.id limit 20 for update skip locked)
    returning d.id, d.webhook_id, w.url, d.payload;
end $$;
create function public.finish_webhook(p_id bigint, p_code integer) returns void
language sql security definer set search_path = '' as $$
  update public.webhook_deliveries set code = p_code, delivered_at = case when p_code between 200 and 299 then now() end where id = p_id
$$;
grant execute on function public.take_webhooks(), public.finish_webhook(bigint, integer) to anon;
