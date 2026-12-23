-- Stage 2, second part: photos and files, templates, more about a job, filters of the job list,
-- what the customer owns, merging duplicates.

-- Photos and files of a job. The bytes are in a private storage under company_id/id; this row decides who may see them.
create table public.job_files (
  id uuid primary key,
  company_id uuid not null,
  job_id uuid not null,
  stage text not null check (stage in ('before', 'after', 'file')),
  name text not null check (length(btrim(name)) between 1 and 200),
  content_type text not null check (length(content_type) between 3 and 100),
  size_bytes integer not null check (size_bytes between 1 and 20971520),
  has_preview boolean not null default false,
  -- false until the browser has sent the bytes
  ready boolean not null default false,
  created_by uuid not null default private.user_id() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (company_id, job_id) references public.jobs (company_id, id) on delete cascade
);
create index job_files_job_idx on public.job_files (company_id, job_id, created_at);
create trigger job_files_touch before update on public.job_files for each row execute function private.touch_row();

create function private.log_job_file() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.ready and new.deleted_at is null and not old.ready then
    perform private.add_event(new.company_id, 'job', new.job_id, 'file_created', jsonb_build_object('label', new.name));
  elsif new.ready and new.deleted_at is not null and old.deleted_at is null then
    perform private.add_event(new.company_id, 'job', new.job_id, 'file_deleted', jsonb_build_object('label', new.name));
  end if;
  return null;
end $$;
create trigger job_files_log after update on public.job_files for each row execute function private.log_job_file();

-- Ready sets of items. Only the owner and the office read them, so a cost may be inside.
create table public.job_templates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 200),
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index job_templates_name_idx on public.job_templates (company_id, lower(name)) where deleted_at is null;
create trigger job_templates_touch before update on public.job_templates for each row execute function private.touch_row();

-- Saved sets of filters, each person has their own
create table public.saved_views (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null default private.user_id() references auth.users (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  query text not null check (length(query) <= 1000),
  created_at timestamptz not null default now()
);
create index saved_views_idx on public.saved_views (company_id, user_id);

-- What is repaired: an air conditioner of the customer, their car
create table public.customer_assets (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  customer_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 200),
  model text not null default '',
  serial text not null default '',
  year integer check (year between 1900 and 2100),
  plate text not null default '',
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, id),
  foreign key (company_id, customer_id) references public.customers (company_id, id) on delete cascade
);
comment on column public.customer_assets.serial is 'Serial number, or the VIN of a car';
create index customer_assets_idx on public.customer_assets (company_id, customer_id);
create trigger customer_assets_touch before update on public.customer_assets for each row execute function private.touch_row();
create trigger customer_assets_log after insert or update on public.customer_assets
  for each row execute function private.log_change('customer', 'customer_id', 'asset_');

alter table public.jobs
  add column callback_of uuid,
  add column asset_id uuid,
  add column source text not null default '',
  add column job_type text not null default '',
  add column tags text[] not null default '{}',
  add foreign key (company_id, callback_of) references public.jobs (company_id, id),
  add foreign key (company_id, asset_id) references public.customer_assets (company_id, id),
  add check (callback_of is distinct from id);
comment on column public.jobs.callback_of is 'The job this visit returns to under warranty';
create index jobs_callback_idx on public.jobs (company_id, callback_of) where callback_of is not null;
create index jobs_asset_idx on public.jobs (company_id, asset_id) where asset_id is not null;

alter table public.customers add column merged_into uuid,
  add foreign key (company_id, merged_into) references public.customers (company_id, id);

-- Access -------------------------------------------------------------------------------------------------

alter table public.job_files enable row level security;
alter table public.job_templates enable row level security;
alter table public.saved_views enable row level security;
alter table public.customer_assets enable row level security;

-- the owner, the place and the kind of a file never change after it is made
grant select, insert, update (ready, deleted_at) on public.job_files to authenticated;
grant select, insert, update on public.job_templates, public.customer_assets to authenticated;
grant select, insert, delete on public.saved_views to authenticated;

create policy "owner and office" on public.job_files for all to authenticated
  using (company_id in (select private.my_company_ids('{owner,office}')))
  with check (company_id in (select private.my_company_ids('{owner,office}')));
create policy "technician reads files of own jobs" on public.job_files for select to authenticated
  using (job_id in (select private.my_job_ids()));
create policy "technician adds files to own jobs" on public.job_files for insert to authenticated
  with check (created_by = (select private.user_id()) and job_id in (select private.my_job_ids()));
create policy "technician changes own files" on public.job_files for update to authenticated
  using (created_by = (select private.user_id()) and job_id in (select private.my_job_ids()))
  with check (created_by = (select private.user_id()) and job_id in (select private.my_job_ids()));
