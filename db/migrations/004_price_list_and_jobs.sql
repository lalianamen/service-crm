-- Stage 2: price list in three sections, jobs with line items, statuses.
-- Costs live in tables of their own: a technician has no right to them, so they cannot leak through a job.

create type public.item_kind as enum ('service', 'equipment', 'material');
create type public.job_status as enum ('unscheduled', 'scheduled', 'on_my_way', 'in_progress', 'completed', 'canceled');
create type public.discount_type as enum ('amount', 'percent');

create table public.document_counters (
  company_id uuid not null references public.companies (id) on delete cascade,
  kind text not null check (kind in ('job')),
  last_number integer not null default 0,
  primary key (company_id, kind)
);

create table public.price_categories (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  kind public.item_kind not null,
  name text not null check (length(btrim(name)) between 1 and 100),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, kind, id)
);
create unique index price_categories_name_idx on public.price_categories (company_id, kind, lower(name)) where deleted_at is null;

create table public.price_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  kind public.item_kind not null,
  category_id uuid,
  name text not null check (length(btrim(name)) between 1 and 300),
  description text not null default '',
  code text not null default '',
  unit text not null default '',
  price_cents integer check (price_cents between 0 and 1000000000),
  taxable boolean not null default false,
  favorite boolean not null default false,
  last_used_at timestamptz,
  request_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, id),
  unique (company_id, request_id),
  foreign key (company_id, kind, category_id) references public.price_categories (company_id, kind, id)
);
comment on column public.price_items.price_cents is 'null: the price is not set yet';
create index price_items_list_idx on public.price_items (company_id, kind, lower(name)) where deleted_at is null;

create table public.price_item_costs (
  price_item_id uuid primary key,
  company_id uuid not null,
  cost_cents integer not null check (cost_cents between 0 and 1000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (company_id, price_item_id) references public.price_items (company_id, id) on delete cascade
);

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  number integer not null,
  customer_id uuid not null,
  title text not null default '',
  work_mode public.work_mode not null default 'field',
  -- The place of this job. A copy: a later change of the customer's addresses does not rewrite old jobs.
  street text not null default '',
  unit text not null default '',
  city text not null default '',
  state text not null default '',
  zip text not null default '',
  address_note text not null default '',
  status public.job_status not null default 'unscheduled',
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  on_my_way_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  note text not null default '',
  discount_type public.discount_type not null default 'amount',
  discount_value integer not null default 0 check (discount_value >= 0),
  tax_rate numeric(6, 3) not null default 0 check (tax_rate between 0 and 100),
  subtotal_cents bigint not null default 0,
  discount_cents bigint not null default 0,
  tax_cents bigint not null default 0,
  total_cents bigint not null default 0,
  search_text text not null default '',
  request_id uuid,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, id),
  unique (company_id, number),
  unique (company_id, request_id),
  foreign key (company_id, customer_id) references public.customers (company_id, id),
  check (scheduled_end is null or scheduled_end >= scheduled_start),
  check ((status = 'completed') <= (completed_at is not null)),
  check (discount_type = 'amount' or discount_value <= 10000)
);
comment on column public.jobs.discount_value is 'Cents, or hundredths of a percent: 1000 is 10%';
create index jobs_list_idx on public.jobs (company_id, number desc) where deleted_at is null;
create index jobs_status_idx on public.jobs (company_id, status, number desc) where deleted_at is null;
create index jobs_customer_idx on public.jobs (company_id, customer_id, number desc);

create table public.job_assignees (
  job_id uuid not null,
  user_id uuid not null,
  company_id uuid not null,
  name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (job_id, user_id),
  foreign key (company_id, job_id) references public.jobs (company_id, id) on delete cascade,
  foreign key (company_id, user_id) references public.memberships (company_id, user_id) on delete cascade
);
create index job_assignees_user_idx on public.job_assignees (user_id) where deleted_at is null;

