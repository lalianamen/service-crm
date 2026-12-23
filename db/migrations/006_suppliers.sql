-- Suppliers: what each of them charges for an item of the price list, and where the items of a job are picked up.
-- Purchase prices are for the owner and the office only, like every other cost.

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, id)
);
create unique index suppliers_name_idx on public.suppliers (company_id, lower(name)) where deleted_at is null;

create table public.price_item_suppliers (
  price_item_id uuid not null,
  supplier_id uuid not null,
  company_id uuid not null,
  cost_cents integer not null check (cost_cents between 0 and 1000000000),
  -- when this price was last told
  priced_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (price_item_id, supplier_id),
  foreign key (company_id, price_item_id) references public.price_items (company_id, id) on delete cascade,
  foreign key (company_id, supplier_id) references public.suppliers (company_id, id) on delete cascade
);
create index price_item_suppliers_supplier_idx on public.price_item_suppliers (company_id, supplier_id);

-- A copy of the name, like the other fields of a line: a job remembers where its things came from.
alter table public.line_items
  add column supplier text not null default '' check (length(supplier) <= 100),
  add column picked_at timestamptz;

create trigger suppliers_touch before update on public.suppliers for each row execute function private.touch_row();
create trigger price_item_suppliers_touch before update on public.price_item_suppliers for each row execute function private.touch_row();

alter table public.suppliers enable row level security;
alter table public.price_item_suppliers enable row level security;
grant select, insert, update on public.suppliers to authenticated;
grant select, insert, update, delete on public.price_item_suppliers to authenticated;
create policy "owner and office" on public.suppliers for all to authenticated
  using (company_id in (select private.my_company_ids('{owner,office}')))
  with check (company_id in (select private.my_company_ids('{owner,office}')));
create policy "owner and office" on public.price_item_suppliers for all to authenticated
  using (company_id in (select private.my_company_ids('{owner,office}')))
  with check (company_id in (select private.my_company_ids('{owner,office}')));

-- The cost of an item with suppliers is always the lowest of their prices, whoever writes it and how.
create function private.lowest_cost() returns trigger language plpgsql set search_path = '' as $$
begin
  new.cost_cents := coalesce((select min(s.cost_cents) from public.price_item_suppliers s where s.price_item_id = new.price_item_id), new.cost_cents);
  return new;
end $$;
create trigger price_item_costs_lowest before insert or update on public.price_item_costs
  for each row execute function private.lowest_cost();

create function private.supplier_price_changed() returns trigger language plpgsql set search_path = '' as $$
begin
  insert into public.price_item_costs as c (price_item_id, company_id, cost_cents)
  select s.price_item_id, s.company_id, min(s.cost_cents) from public.price_item_suppliers s
  where s.price_item_id = coalesce(new.price_item_id, old.price_item_id) group by 1, 2
  on conflict (price_item_id) do update set cost_cents = excluded.cost_cents where c.cost_cents <> excluded.cost_cents;
  return null;
end $$;
create trigger price_item_suppliers_changed after insert or update or delete on public.price_item_suppliers
  for each row execute function private.supplier_price_changed();

-- A supplier is known by the name: a new one is added, the same one in other letters is not doubled.
create function private.save_supplier_price(p_company uuid, p_item uuid, p_supplier text, p_cost integer) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
begin
  insert into public.suppliers (company_id, name) values (p_company, btrim(p_supplier))
  on conflict (company_id, lower(name)) where deleted_at is null do nothing returning id into v_id;
  if v_id is null then
    select s.id into v_id from public.suppliers s
    where s.company_id = p_company and s.deleted_at is null and lower(s.name) = lower(btrim(p_supplier));
  end if;
  insert into public.price_item_suppliers as s (price_item_id, supplier_id, company_id, cost_cents)
  values (p_item, v_id, p_company, p_cost)
  on conflict (price_item_id, supplier_id) do update set cost_cents = excluded.cost_cents, priced_at = now();
  return v_id;
end $$;
grant execute on function private.save_supplier_price(uuid, uuid, text, integer) to authenticated;

