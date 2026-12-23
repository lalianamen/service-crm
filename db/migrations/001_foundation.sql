-- Stage 1: people, companies and roles, customers, addresses, history.
-- Rules every business table follows:
--   * company_id on each row, RLS on, access decided here and not in the UI
--   * links between tables include company_id, so rows of two companies cannot be mixed
--   * deletion is soft (deleted_at)
--
-- Roles. The site never connects as the owner of the tables:
--   crm_app   the site; owns nothing, and works only as "authenticated" or "anon"
--   crm_auth  sign-in code; sees only the schema "auth" (password hashes, sessions)
-- Their passwords are set outside the repository, see scripts/db.mjs.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'crm_app') then create role crm_app login; end if;
  if not exists (select 1 from pg_roles where rolname = 'crm_auth') then create role crm_auth login; end if;
end $$;
-- inherit false: without choosing a role first, the site can read nothing
grant anon, authenticated to crm_app with inherit false, set true;

create schema if not exists extensions;
grant usage on schema extensions to authenticated, anon;
create extension if not exists pg_trgm with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, anon;

revoke all on schema public from public;
grant usage on schema public to authenticated, anon;

-- New functions are closed by default. Every grant below is deliberate.
alter default privileges revoke execute on functions from public;

-- Sign-in ----------------------------------------------------------------------
-- Tables of the Better Auth library; the names and columns are its own.

create schema auth;
revoke all on schema auth from public;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null unique,
  "emailVerified" boolean not null default false,
  image text,
  "twoFactorEnabled" boolean default false,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
create table auth.session (
  id uuid primary key default gen_random_uuid(),
  "userId" uuid not null references auth.users (id) on delete cascade,
  token text not null unique,
  "expiresAt" timestamptz not null,
  "ipAddress" text,
  "userAgent" text,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
create index session_user_idx on auth.session ("userId");
create table auth.account (
  id uuid primary key default gen_random_uuid(),
  "accountId" text not null,
  "providerId" text not null,
  "userId" uuid not null references auth.users (id) on delete cascade,
  "accessToken" text,
  "refreshToken" text,
  "idToken" text,
  "accessTokenExpiresAt" timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  scope text,
  password text,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
create index account_user_idx on auth.account ("userId");
create table auth.verification (
  id uuid primary key default gen_random_uuid(),
  identifier text not null,
  value text not null,
  "expiresAt" timestamptz not null,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);
create index verification_identifier_idx on auth.verification (identifier);
create table auth."twoFactor" (
  id uuid primary key default gen_random_uuid(),
  "userId" uuid not null references auth.users (id) on delete cascade,
  secret text not null,
  "backupCodes" text not null,
  verified boolean default true,
  "failedVerificationCount" integer default 0,
  "lockedUntil" timestamptz
);
create index two_factor_user_idx on auth."twoFactor" ("userId");

create table auth.attempts (
  key text primary key,
  count integer not null,
  resets_at timestamptz not null
);
comment on column auth.attempts.key is 'SHA-256 of the action with the email or address, so no personal data here';

-- Counts one attempt. False means the limit for this window is used up.
create function auth.allow_attempt(p_key text, p_max integer, p_seconds integer) returns boolean
language sql security invoker set search_path = '' as $$
  insert into auth.attempts as a (key, count, resets_at)
  values (p_key, 1, now() + make_interval(secs => p_seconds))
  on conflict (key) do update set
    count = case when a.resets_at <= now() then 1 else a.count + 1 end,
    resets_at = case when a.resets_at <= now() then excluded.resets_at else a.resets_at end
  returning count <= p_max
$$;

grant usage on schema auth to crm_auth;
grant select, insert, update, delete on all tables in schema auth to crm_auth;
grant execute on function auth.allow_attempt(text, integer, integer) to crm_auth;

-- The signed-in person. The site sets app.user_id for each transaction after checking the session.
create function private.user_id() returns uuid language sql stable set search_path = '' as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;
grant execute on function private.user_id() to authenticated, anon;

create type public.member_role as enum ('owner', 'office', 'technician');
create type public.work_mode as enum ('field', 'shop');
create type public.customer_type as enum ('homeowner', 'business');
create type public.contact_type as enum ('phone', 'email');
create type public.actor_type as enum ('user', 'customer', 'api', 'ai', 'system');

-- Tables ---------------------------------------------------------------------

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 200),
  legal_name text,
  industry text not null default 'field' check (industry in ('hvac', 'field', 'shop')),
  work_mode public.work_mode not null default 'field',
  street text,
  unit text,
  city text,
  state text,
  zip text,
  phone text,
  email text,
  website text,
  license_number text,
  timezone text not null default 'America/Los_Angeles',
  thank_you_text text,
  terms_text text,
  default_tax_rate numeric(6, 3) not null default 0 check (default_tax_rate between 0 and 100),
  request_id uuid unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on column public.companies.default_tax_rate is 'Percent, e.g. 9.750';

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null,
  display_name text not null default '',
  email text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, user_id)
);
create index memberships_user_idx on public.memberships (user_id) where deleted_at is null;

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  role public.member_role not null check (role <> 'owner'),
  label text not null default '',
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz
);
create index invitations_company_idx on public.invitations (company_id, created_at desc);
comment on column public.invitations.token_hash is 'SHA-256 of the token. The token itself is never stored.';

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  first_name text not null default '',
  last_name text not null default '',
  company_name text not null default '',
  display_name text not null default '',
  type public.customer_type not null default 'homeowner',
  source text not null default '',
  payment_terms_days integer check (payment_terms_days between 0 and 365),
  do_not_service boolean not null default false,
  sms_consent boolean not null default false,
  email_consent boolean not null default false,
  bills_to_customer_id uuid,
  search_text text not null default '',
  request_id uuid,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, id),
  unique (company_id, request_id),
  foreign key (company_id, bills_to_customer_id) references public.customers (company_id, id),
  check (bills_to_customer_id is distinct from id)
);
create index customers_list_idx on public.customers (company_id, created_at desc, id) where deleted_at is null;
create index customers_name_idx on public.customers (company_id, lower(display_name), id) where deleted_at is null;
create index customers_search_idx on public.customers using gin (search_text extensions.gin_trgm_ops);
create index customers_bills_to_idx on public.customers (company_id, bills_to_customer_id);