-- Name, description and price are copies: changing the price list does not change old jobs.
create table public.line_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  job_id uuid not null,
  parent_id uuid,
  kind public.item_kind not null,
  name text not null check (length(btrim(name)) between 1 and 300),
  description text not null default '',
  quantity numeric(12, 3) not null default 1 check (quantity > 0),
  unit text not null default '',
  price_cents integer not null default 0 check (price_cents between 0 and 1000000000),
  taxable boolean not null default false,
  position integer not null default 0,
  price_item_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, job_id, id),
  foreign key (company_id, job_id) references public.jobs (company_id, id) on delete cascade,
  foreign key (company_id, job_id, parent_id) references public.line_items (company_id, job_id, id) on delete cascade,
  foreign key (company_id, price_item_id) references public.price_items (company_id, id)
);
create index line_items_job_idx on public.line_items (company_id, job_id, position);

create table public.line_item_costs (
  line_item_id uuid primary key,
  company_id uuid not null,
  job_id uuid not null,
  cost_cents integer not null check (cost_cents between 0 and 1000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (company_id, job_id, line_item_id) references public.line_items (company_id, job_id, id) on delete cascade
);
create index line_item_costs_job_idx on public.line_item_costs (company_id, job_id);

create trigger price_categories_touch before update on public.price_categories for each row execute function private.touch_row();
create trigger price_items_touch before update on public.price_items for each row execute function private.touch_row();
create trigger price_item_costs_touch before update on public.price_item_costs for each row execute function private.touch_row();
create trigger jobs_touch before update on public.jobs for each row execute function private.touch_row();
create trigger job_assignees_touch before update on public.job_assignees for each row execute function private.touch_row();
create trigger line_items_touch before update on public.line_items for each row execute function private.touch_row();
create trigger line_item_costs_touch before update on public.line_item_costs for each row execute function private.touch_row();

create function private.fill_job() returns trigger language plpgsql set search_path = '' as $$
begin
  new.title := btrim(new.title);
  new.search_text := lower(concat_ws(' ', new.number, new.title, new.street, new.unit, new.city, new.zip));
  return new;
end $$;
create trigger jobs_fill before insert or update on public.jobs for each row execute function private.fill_job();

-- History: the same function as in 001, which now also knows jobs and their items -----------------

create or replace function private.log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c_hidden constant text[] := array['id', 'company_id', 'customer_id', 'user_id', 'created_at', 'updated_at',
    'created_by', 'search_text', 'value_normalized', 'match_key', 'request_id', 'deleted_at',
    'job_id', 'parent_id', 'price_item_id', 'category_id', 'position', 'last_used_at', 'number',
    'subtotal_cents'];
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
    where n.key <> all (c_hidden) and n.value not in ('null'::jsonb, '""'::jsonb, 'false'::jsonb, '0'::jsonb);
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
      'label', case when tg_argv[0] = 'job' and v_new ? 'number' then concat_ws(' ', '#' || (v_new ->> 'number'), v_new ->> 'title')
        else coalesce(v_new ->> 'value', v_new ->> 'street', v_new ->> 'display_name', v_new ->> 'name', '') end));
  return null;
end $$;

create trigger jobs_log after insert or update on public.jobs
  for each row execute function private.log_change('job', 'id', '');
create trigger line_items_log after insert or update on public.line_items
  for each row execute function private.log_change('job', 'job_id', 'item_');
create trigger job_assignees_log after insert or update on public.job_assignees
  for each row execute function private.log_change('job', 'job_id', 'assignee_');
create trigger price_items_log after insert or update on public.price_items
  for each row execute function private.log_change('price_item', 'id', '');

-- Access ---------------------------------------------------------------------------------------------

-- Jobs given to this person, while they still work in the company
create function private.my_job_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select a.job_id
  from public.job_assignees a
  join public.jobs j on j.id = a.job_id and j.deleted_at is null
  where a.user_id = (select private.user_id()) and a.deleted_at is null
    and a.company_id in (select private.my_company_ids())
$$;
grant execute on function private.my_job_ids() to authenticated;

alter table public.document_counters enable row level security;
alter table public.price_categories enable row level security;
alter table public.price_items enable row level security;
alter table public.price_item_costs enable row level security;
alter table public.jobs enable row level security;
alter table public.job_assignees enable row level security;
alter table public.line_items enable row level security;
alter table public.line_item_costs enable row level security;