-- All suppliers of an item at once, from its form. An unchanged price keeps its date.
create function public.set_item_suppliers(p_company uuid, p_item uuid, p_rows jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_keep uuid[] := '{}';
  v_row record;
  v_same uuid;
begin
  for v_row in select distinct on (lower(btrim(x.name))) x.name, x.cost_cents
    from jsonb_to_recordset(p_rows) as x(name text, cost_cents integer) where btrim(x.name) <> '' order by lower(btrim(x.name)), x.cost_cents
  loop
    select s.supplier_id into v_same from public.price_item_suppliers s join public.suppliers n on n.id = s.supplier_id and n.deleted_at is null
    where s.company_id = p_company and s.price_item_id = p_item and s.cost_cents = v_row.cost_cents and lower(n.name) = lower(btrim(v_row.name));
    v_keep := v_keep || coalesce(v_same, private.save_supplier_price(p_company, p_item, v_row.name, v_row.cost_cents));
  end loop;
  delete from public.price_item_suppliers s where s.company_id = p_company and s.price_item_id = p_item and s.supplier_id <> all (v_keep);
end $$;

-- The person who drives to the suppliers marks what they took. A technician has no other right to change a line.
create function public.set_item_picked(p_item uuid, p_picked boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.line_items l set picked_at = case when p_picked then coalesce(l.picked_at, now()) end
  where l.id = p_item and l.deleted_at is null and l.parent_id is null and l.kind <> 'service'
    and exists (select 1 from public.jobs j where j.id = l.job_id and j.deleted_at is null)
    and (l.job_id in (select private.my_job_ids()) or l.company_id in (select private.my_company_ids('{owner,office}')));
  if not found then raise exception 'not_found'; end if;
end $$;
grant execute on function public.set_item_suppliers(uuid, uuid, jsonb), public.set_item_picked(uuid, boolean) to authenticated;

-- Functions of 004 and 005, which now know suppliers ----------------------------------------------------

-- as in 004, but a picked thing is not a change of the job
create or replace function private.log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c_hidden constant text[] := array['id', 'company_id', 'customer_id', 'user_id', 'created_at', 'updated_at',
    'created_by', 'search_text', 'value_normalized', 'match_key', 'request_id', 'deleted_at',
    'job_id', 'parent_id', 'price_item_id', 'category_id', 'position', 'last_used_at', 'number',
    'subtotal_cents', 'picked_at'];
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

create or replace function private.save_line_to_price(p_company uuid, p_line jsonb) returns uuid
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
  if v_cost is not null and v_kind <> 'service' and btrim(coalesce(p_line ->> 'supplier', '')) <> '' then
    perform private.save_supplier_price(p_company, v_id, p_line ->> 'supplier', v_cost);
  elsif v_cost is not null then
    insert into public.price_item_costs as c (price_item_id, company_id, cost_cents) values (v_id, p_company, v_cost)
    on conflict (price_item_id) do update set cost_cents = excluded.cost_cents where c.cost_cents <> excluded.cost_cents;
  end if;
  return v_id;
end $$;

create or replace function private.save_line(p_company uuid, p_job uuid, p_parent uuid, p_position integer, p_line jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := (p_line ->> 'id')::uuid;
  v_price_item uuid := (p_line ->> 'price_item_id')::uuid;
  v_cost integer := (p_line ->> 'cost_cents')::integer;
  v_supplier text := case when p_line ->> 'kind' = 'service' then '' else btrim(coalesce(p_line ->> 'supplier', '')) end;
begin
  if coalesce((p_line ->> 'save_to_price')::boolean, false) then
    v_price_item := private.save_line_to_price(p_company, p_line);
  end if;
  if v_id is null then
    insert into public.line_items (company_id, job_id, parent_id, kind, name, description, quantity, unit,
      price_cents, taxable, position, price_item_id, supplier)
    values (p_company, p_job, p_parent, (p_line ->> 'kind')::public.item_kind, btrim(p_line ->> 'name'),
      coalesce(p_line ->> 'description', ''), (p_line ->> 'quantity')::numeric, coalesce(p_line ->> 'unit', ''),
      (p_line ->> 'price_cents')::integer, coalesce((p_line ->> 'taxable')::boolean, false), p_position, v_price_item, v_supplier)
    returning id into v_id;
    update public.price_items set last_used_at = now() where id = v_price_item and company_id = p_company;
  else
    update public.line_items set name = btrim(p_line ->> 'name'), description = coalesce(p_line ->> 'description', ''),
      quantity = (p_line ->> 'quantity')::numeric, unit = coalesce(p_line ->> 'unit', ''),
      price_cents = (p_line ->> 'price_cents')::integer, taxable = coalesce((p_line ->> 'taxable')::boolean, false),
      position = p_position, price_item_id = v_price_item, supplier = v_supplier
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

create or replace function public.import_prices(p_company uuid, p_kind public.item_kind, p_rows jsonb)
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
  -- one item may stand in several rows, one for each supplier
  perform private.save_supplier_price(p_company, i.id, s.supplier, s.cost_cents)
  from (select distinct on (lower(btrim(x.name)), lower(btrim(x.supplier))) x.name, x.supplier, x.cost_cents
    from jsonb_to_recordset(p_rows) as x(n integer, name text, supplier text, cost_cents integer)
    where btrim(x.supplier) <> '' and x.cost_cents is not null and p_kind <> 'service'
    order by lower(btrim(x.name)), lower(btrim(x.supplier)), x.n desc) s
  join public.price_items i on i.company_id = p_company and i.kind = p_kind and i.deleted_at is null and lower(i.name) = lower(btrim(s.name));
  insert into public.price_item_costs as k (price_item_id, company_id, cost_cents)
  select i.id, p_company, r.cost_cents from pg_temp.import_rows r join public.price_items i
    on i.company_id = p_company and i.kind = p_kind and i.deleted_at is null and lower(i.name) = lower(r.name)
  where r.cost_cents is not null
  on conflict (price_item_id) do update set cost_cents = excluded.cost_cents;
  drop table pg_temp.import_rows;
  return query select v_added, v_updated;
end $$;

-- as in 005, with the tab of everything not finished yet
create or replace function public.list_jobs(p_company uuid, p_filter jsonb, p_limit integer, p_offset integer)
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
      when 'open' then j.status not in ('completed', 'canceled')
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