create table public.customer_contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  customer_id uuid not null,
  type public.contact_type not null,
  label text not null default '',
  value text not null check (length(btrim(value)) between 1 and 320),
  value_normalized text not null default '',
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (company_id, customer_id) references public.customers (company_id, id) on delete cascade
);
create index customer_contacts_customer_idx on public.customer_contacts (company_id, customer_id);
create index customer_contacts_match_idx on public.customer_contacts (company_id, type, value_normalized) where deleted_at is null;
create unique index customer_contacts_one_primary on public.customer_contacts (customer_id, type) where is_primary and deleted_at is null;

create table public.addresses (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  customer_id uuid not null,
  street text not null check (length(btrim(street)) between 1 and 300),
  unit text not null default '',
  city text not null default '',
  state text not null default '',
  zip text not null default '',
  lat double precision,
  lng double precision,
  note text not null default '',
  match_key text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, id),
  foreign key (company_id, customer_id) references public.customers (company_id, id) on delete cascade
);
create index addresses_customer_idx on public.addresses (company_id, customer_id);
create index addresses_match_idx on public.addresses (company_id, match_key) where deleted_at is null;

create table public.activity_events (
  id bigint generated always as identity primary key,
  company_id uuid not null references public.companies (id) on delete cascade,
  entity_type text not null,
  entity_id uuid not null,
  event_type text not null,
  actor_type public.actor_type not null,
  actor_user_id uuid,
  actor_name text not null default '',
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index activity_events_entity_idx on public.activity_events (company_id, entity_type, entity_id, id desc);
create index activity_events_company_idx on public.activity_events (company_id, id desc);

-- Normalisation, so that the same phone typed in two ways still matches ---------

create function private.normalize_contact(p_type public.contact_type, p_value text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_type = 'email' then lower(btrim(p_value))
    when btrim(p_value) like '+%' then '+' || regexp_replace(p_value, '\D', '', 'g')
    when length(regexp_replace(p_value, '\D', '', 'g')) = 10 then '+1' || regexp_replace(p_value, '\D', '', 'g')
    when length(regexp_replace(p_value, '\D', '', 'g')) = 11
      and regexp_replace(p_value, '\D', '', 'g') like '1%' then '+' || regexp_replace(p_value, '\D', '', 'g')
    else regexp_replace(p_value, '\D', '', 'g')
  end
$$;

create function private.address_key(p_street text, p_unit text, p_zip text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(lower(coalesce(p_street, '')), '[^[:alnum:]]', '', 'g')
    || '|' || regexp_replace(lower(coalesce(p_unit, '')), '[^[:alnum:]]', '', 'g')
    || '|' || left(regexp_replace(coalesce(p_zip, ''), '\D', '', 'g'), 5)
$$;

-- Access helper ------------------------------------------------------------------

create function private.my_company_ids(p_roles public.member_role[] default null)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select m.company_id
  from public.memberships m
  join public.companies c on c.id = m.company_id
  where m.user_id = (select private.user_id())
    and m.deleted_at is null
    and c.deleted_at is null
    and (p_roles is null or m.role = any (p_roles))
$$;
grant execute on function private.my_company_ids(public.member_role[]) to authenticated;

-- Row triggers -------------------------------------------------------------------

create function private.touch_row() returns trigger language plpgsql set search_path = '' as $$
begin
  if to_jsonb(new) ? 'company_id' and new.company_id is distinct from old.company_id then
    raise exception 'company_id cannot be changed';
  end if;
  new.updated_at := now();
  return new;
end $$;

create function private.touch_company() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger companies_touch before update on public.companies for each row execute function private.touch_company();
create trigger memberships_touch before update on public.memberships for each row execute function private.touch_row();
create trigger customers_touch before update on public.customers for each row execute function private.touch_row();
create trigger customer_contacts_touch before update on public.customer_contacts for each row execute function private.touch_row();
create trigger addresses_touch before update on public.addresses for each row execute function private.touch_row();

create function private.fill_contact() returns trigger language plpgsql set search_path = '' as $$
begin
  new.value := btrim(new.value);
  new.value_normalized := private.normalize_contact(new.type, new.value);
  return new;
end $$;
create trigger customer_contacts_fill before insert or update on public.customer_contacts
  for each row execute function private.fill_contact();

create function private.fill_address() returns trigger language plpgsql set search_path = '' as $$
begin
  new.match_key := private.address_key(new.street, new.unit, new.zip);
  return new;
end $$;
create trigger addresses_fill before insert or update on public.addresses
  for each row execute function private.fill_address();

-- search_text holds everything the list search looks at, in one indexed column
create function private.customer_search_text(c public.customers) returns text
language sql stable security definer set search_path = '' as $$
  select lower(concat_ws(' ', c.display_name, c.first_name, c.last_name, c.company_name,
    (select string_agg(concat_ws(' ', k.value, k.value_normalized), ' ')
       from public.customer_contacts k where k.customer_id = c.id and k.deleted_at is null),
    (select string_agg(concat_ws(' ', a.street, a.unit, a.city, a.state, a.zip), ' ')
       from public.addresses a where a.customer_id = c.id and a.deleted_at is null)))
$$;

create function private.fill_customer() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.first_name := btrim(new.first_name);
  new.last_name := btrim(new.last_name);
  new.company_name := btrim(new.company_name);
  new.display_name := btrim(new.display_name);
  if new.display_name = '' then
    new.display_name := coalesce(
      nullif(btrim(new.first_name || ' ' || new.last_name), ''),
      nullif(new.company_name, ''),
      'Customer');
  end if;
  new.search_text := private.customer_search_text(new);
  return new;
end $$;
create trigger customers_fill before insert or update on public.customers
  for each row execute function private.fill_customer();

create function private.refresh_customer_search() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- any update recalculates search_text in customers_fill
  update public.customers set search_text = '' where id = new.customer_id;
  return null;
end $$;
create trigger customer_contacts_search after insert or update on public.customer_contacts
  for each row execute function private.refresh_customer_search();
create trigger addresses_search after insert or update on public.addresses
  for each row execute function private.refresh_customer_search();

-- History ------------------------------------------------------------------------

create function private.add_event(
  p_company uuid, p_entity_type text, p_entity_id uuid, p_event_type text, p_data jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.user_id();
  v_name text;
begin
  select coalesce(nullif(m.display_name, ''), m.email) into v_name
  from public.memberships m where m.company_id = p_company and m.user_id = v_user;
  insert into public.activity_events
    (company_id, entity_type, entity_id, event_type, actor_type, actor_user_id, actor_name, data)
  values (p_company, p_entity_type, p_entity_id, p_event_type,
    (case when v_user is null then 'system' else 'user' end)::public.actor_type,
    v_user, coalesce(v_name, ''), coalesce(p_data, '{}'));
end $$;

-- Writes what changed as {"changes": {"field": {"from": .., "to": ..}}}.
-- Arguments: entity type, column with the entity id, prefix of the event name.
create function private.log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c_hidden constant text[] := array['id', 'company_id', 'customer_id', 'user_id', 'created_at', 'updated_at',
    'created_by', 'search_text', 'value_normalized', 'match_key', 'request_id', 'deleted_at'];
  v_new jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  v_company uuid;
  v_changes jsonb;
  v_event text;
begin
  v_company := coalesce(v_new ->> 'company_id', v_new ->> 'id')::uuid;
  if tg_op = 'INSERT' then
    v_event := 'created';
    select jsonb_object_agg(n.key, jsonb_build_object('from', null, 'to', n.value)) into v_changes
    from jsonb_each(v_new) n
    where n.key <> all (c_hidden) and n.value not in ('null'::jsonb, '""'::jsonb, 'false'::jsonb);
  else
    select jsonb_object_agg(n.key, jsonb_build_object('from', v_old -> n.key, 'to', n.value)) into v_changes
    from jsonb_each(v_new) n
    where n.key <> all (c_hidden) and n.value is distinct from v_old -> n.key;
    if v_old ->> 'deleted_at' is null and v_new ->> 'deleted_at' is not null then
      v_event := 'deleted';
    elsif v_old ->> 'deleted_at' is not null and v_new ->> 'deleted_at' is null then
      v_event := 'restored';
    elsif v_changes is null then
      return null;
    else
      v_event := 'updated';
    end if;
  end if;
  perform private.add_event(v_company, tg_argv[0], (v_new ->> tg_argv[1])::uuid, tg_argv[2] || v_event,
    jsonb_build_object('changes', coalesce(v_changes, '{}'),
      'label', coalesce(v_new ->> 'value', v_new ->> 'street', v_new ->> 'display_name', v_new ->> 'name', '')));
  return null;
end $$;

create trigger companies_log after insert or update on public.companies
  for each row execute function private.log_change('company', 'id', '');
create trigger memberships_log after insert or update on public.memberships
  for each row execute function private.log_change('member', 'user_id', '');
create trigger customers_log after insert or update on public.customers
  for each row execute function private.log_change('customer', 'id', '');
create trigger customer_contacts_log after insert or update on public.customer_contacts
  for each row execute function private.log_change('customer', 'customer_id', 'contact_');
create trigger addresses_log after insert or update on public.addresses
  for each row execute function private.log_change('customer', 'customer_id', 'address_');

create function private.forbid_change() returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'history is append-only';
end $$;
create trigger activity_events_append_only before update or delete on public.activity_events
  for each row execute function private.forbid_change();

-- Row level security ----------------------------------------------------------------

alter table public.companies enable row level security;
alter table public.memberships enable row level security;
alter table public.invitations enable row level security;
alter table public.customers enable row level security;
alter table public.customer_contacts enable row level security;
alter table public.addresses enable row level security;
alter table public.activity_events enable row level security;

grant select on public.companies, public.memberships, public.activity_events to authenticated;
grant update (name, legal_name, industry, work_mode, street, unit, city, state, zip, phone, email, website,
  license_number, timezone, thank_you_text, terms_text, default_tax_rate) on public.companies to authenticated;
grant select, insert on public.invitations to authenticated;
grant update (revoked_at) on public.invitations to authenticated;
grant select, insert, update on public.customers, public.customer_contacts, public.addresses to authenticated;

create policy "members read their companies" on public.companies for select to authenticated
  using (id in (select private.my_company_ids()));
create policy "owner edits company" on public.companies for update to authenticated
  using (id in (select private.my_company_ids('{owner}')))
  with check (id in (select private.my_company_ids('{owner}')));

create policy "read own membership" on public.memberships for select to authenticated
  using (user_id = (select private.user_id()) and deleted_at is null);
create policy "owner and office read members" on public.memberships for select to authenticated
  using (company_id in (select private.my_company_ids('{owner,office}')));

create policy "owner reads invitations" on public.invitations for select to authenticated
  using (company_id in (select private.my_company_ids('{owner}')));
create policy "owner invites" on public.invitations for insert to authenticated
  with check (company_id in (select private.my_company_ids('{owner}'))
    and created_by = (select private.user_id()) and accepted_at is null and expires_at <= now() + interval '30 days');
create policy "owner revokes invitations" on public.invitations for update to authenticated
  using (company_id in (select private.my_company_ids('{owner}')))
  with check (company_id in (select private.my_company_ids('{owner}')));

create policy "owner and office use customers" on public.customers for all to authenticated
  using (company_id in (select private.my_company_ids('{owner,office}')))
  with check (company_id in (select private.my_company_ids('{owner,office}')));
create policy "owner and office use contacts" on public.customer_contacts for all to authenticated
  using (company_id in (select private.my_company_ids('{owner,office}')))
  with check (company_id in (select private.my_company_ids('{owner,office}')));
create policy "owner and office use addresses" on public.addresses for all to authenticated
  using (company_id in (select private.my_company_ids('{owner,office}')))
  with check (company_id in (select private.my_company_ids('{owner,office}')));

create policy "owner and office read history" on public.activity_events for select to authenticated
  using (company_id in (select private.my_company_ids('{owner,office}')));

-- People and companies ------------------------------------------------------------------

create function private.user_label(p_user uuid, out o_name text, out o_email text)
language sql stable security definer set search_path = '' as $$
  select u.name, u.email
  from auth.users u where u.id = p_user
$$;

-- p_request_id makes a repeated submit return the same company instead of a second one
create function public.create_company(p_name text, p_industry text, p_request_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.user_id();
  v_id uuid;
begin
  if v_user is null then raise exception 'not_authenticated'; end if;
  if (select count(*) from public.companies c where c.created_by = v_user and c.deleted_at is null) >= 20 then
    raise exception 'too_many_companies';
  end if;
  insert into public.companies (name, industry, work_mode, request_id, created_by)
  values (btrim(p_name), p_industry,
    (case when p_industry = 'shop' then 'shop' else 'field' end)::public.work_mode, p_request_id, v_user)
  on conflict (request_id) do nothing
  returning id into v_id;
  if v_id is null then
    select c.id into v_id from public.companies c where c.request_id = p_request_id and c.created_by = v_user;
    if v_id is null then raise exception 'conflict'; end if;
    return v_id;
  end if;
  insert into public.memberships (company_id, user_id, role, display_name, email)
  select v_id, v_user, 'owner', l.o_name, l.o_email from private.user_label(v_user) l;
  return v_id;
end $$;

create function private.token_hash(p_token text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
$$;

create function public.invitation_preview(p_token text)
returns table (company_name text, role public.member_role)
language sql stable security definer set search_path = '' as $$
  select c.name, i.role
  from public.invitations i join public.companies c on c.id = i.company_id
  where i.token_hash = private.token_hash(p_token)
    and i.accepted_at is null and i.revoked_at is null and i.expires_at > now() and c.deleted_at is null
$$;

create function public.accept_invitation(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := private.user_id();
  v_inv public.invitations;
begin
  if v_user is null then raise exception 'not_authenticated'; end if;
  select i.* into v_inv from public.invitations i
  where i.token_hash = private.token_hash(p_token) for update;
  if v_inv.id is null or v_inv.revoked_at is not null or v_inv.accepted_at is not null or v_inv.expires_at <= now()
     or not exists (select 1 from public.companies c where c.id = v_inv.company_id and c.deleted_at is null) then
    raise exception 'invitation_invalid';
  end if;
  if exists (select 1 from public.memberships m
             where m.company_id = v_inv.company_id and m.user_id = v_user and m.deleted_at is null) then
    raise exception 'already_member';
  end if;
  insert into public.memberships (company_id, user_id, role, display_name, email)
  select v_inv.company_id, v_user, v_inv.role, l.o_name, l.o_email from private.user_label(v_user) l
  on conflict (company_id, user_id) do update
    set role = excluded.role, display_name = excluded.display_name, email = excluded.email, deleted_at = null;
  update public.invitations set accepted_at = now(), accepted_by = v_user where id = v_inv.id;
  return v_inv.company_id;
end $$;

-- One function for role change (p_role) and removal (p_role is null)
create function public.update_member(p_company uuid, p_member uuid, p_role public.member_role)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_member public.memberships;
begin
  if not exists (select 1 from private.my_company_ids('{owner}') o(id) where o.id = p_company) then
    raise exception 'forbidden';
  end if;
  -- lock the company, so two owners cannot remove each other at the same moment
  perform 1 from public.companies c where c.id = p_company for update;
  -- repeat the check: while waiting for the lock, the caller may have lost the role
  if not exists (select 1 from public.memberships m where m.company_id = p_company
                 and m.user_id = private.user_id() and m.role = 'owner' and m.deleted_at is null) then
    raise exception 'forbidden';
  end if;
  select m.* into v_member from public.memberships m
  where m.id = p_member and m.company_id = p_company and m.deleted_at is null;
  if v_member.id is null then raise exception 'not_found'; end if;
  if v_member.role = 'owner' and p_role is distinct from 'owner'
     and not exists (select 1 from public.memberships m where m.company_id = p_company
                     and m.role = 'owner' and m.deleted_at is null and m.id <> p_member) then
    raise exception 'last_owner';
  end if;
  if p_role is null then
    update public.memberships set deleted_at = now() where id = p_member;
  else
    update public.memberships set role = p_role where id = p_member;
  end if;
end $$;

-- Customers ---------------------------------------------------------------------------

-- Saves the customer with contacts and addresses in one transaction. Runs with the
-- caller's rights, so the policies above decide who may do it.
create function public.save_customer(p_company uuid, p_id uuid, p_request_id uuid, p_data jsonb)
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
  for v_item in select * from jsonb_array_elements(coalesce(p_data -> 'addresses', '[]')) loop
    v_item_id := (v_item ->> 'id')::uuid;
    if v_item_id is null then
      insert into public.addresses (company_id, customer_id, street, unit, city, state, zip, note)
      values (p_company, v_id, v_item ->> 'street', coalesce(v_item ->> 'unit', ''), coalesce(v_item ->> 'city', ''),
        coalesce(v_item ->> 'state', ''), coalesce(v_item ->> 'zip', ''), coalesce(v_item ->> 'note', ''));
    else
      update public.addresses set street = v_item ->> 'street', unit = coalesce(v_item ->> 'unit', ''),
        city = coalesce(v_item ->> 'city', ''), state = coalesce(v_item ->> 'state', ''),
        zip = coalesce(v_item ->> 'zip', ''), note = coalesce(v_item ->> 'note', '')
      where id = v_item_id and company_id = p_company and customer_id = v_id and deleted_at is null;
    end if;
  end loop;
  return v_id;
end $$;

create function public.find_customer_duplicates(p_company uuid, p_exclude uuid, p_data jsonb)
returns table (id uuid, display_name text, reason text, matched text)
language sql stable security invoker set search_path = '' as $$
  select distinct on (x.id) x.id, x.display_name, x.reason, x.matched from (
    select c.id, c.display_name, k.type::text as reason, k.value as matched, 1 as rank
    from jsonb_array_elements(coalesce(p_data -> 'contacts', '[]')) i
    join public.customer_contacts k on k.company_id = p_company and k.deleted_at is null
      and k.type = (i ->> 'type')::public.contact_type
      and k.value_normalized = private.normalize_contact(k.type, i ->> 'value')
    join public.customers c on c.id = k.customer_id
    where c.deleted_at is null and c.id is distinct from p_exclude and k.value_normalized <> ''
    union all
    select c.id, c.display_name, 'address', concat_ws(', ', a.street, nullif(a.unit, ''), nullif(a.city, '')), 2
    from jsonb_array_elements(coalesce(p_data -> 'addresses', '[]')) i
    join public.addresses a on a.company_id = p_company and a.deleted_at is null
      and a.match_key = private.address_key(i ->> 'street', i ->> 'unit', i ->> 'zip')
    join public.customers c on c.id = a.customer_id
    where c.deleted_at is null and c.id is distinct from p_exclude and btrim(i ->> 'street') <> ''
  ) x order by x.id, x.rank limit 5
$$;

create function public.list_customers(
  p_company uuid, p_query text default '', p_filter text default 'all', p_type public.customer_type default null,
  p_source text default null, p_sort text default 'recent', p_limit integer default 25, p_offset integer default 0
) returns table (id uuid, display_name text, company_name text, type public.customer_type, source text,
  do_not_service boolean, needs_details boolean, phone text, email text, address text, created_at timestamptz,
  deleted_at timestamptz, total bigint)
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_patterns text[];
begin
  -- "(323) 555-01 00" is searched as digits; other text word by word
  if p_query ~ '^[\d\s()+.-]+$' and length(regexp_replace(p_query, '\D', '', 'g')) >= 4 and p_query ~ '[()+.-]|\d\s+\d' then
    v_patterns := array['%' || regexp_replace(p_query, '\D', '', 'g') || '%'];
  else
    select coalesce(array_agg('%' || regexp_replace(w, '([\\%_])', '\\\1', 'g') || '%'), '{}') into v_patterns
    from regexp_split_to_table(lower(btrim(coalesce(p_query, ''))), '\s+') w where w <> '';
  end if;
  return query
  with found as (
    select c.*, not exists (select 1 from public.customer_contacts k
                            where k.customer_id = c.id and k.deleted_at is null) as no_contacts
    from public.customers c
    where c.company_id = p_company
      and (c.deleted_at is not null) = (p_filter = 'deleted')
      and c.search_text like all (v_patterns)
      and (p_type is null or c.type = p_type)
      and (p_source is null or c.source = p_source)
      and (p_filter <> 'do_not_service' or c.do_not_service)
  ), page as (
    select f.*, count(*) over () as n from found f
    where p_filter <> 'needs_details' or f.no_contacts or lower(f.display_name) = 'customer'
    order by case when p_sort = 'name' then lower(f.display_name) end, f.created_at desc, f.id
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
  )
  select p.id, p.display_name, p.company_name, p.type, p.source, p.do_not_service,
    p.no_contacts or lower(p.display_name) = 'customer',
    (select k.value from public.customer_contacts k where k.customer_id = p.id and k.type = 'phone'
       and k.deleted_at is null order by k.is_primary desc, k.created_at limit 1),
    (select k.value from public.customer_contacts k where k.customer_id = p.id and k.type = 'email'
       and k.deleted_at is null order by k.is_primary desc, k.created_at limit 1),
    (select concat_ws(', ', a.street, nullif(a.unit, ''), nullif(a.city, ''))
       from public.addresses a where a.customer_id = p.id and a.deleted_at is null order by a.created_at limit 1),
    p.created_at, p.deleted_at, p.n
  from page p
  order by case when p_sort = 'name' then lower(p.display_name) end, p.created_at desc, p.id;
end $$;

grant execute on function private.normalize_contact(public.contact_type, text),
  private.address_key(text, text, text) to authenticated;
grant execute on function public.create_company(text, text, uuid), public.accept_invitation(text),
  public.update_member(uuid, uuid, public.member_role), public.save_customer(uuid, uuid, uuid, jsonb),
  public.find_customer_duplicates(uuid, uuid, jsonb),
  public.list_customers(uuid, text, text, public.customer_type, text, text, integer, integer) to authenticated;
grant execute on function public.invitation_preview(text) to anon, authenticated;

create function public.customer_sources(p_company uuid) returns setof text
language sql stable security invoker set search_path = '' as $$
  select distinct c.source from public.customers c
  where c.company_id = p_company and c.source <> '' and c.deleted_at is null order by 1 limit 100
$$;
grant execute on function public.customer_sources(uuid) to authenticated;