-- document_counters: no grants, only private.next_number changes it
grant select, insert, update on public.price_categories, public.price_items, public.jobs, public.job_assignees,
  public.line_items to authenticated;
grant select, insert, update, delete on public.price_item_costs, public.line_item_costs to authenticated;

do $$
declare t text;
begin
  foreach t in array array['price_categories', 'price_items', 'price_item_costs', 'jobs', 'job_assignees', 'line_items', 'line_item_costs'] loop
    execute format('create policy "owner and office" on public.%I for all to authenticated
      using (company_id in (select private.my_company_ids(''{owner,office}'')))
      with check (company_id in (select private.my_company_ids(''{owner,office}'')))', t);
  end loop;
end $$;
create policy "technician reads own jobs" on public.jobs for select to authenticated
  using (id in (select private.my_job_ids()));
create policy "technician reads items of own jobs" on public.line_items for select to authenticated
  using (job_id in (select private.my_job_ids()));
create policy "technician reads own assignments" on public.job_assignees for select to authenticated
  using (user_id = (select private.user_id()) and job_id in (select private.my_job_ids()));

-- Actions --------------------------------------------------------------------------------------------

create function private.next_number(p_company uuid, p_kind text) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_number integer;
begin
  if not exists (select 1 from private.my_company_ids('{owner,office}') c(id) where c.id = p_company) then
    raise exception 'forbidden';
  end if;
  insert into public.document_counters as d (company_id, kind, last_number) values (p_company, p_kind, 1)
  on conflict (company_id, kind) do update set last_number = d.last_number + 1
  returning last_number into v_number;
  return v_number;
end $$;
grant execute on function private.next_number(uuid, text) to authenticated;

-- Puts a line of a job into its section of the price list and returns the item. A name already there is
-- updated, not doubled.
create function private.save_line_to_price(p_company uuid, p_line jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := (p_line ->> 'price_item_id')::uuid;
  v_kind public.item_kind := (p_line ->> 'kind')::public.item_kind;
  v_price integer := nullif((p_line ->> 'price_cents')::integer, 0);
  v_cost integer := (p_line ->> 'cost_cents')::integer;
begin
  if v_id is null then
    select i.id into v_id from public.price_items i
    where i.company_id = p_company and i.kind = v_kind and i.deleted_at is null
      and lower(i.name) = lower(btrim(p_line ->> 'name'))
    order by i.created_at limit 1;
  end if;
  if v_id is null then
    insert into public.price_items (company_id, kind, name, description, unit, price_cents, taxable)
    values (p_company, v_kind, btrim(p_line ->> 'name'), coalesce(p_line ->> 'description', ''),
      coalesce(p_line ->> 'unit', ''), v_price, coalesce((p_line ->> 'taxable')::boolean, false))
    returning id into v_id;
  else
    update public.price_items set price_cents = coalesce(v_price, price_cents)
    where id = v_id and company_id = p_company;
  end if;
  if v_cost is not null then
    insert into public.price_item_costs as c (price_item_id, company_id, cost_cents) values (v_id, p_company, v_cost)
    on conflict (price_item_id) do update set cost_cents = excluded.cost_cents where c.cost_cents <> excluded.cost_cents;
  end if;
  return v_id;
end $$;
grant execute on function private.save_line_to_price(uuid, jsonb) to authenticated;

create function private.save_line(p_company uuid, p_job uuid, p_parent uuid, p_position integer, p_line jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := (p_line ->> 'id')::uuid;
  v_price_item uuid := (p_line ->> 'price_item_id')::uuid;
  v_cost integer := (p_line ->> 'cost_cents')::integer;
begin
  if coalesce((p_line ->> 'save_to_price')::boolean, false) then
    v_price_item := private.save_line_to_price(p_company, p_line);
  end if;
  if v_id is null then
    insert into public.line_items (company_id, job_id, parent_id, kind, name, description, quantity, unit,
      price_cents, taxable, position, price_item_id)
    values (p_company, p_job, p_parent, (p_line ->> 'kind')::public.item_kind, btrim(p_line ->> 'name'),
      coalesce(p_line ->> 'description', ''), (p_line ->> 'quantity')::numeric, coalesce(p_line ->> 'unit', ''),
      (p_line ->> 'price_cents')::integer, coalesce((p_line ->> 'taxable')::boolean, false), p_position, v_price_item)
    returning id into v_id;
    update public.price_items set last_used_at = now() where id = v_price_item and company_id = p_company;
  else
    update public.line_items set name = btrim(p_line ->> 'name'), description = coalesce(p_line ->> 'description', ''),
      quantity = (p_line ->> 'quantity')::numeric, unit = coalesce(p_line ->> 'unit', ''),
      price_cents = (p_line ->> 'price_cents')::integer, taxable = coalesce((p_line ->> 'taxable')::boolean, false),
      position = p_position, price_item_id = v_price_item
    where id = v_id and company_id = p_company and job_id = p_job and deleted_at is null
      and parent_id is not distinct from p_parent;
    -- someone removed the line meanwhile: say so instead of saving a wrong total
    if not found then raise exception 'job_changed'; end if;
  end if;
  if v_cost is null then
    delete from public.line_item_costs where line_item_id = v_id and company_id = p_company;
  else
    insert into public.line_item_costs as c (line_item_id, company_id, job_id, cost_cents)
    values (v_id, p_company, p_job, v_cost)
    on conflict (line_item_id) do update set cost_cents = excluded.cost_cents where c.cost_cents <> excluded.cost_cents;
  end if;
  return v_id;
end $$;
grant execute on function private.save_line(uuid, uuid, uuid, integer, jsonb) to authenticated;

-- Saves the job with its items and people in one transaction, with the caller's rights.
-- The totals come from the server code, the only place that counts money.
create function public.save_job(p_company uuid, p_id uuid, p_request_id uuid, p_data jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := p_id;
  v_job public.jobs;
  v_customer public.customers;
  v_start timestamptz := (p_data ->> 'scheduled_start')::timestamptz;
  v_end timestamptz := (p_data ->> 'scheduled_end')::timestamptz;
  v_completed timestamptz := (p_data ->> 'completed_at')::timestamptz;
  v_keep uuid[];
  v_line jsonb;
  v_child jsonb;
  v_line_id uuid;
  v_position integer := 0;
begin
  if v_id is null then
    select j.id into v_id from public.jobs j where j.company_id = p_company and j.request_id = p_request_id;
    if v_id is not null then return v_id; end if;
  else
    select j.* into v_job from public.jobs j
    where j.id = v_id and j.company_id = p_company and j.deleted_at is null for update;
    if v_job.id is null then raise exception 'not_found'; end if;
    -- the site keeps milliseconds
    if date_trunc('milliseconds', v_job.updated_at) is distinct from (p_data ->> 'updated_at')::timestamptz then raise exception 'job_changed'; end if;
  end if;

  select c.* into v_customer from public.customers c
  where c.id = (p_data ->> 'customer_id')::uuid and c.company_id = p_company and c.deleted_at is null;
  if v_customer.id is null then
    -- the customer of an old job may be deleted; the job can still be corrected
    if v_job.customer_id is distinct from (p_data ->> 'customer_id')::uuid then raise exception 'not_found'; end if;
  elsif v_customer.do_not_service and v_job.customer_id is distinct from v_customer.id then
    raise exception 'do_not_service';
  end if;

  if v_id is null then
    insert into public.jobs (company_id, number, customer_id, title, work_mode, street, unit, city, state, zip, address_note,
      status, scheduled_start, scheduled_end, completed_at, note, discount_type, discount_value, tax_rate,
      subtotal_cents, discount_cents, tax_cents, total_cents, request_id, created_by)
    values (p_company, private.next_number(p_company, 'job'), v_customer.id, coalesce(p_data ->> 'title', ''),
      (p_data ->> 'work_mode')::public.work_mode, coalesce(p_data ->> 'street', ''), coalesce(p_data ->> 'unit', ''),
      coalesce(p_data ->> 'city', ''), coalesce(p_data ->> 'state', ''), coalesce(p_data ->> 'zip', ''),
      coalesce(p_data ->> 'address_note', ''),
      (case when v_completed is not null then 'completed' when v_start is not null then 'scheduled' else 'unscheduled' end)::public.job_status,
      v_start, v_end, v_completed, coalesce(p_data ->> 'note', ''),
      (p_data ->> 'discount_type')::public.discount_type, (p_data ->> 'discount_value')::integer, (p_data ->> 'tax_rate')::numeric,
      (p_data ->> 'subtotal_cents')::bigint, (p_data ->> 'discount_cents')::bigint, (p_data ->> 'tax_cents')::bigint,
      (p_data ->> 'total_cents')::bigint, p_request_id, private.user_id())
    on conflict (company_id, request_id) do nothing
    returning id into v_id;
    if v_id is null then
      select j.id into v_id from public.jobs j where j.company_id = p_company and j.request_id = p_request_id;
      return v_id;
    end if;
    -- A homeowner's first job gives them an address. A business does its jobs at other places, those stay in the jobs.
    if v_customer.type = 'homeowner' and coalesce(p_data ->> 'street', '') <> ''
       and not exists (select 1 from public.addresses a where a.customer_id = v_customer.id and a.deleted_at is null) then
      insert into public.addresses (company_id, customer_id, street, unit, city, state, zip, note)
      values (p_company, v_customer.id, p_data ->> 'street', coalesce(p_data ->> 'unit', ''), coalesce(p_data ->> 'city', ''),
        coalesce(p_data ->> 'state', ''), coalesce(p_data ->> 'zip', ''), coalesce(p_data ->> 'address_note', ''));
    end if;
  else
    update public.jobs set customer_id = (p_data ->> 'customer_id')::uuid, title = coalesce(p_data ->> 'title', ''),
      work_mode = (p_data ->> 'work_mode')::public.work_mode, street = coalesce(p_data ->> 'street', ''),
      unit = coalesce(p_data ->> 'unit', ''), city = coalesce(p_data ->> 'city', ''), state = coalesce(p_data ->> 'state', ''),
      zip = coalesce(p_data ->> 'zip', ''), address_note = coalesce(p_data ->> 'address_note', ''),
      scheduled_start = v_start, scheduled_end = v_end,
      status = (case when status = 'unscheduled' and v_start is not null then 'scheduled'
        when status = 'scheduled' and v_start is null then 'unscheduled' else status::text end)::public.job_status,
      completed_at = case when status = 'completed' then coalesce(v_completed, completed_at) else completed_at end,
      note = coalesce(p_data ->> 'note', ''), discount_type = (p_data ->> 'discount_type')::public.discount_type,
      discount_value = (p_data ->> 'discount_value')::integer, tax_rate = (p_data ->> 'tax_rate')::numeric,
      subtotal_cents = (p_data ->> 'subtotal_cents')::bigint, discount_cents = (p_data ->> 'discount_cents')::bigint,
      tax_cents = (p_data ->> 'tax_cents')::bigint, total_cents = (p_data ->> 'total_cents')::bigint
    where id = v_id;
  end if;

  -- people: listed ones stay, the rest are taken off
  update public.job_assignees set deleted_at = now()
  where job_id = v_id and company_id = p_company and deleted_at is null
    and user_id <> all (select value::uuid from jsonb_array_elements_text(coalesce(p_data -> 'assignees', '[]')));
  insert into public.job_assignees as a (job_id, user_id, company_id, name)
  select v_id, m.user_id, p_company, coalesce(nullif(m.display_name, ''), m.email)
  from public.memberships m
  where m.company_id = p_company and m.deleted_at is null
    and m.user_id in (select value::uuid from jsonb_array_elements_text(coalesce(p_data -> 'assignees', '[]')))
  on conflict (job_id, user_id) do update set deleted_at = null where a.deleted_at is not null;

  select coalesce(array_agg((x ->> 'id')::uuid) filter (where x ->> 'id' is not null), '{}') into v_keep from (
    select i as x from jsonb_array_elements(coalesce(p_data -> 'items', '[]')) i
    union all
    select c from jsonb_array_elements(coalesce(p_data -> 'items', '[]')) i, jsonb_array_elements(coalesce(i -> 'children', '[]')) c
  ) s;
  update public.line_items set deleted_at = now()
  where job_id = v_id and company_id = p_company and deleted_at is null and id <> all (v_keep);
  for v_line in select * from jsonb_array_elements(coalesce(p_data -> 'items', '[]')) loop
    v_position := v_position + 1;
    v_line_id := private.save_line(p_company, v_id, null, v_position, v_line);
    for v_child in select * from jsonb_array_elements(coalesce(v_line -> 'children', '[]')) loop
      v_position := v_position + 1;
      perform private.save_line(p_company, v_id, v_line_id, v_position, v_child);
    end loop;
  end loop;
  return v_id;
end $$;

-- One step of a job: to a status, or back with p_status null. The owner, the office and the assigned person may do it;
-- only the owner and the office cancel.
create function public.set_job_status(p_job uuid, p_status public.job_status, p_at timestamptz default now())
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_job public.jobs;
  v_manager boolean;
  v_at timestamptz := coalesce(p_at, now());
begin
  select j.* into v_job from public.jobs j where j.id = p_job and j.deleted_at is null for update;
  v_manager := exists (select 1 from private.my_company_ids('{owner,office}') c(id) where c.id = v_job.company_id);
  if v_job.id is null or not (v_manager or p_job in (select private.my_job_ids())) then raise exception 'not_found'; end if;
  if v_at > now() + interval '5 minutes' or v_at < '2000-01-01' then raise exception 'bad_date'; end if;

  if p_status is null then
    -- back: drop the last step, the status follows from what is left
    if v_job.status = 'canceled' then
      if not v_manager then raise exception 'forbidden'; end if;
    elsif v_job.status = 'completed' then v_job.completed_at := null;
    elsif v_job.status = 'in_progress' then v_job.started_at := null;
    elsif v_job.status = 'on_my_way' then v_job.on_my_way_at := null;
    else raise exception 'bad_step';
    end if;
    update public.jobs set completed_at = v_job.completed_at, started_at = v_job.started_at, on_my_way_at = v_job.on_my_way_at,
      status = (case when v_job.completed_at is not null then 'completed' when v_job.started_at is not null then 'in_progress'
        when v_job.on_my_way_at is not null then 'on_my_way' when scheduled_start is not null then 'scheduled'
        else 'unscheduled' end)::public.job_status
    where id = p_job;
    return;
  end if;

  if p_status = v_job.status then return; end if; -- a repeated tap
  if v_job.status in ('completed', 'canceled') and p_status <> 'canceled' then raise exception 'bad_step'; end if;
  if p_status = 'canceled' then
    if not v_manager then raise exception 'forbidden'; end if;
    update public.jobs set status = 'canceled' where id = p_job;
  elsif p_status = 'on_my_way' and v_job.status <> 'in_progress' then
    update public.jobs set status = p_status, on_my_way_at = v_at where id = p_job;
  elsif p_status = 'in_progress' then
    update public.jobs set status = p_status, started_at = v_at where id = p_job;
  elsif p_status = 'completed' then
    update public.jobs set status = p_status, completed_at = v_at where id = p_job;
  else
    raise exception 'bad_step';
  end if;
end $$;

-- What an assigned person needs to know about the customer: the name and the phones, nothing else
create function public.job_customer(p_job uuid) returns table (name text, phones text[])
language sql stable security definer set search_path = '' as $$
  select c.display_name, array(select k.value from public.customer_contacts k
    where k.customer_id = c.id and k.type = 'phone' and k.deleted_at is null order by k.is_primary desc, k.created_at)
  from public.jobs j join public.customers c on c.id = j.customer_id
  where j.id = p_job and (j.id in (select private.my_job_ids())
    or j.company_id in (select private.my_company_ids('{owner,office}')))
$$;

create function public.my_jobs(p_company uuid) returns table (id uuid, number integer, title text, status public.job_status,
  scheduled_start timestamptz, completed_at timestamptz, customer text, address text)
language sql stable security definer set search_path = '' as $$
  select j.id, j.number, j.title, j.status, j.scheduled_start, j.completed_at, c.display_name,
    concat_ws(', ', nullif(j.street, ''), nullif(j.unit, ''), nullif(j.city, ''))
  from public.jobs j join public.customers c on c.id = j.customer_id
  where j.company_id = p_company and j.id in (select private.my_job_ids()) and j.status <> 'canceled'
  order by j.status = 'completed', j.scheduled_start nulls last, j.number desc limit 100
$$;

create function public.list_jobs(p_company uuid, p_query text default '', p_tab text default 'all',
  p_customer uuid default null, p_limit integer default 25, p_offset integer default 0)
returns table (id uuid, number integer, title text, status public.job_status, customer_id uuid, customer text, address text,
  created_at timestamptz, scheduled_start timestamptz, completed_at timestamptz, deleted_at timestamptz, total_cents bigint,
  assignees text, total bigint)
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_patterns text[];
begin
  select coalesce(array_agg('%' || regexp_replace(w, '([\\%_])', '\\\1', 'g') || '%'), '{}') into v_patterns
  from regexp_split_to_table(lower(btrim(replace(coalesce(p_query, ''), '#', ''))), '\s+') w where w <> '';
  return query
  select j.id, j.number, j.title, j.status, j.customer_id, c.display_name,
    concat_ws(', ', nullif(j.street, ''), nullif(j.unit, ''), nullif(j.city, '')),
    j.created_at, j.scheduled_start, j.completed_at, j.deleted_at, j.total_cents,
    (select string_agg(a.name, ', ' order by a.name) from public.job_assignees a where a.job_id = j.id and a.deleted_at is null),
    count(*) over ()
  from public.jobs j join public.customers c on c.id = j.customer_id
  where j.company_id = p_company
    and (j.deleted_at is not null) = (p_tab = 'deleted')
    and (p_customer is null or j.customer_id = p_customer)
    and case p_tab
      when 'unscheduled' then j.status = 'unscheduled'
      when 'scheduled' then j.status = 'scheduled'
      when 'active' then j.status in ('on_my_way', 'in_progress')
      when 'completed' then j.status = 'completed'
      when 'canceled' then j.status = 'canceled'
      else true end
    and (cardinality(v_patterns) = 0 or (j.search_text || ' ' || c.search_text) like all (v_patterns))
  order by j.number desc
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end $$;

grant execute on function public.save_job(uuid, uuid, uuid, jsonb), public.set_job_status(uuid, public.job_status, timestamptz),
  public.job_customer(uuid), public.my_jobs(uuid), public.list_jobs(uuid, text, text, uuid, integer, integer) to authenticated;

-- Starting categories of the industry; the owner renames or removes them -----------------------------------

create function private.add_preset_categories() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.industry = 'hvac' then
    insert into public.price_categories (company_id, kind, name, position)
    select new.id, 'service', n.name, n.position
    from unnest(array['Furnace', 'Air Conditioner', 'Wall Heater', 'Mini Split', 'Evaporator Coil', 'Duct', 'Sheet Metal',
      'Packaged Unit', 'Installation', 'Relocation', 'Warranty']) with ordinality n(name, position);
  end if;
  return null;
end $$;
create trigger companies_presets after insert on public.companies for each row execute function private.add_preset_categories();
insert into public.price_categories (company_id, kind, name, position)
select c.id, 'service', n.name, n.position
from public.companies c, unnest(array['Furnace', 'Air Conditioner', 'Wall Heater', 'Mini Split', 'Evaporator Coil', 'Duct',
  'Sheet Metal', 'Packaged Unit', 'Installation', 'Relocation', 'Warranty']) with ordinality n(name, position)
where c.industry = 'hvac' and c.deleted_at is null;