create policy "owner and office" on public.job_templates for all to authenticated
  using (company_id in (select private.my_company_ids('{owner,office}')))
  with check (company_id in (select private.my_company_ids('{owner,office}')));
create policy "owner and office" on public.customer_assets for all to authenticated
  using (company_id in (select private.my_company_ids('{owner,office}')))
  with check (company_id in (select private.my_company_ids('{owner,office}')));
create policy "technician reads assets of own jobs" on public.customer_assets for select to authenticated
  using (id in (select j.asset_id from public.jobs j where j.id in (select private.my_job_ids())));
create policy "own views" on public.saved_views for all to authenticated
  using (user_id = (select private.user_id()) and company_id in (select private.my_company_ids('{owner,office}')))
  with check (user_id = (select private.user_id()) and company_id in (select private.my_company_ids('{owner,office}')));

-- The job list with every filter. The version of 004 stays until the site no longer calls it.
create function public.list_jobs(p_company uuid, p_filter jsonb, p_limit integer, p_offset integer)
returns table (id uuid, number integer, title text, status public.job_status, customer_id uuid, customer text, address text,
  created_at timestamptz, scheduled_start timestamptz, completed_at timestamptz, deleted_at timestamptz, total_cents bigint,
  assignees text, callback boolean, source text, job_type text, tags text[], total bigint, sum_cents bigint)
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_patterns text[];
  v_tab text := coalesce(p_filter ->> 'tab', 'all');
  v_from timestamptz := (p_filter ->> 'from')::timestamptz;
  v_to timestamptz := (p_filter ->> 'to')::timestamptz;
begin
  select coalesce(array_agg('%' || regexp_replace(w, '([\\%_])', '\\\1', 'g') || '%'), '{}') into v_patterns
  from regexp_split_to_table(lower(btrim(replace(coalesce(p_filter ->> 'q', ''), '#', ''))), '\s+') w where w <> '';
  return query
  select j.id, j.number, j.title, j.status, j.customer_id, c.display_name,
    concat_ws(', ', nullif(j.street, ''), nullif(j.unit, ''), nullif(j.city, '')),
    j.created_at, j.scheduled_start, j.completed_at, j.deleted_at, j.total_cents,
    (select string_agg(a.name, ', ' order by a.name) from public.job_assignees a where a.job_id = j.id and a.deleted_at is null),
    j.callback_of is not null, j.source, j.job_type, j.tags, count(*) over (), (sum(j.total_cents) over ())::bigint
  from public.jobs j join public.customers c on c.id = j.customer_id
  where j.company_id = p_company
    and (j.deleted_at is not null) = (v_tab = 'deleted')
    and (p_filter ->> 'customer' is null or j.customer_id = (p_filter ->> 'customer')::uuid)
    and (p_filter ->> 'callback_of' is null or j.callback_of = (p_filter ->> 'callback_of')::uuid)
    and case v_tab
      when 'unscheduled' then j.status = 'unscheduled'
      when 'scheduled' then j.status = 'scheduled'
      when 'active' then j.status in ('on_my_way', 'in_progress')
      when 'completed' then j.status = 'completed'
      when 'canceled' then j.status = 'canceled'
      else true end
    -- the date shown in the list
    and (v_from is null or coalesce(j.completed_at, j.scheduled_start, j.created_at) >= v_from)
    and (v_to is null or coalesce(j.completed_at, j.scheduled_start, j.created_at) < v_to)
    and (p_filter ->> 'person' is null or exists (select 1 from public.job_assignees a
      where a.job_id = j.id and a.deleted_at is null and a.user_id = (p_filter ->> 'person')::uuid))
    and (p_filter ->> 'min' is null or j.total_cents >= (p_filter ->> 'min')::bigint)
    and (p_filter ->> 'max' is null or j.total_cents <= (p_filter ->> 'max')::bigint)
    and (p_filter ->> 'source' is null or j.source = p_filter ->> 'source')
    and (p_filter ->> 'type' is null or j.job_type = p_filter ->> 'type')
    and (p_filter ->> 'tag' is null or p_filter ->> 'tag' = any (j.tags))
    and (not coalesce((p_filter ->> 'callback')::boolean, false) or j.callback_of is not null)
    and (cardinality(v_patterns) = 0 or (j.search_text || ' ' || c.search_text) like all (v_patterns))
  order by
    case when p_filter ->> 'sort' = 'date' then coalesce(j.completed_at, j.scheduled_start, j.created_at) end desc,
    case when p_filter ->> 'sort' = 'sum' then j.total_cents end desc,
    case when p_filter ->> 'sort' = 'customer' then lower(c.display_name) end,
    j.number desc
  limit least(greatest(p_limit, 1), 10000) offset greatest(p_offset, 0);
end $$;

-- Values typed before, to choose from
create function public.job_words(p_company uuid) returns table (sources text[], types text[], tags text[])
language sql stable security invoker set search_path = '' as $$
  select
    array(select s from (select source s from public.jobs where company_id = p_company union select source from public.customers
      where company_id = p_company and deleted_at is null) x where s <> '' order by lower(s) limit 100),
    array(select distinct job_type from public.jobs where company_id = p_company and job_type <> '' order by job_type limit 100),
    array(select distinct t from public.jobs, unnest(tags) t where company_id = p_company order by t limit 100)
$$;

-- Moves everything of one customer to another and hides the first. The person chose both; nothing is merged by itself.
create function public.merge_customers(p_company uuid, p_keep uuid, p_remove uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_keep public.customers;
  v_remove public.customers;
begin
  perform 1 from public.customers where company_id = p_company and id in (p_keep, p_remove) order by id for update;
  select * into v_keep from public.customers where company_id = p_company and id = p_keep and deleted_at is null;
  select * into v_remove from public.customers where company_id = p_company and id = p_remove and deleted_at is null;
  if v_keep.id is null or v_remove.id is null or p_keep = p_remove then raise exception 'not_found'; end if;

  -- contacts and addresses the kept card has already are not doubled; the kept card's main ones stay main
  update public.customer_contacts c set deleted_at = now(), is_primary = false
  where c.company_id = p_company and c.customer_id = p_remove and c.deleted_at is null
    and exists (select 1 from public.customer_contacts k where k.company_id = p_company and k.customer_id = p_keep
      and k.deleted_at is null and k.type = c.type and k.value_normalized = c.value_normalized);
  update public.customer_contacts c set is_primary = false
  where c.company_id = p_company and c.customer_id = p_remove and c.is_primary
    and exists (select 1 from public.customer_contacts k where k.company_id = p_company and k.customer_id = p_keep
      and k.deleted_at is null and k.type = c.type and k.is_primary);
  update public.customer_contacts set customer_id = p_keep where company_id = p_company and customer_id = p_remove and deleted_at is null;
  update public.addresses a set deleted_at = now()
  where a.company_id = p_company and a.customer_id = p_remove and a.deleted_at is null
    and exists (select 1 from public.addresses k where k.company_id = p_company and k.customer_id = p_keep
      and k.deleted_at is null and k.match_key = a.match_key);
  update public.addresses a set is_office = false
  where a.company_id = p_company and a.customer_id = p_remove and a.is_office
    and exists (select 1 from public.addresses k where k.customer_id = p_keep and k.deleted_at is null and k.is_office);
  update public.addresses set customer_id = p_keep where company_id = p_company and customer_id = p_remove and deleted_at is null;
  update public.customer_assets set customer_id = p_keep where company_id = p_company and customer_id = p_remove;
  update public.jobs set customer_id = p_keep where company_id = p_company and customer_id = p_remove;
  update public.customers set bills_to_customer_id = case when id = p_keep then null else p_keep end
  where company_id = p_company and bills_to_customer_id = p_remove;

  update public.customers set
    -- a card with no name of its own is named after the merged one
    display_name = case when display_name = 'Customer' then '' else display_name end,
    first_name = case when btrim(first_name || last_name) = '' then v_remove.first_name else first_name end,
    last_name = case when btrim(first_name || last_name) = '' then v_remove.last_name else last_name end,
    company_name = coalesce(nullif(company_name, ''), v_remove.company_name),
    source = coalesce(nullif(source, ''), v_remove.source),
    payment_terms_days = coalesce(payment_terms_days, v_remove.payment_terms_days),
    -- a ban on either card stays, a consent does not spread to the other card's contacts
    do_not_service = do_not_service or v_remove.do_not_service,
    sms_consent = sms_consent and v_remove.sms_consent,
    email_consent = email_consent and v_remove.email_consent
  where id = p_keep;
  update public.customers set deleted_at = now(), merged_into = p_keep where id = p_remove;
  perform private.log_merge(p_company, p_keep, p_remove);
end $$;

create function private.log_merge(p_company uuid, p_keep uuid, p_remove uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from private.my_company_ids('{owner,office}') c(id) where c.id = p_company)
     or not exists (select 1 from public.customers where id = p_remove and merged_into = p_keep and company_id = p_company) then
    raise exception 'forbidden';
  end if;
  perform private.add_event(p_company, 'customer', p_keep, 'merged',
    jsonb_build_object('label', (select display_name from public.customers where id = p_remove)));
end $$;

grant execute on function private.log_merge(uuid, uuid, uuid) to authenticated;
grant execute on function public.list_jobs(uuid, jsonb, integer, integer), public.job_words(uuid),
  public.merge_customers(uuid, uuid, uuid) to authenticated;

-- Price list from a file, and a change of many prices at once --------------------------------------------

-- Only what the file has is written: a null leaves the old value. The name inside the section says which item it is.
create function public.import_prices(p_company uuid, p_kind public.item_kind, p_rows jsonb)
returns table (added integer, updated integer) language plpgsql security invoker set search_path = '' as $$
declare
  v_added integer;
  v_updated integer;
begin
  create temporary table import_rows on commit drop as
    select distinct on (lower(btrim(x.name))) btrim(x.name) as name, x.description, x.code, x.unit, x.price_cents, x.cost_cents,
      nullif(btrim(x.category), '') as category
    from jsonb_to_recordset(p_rows) as x(n integer, name text, description text, code text, unit text, price_cents integer,
      cost_cents integer, category text)
    where btrim(x.name) <> '' order by lower(btrim(x.name)), x.n desc;
  insert into public.price_categories (company_id, kind, name, position)
  select distinct on (lower(r.category)) p_company, p_kind, r.category, 1000 from pg_temp.import_rows r
  where r.category is not null and not exists (select 1 from public.price_categories c
    where c.company_id = p_company and c.kind = p_kind and c.deleted_at is null and lower(c.name) = lower(r.category));
  update public.price_items i set description = coalesce(r.description, i.description), code = coalesce(r.code, i.code),
    unit = coalesce(r.unit, i.unit), price_cents = coalesce(r.price_cents, i.price_cents), category_id = coalesce(c.id, i.category_id)
  from pg_temp.import_rows r left join public.price_categories c
    on c.company_id = p_company and c.kind = p_kind and c.deleted_at is null and lower(c.name) = lower(r.category)
  where i.company_id = p_company and i.kind = p_kind and i.deleted_at is null and lower(i.name) = lower(r.name);
  get diagnostics v_updated = row_count;
  insert into public.price_items (company_id, kind, name, description, code, unit, price_cents, category_id)
  select p_company, p_kind, r.name, coalesce(r.description, ''), coalesce(r.code, ''), coalesce(r.unit, ''), r.price_cents, c.id
  from pg_temp.import_rows r left join public.price_categories c
    on c.company_id = p_company and c.kind = p_kind and c.deleted_at is null and lower(c.name) = lower(r.category)
  where not exists (select 1 from public.price_items i
    where i.company_id = p_company and i.kind = p_kind and i.deleted_at is null and lower(i.name) = lower(r.name));
  get diagnostics v_added = row_count;
  insert into public.price_item_costs as k (price_item_id, company_id, cost_cents)
  select i.id, p_company, r.cost_cents from pg_temp.import_rows r join public.price_items i
    on i.company_id = p_company and i.kind = p_kind and i.deleted_at is null and lower(i.name) = lower(r.name)
  where r.cost_cents is not null
  on conflict (price_item_id) do update set cost_cents = excluded.cost_cents;
  drop table pg_temp.import_rows;
  return query select v_added, v_updated;
end $$;

-- The same function shows the new prices and writes them, so the two cannot differ. p_expected is the sum of the
-- old prices the person saw: a second press, or a price changed meanwhile, stops it.
create function public.change_prices(p_company uuid, p_kind public.item_kind, p_category uuid, p_percent numeric,
  p_round integer, p_expected bigint default null)
returns table (id uuid, name text, old_cents integer, new_cents integer) language plpgsql security invoker set search_path = '' as $$
declare
  v_sum bigint;
begin
  if p_percent not between -90 and 500 or p_round not in (1, 100, 500, 1000) then raise exception 'bad_percent'; end if;
  if p_expected is not null then
    perform 1 from public.price_items i where i.company_id = p_company and i.kind = p_kind and i.deleted_at is null
      and (p_category is null or i.category_id = p_category) for update;
    select coalesce(sum(i.price_cents), 0) into v_sum from public.price_items i
    where i.company_id = p_company and i.kind = p_kind and i.deleted_at is null and i.price_cents > 0
      and (p_category is null or i.category_id = p_category);
    if v_sum <> p_expected then raise exception 'prices_changed'; end if;
  end if;
  return query
  with next as (
    select i.id, i.name, i.price_cents as old_cents,
      least(round(i.price_cents * (100 + p_percent) / 100 / p_round) * p_round, 1000000000)::integer as new_cents
    from public.price_items i
    where i.company_id = p_company and i.kind = p_kind and i.deleted_at is null and i.price_cents > 0
      and (p_category is null or i.category_id = p_category)
  ), written as (
    update public.price_items i set price_cents = n.new_cents from next n
    where p_expected is not null and i.id = n.id and i.price_cents <> n.new_cents returning i.id
  )
  select n.id, n.name, n.old_cents, n.new_cents from next n order by lower(n.name);
end $$;
grant execute on function public.import_prices(uuid, public.item_kind, jsonb),
  public.change_prices(uuid, public.item_kind, uuid, numeric, integer, bigint) to authenticated;
