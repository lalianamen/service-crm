-- Stages 3 and 4: invoices, payments, estimates, and the frozen copies that customers receive.

alter table public.document_counters drop constraint document_counters_kind_check;
alter table public.document_counters add check (kind in ('job', 'invoice', 'estimate'));

-- A logo is never changed, a new one takes its place: a document sent before keeps the old one.
create table public.company_logos (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  png bytea not null check (length(png) between 50 and 307200 and substring(png from 1 for 8) = '\x89504e470d0a1a0a'),
  created_at timestamptz not null default now(),
  unique (company_id, id)
);
alter table public.companies add column logo_id uuid;
-- From this sum on the owner is reminded about the contractor license, and about large deposits. 0 turns the reminders off.
alter table public.companies add column warn_limit_cents bigint not null default 100000 check (warn_limit_cents between 0 and 100000000000);
alter table public.companies add foreign key (id, logo_id) references public.company_logos (company_id, id);

-- The invoice of a job. The issuer is the company whose name, logo and numbers it carries: one of the person's own companies.
-- The money belongs to company_id, where the work was done.
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  issuer_id uuid not null references public.companies (id),
  number integer not null check (number > 0),
  job_id uuid not null,
  status text not null default 'draft' check (status in ('draft', 'sent', 'void')),
  invoice_date date not null,
  due_date date not null check (due_date >= invoice_date),
  message text not null default '',
  created_by uuid default private.user_id() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, id),
  unique (issuer_id, number),
  foreign key (company_id, job_id) references public.jobs (company_id, id) on delete cascade
);
-- one invoice in force for a job
create unique index invoices_job_idx on public.invoices (job_id) where status <> 'void';
create index invoices_list_idx on public.invoices (company_id, number desc);

-- Numbers of cards and accounts are never stored, only how the money came.
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  job_id uuid not null,
  kind text not null check (kind in ('payment', 'deposit', 'refund')),
  method text not null check (method in ('cash', 'check', 'zelle', 'card', 'transfer', 'other')),
  amount_cents bigint not null check (amount_cents between 1 and 100000000000),
  paid_on date not null,
  check_number text not null default '' check (length(check_number) <= 30),
  note text not null default '' check (length(note) <= 1000),
  refund_of uuid,
  request_id uuid,
  created_by uuid default private.user_id() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, id),
  unique (company_id, request_id),
  check ((kind = 'refund') = (refund_of is not null)),
  foreign key (company_id, job_id) references public.jobs (company_id, id) on delete cascade,
  foreign key (company_id, refund_of) references public.payments (company_id, id)
);
create index payments_job_idx on public.payments (job_id) where deleted_at is null;
create index payments_date_idx on public.payments (company_id, paid_on) where deleted_at is null;

create table public.estimates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  issuer_id uuid not null references public.companies (id),
  number integer not null check (number > 0),
  customer_id uuid not null,
  title text not null default '',
  street text not null default '',
  unit text not null default '',
  city text not null default '',
  state text not null default '',
  zip text not null default '',
  address_note text not null default '',
  valid_until date not null,
  message text not null default '',
  note text not null default '',
  outcome text not null default 'open' check (outcome in ('open', 'won', 'lost')),
  search_text text not null default '',
  request_id uuid,
  created_by uuid default private.user_id() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, id),
  unique (company_id, request_id),
  unique (issuer_id, number),
  foreign key (company_id, customer_id) references public.customers (company_id, id)
);
create index estimates_list_idx on public.estimates (company_id, number desc);
create index estimates_customer_idx on public.estimates (company_id, customer_id);

create table public.estimate_options (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  estimate_id uuid not null,
  name text not null default '' check (length(name) <= 200),
  position integer not null default 0,
  status text not null default 'draft' check (status in ('draft', 'sent', 'approved', 'declined')),
  -- Lines like those of a template, with costs. Only the owner and the office read them.
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array'),
  discount_type public.discount_type not null default 'amount',
  discount_value integer not null default 0 check (discount_value >= 0),
  tax_rate numeric(6, 3) not null default 0 check (tax_rate between 0 and 100),
  subtotal_cents bigint not null default 0,
  discount_cents bigint not null default 0,
  tax_cents bigint not null default 0,
  total_cents bigint not null default 0,
  answered_at timestamptz,
  -- the name the customer typed, or the person of the company who noted the answer
  answered_name text not null default '',
  answered_by text check (answered_by in ('customer', 'user')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, id),
  foreign key (company_id, estimate_id) references public.estimates (company_id, id) on delete cascade
);
create index estimate_options_idx on public.estimate_options (company_id, estimate_id, position);

alter table public.jobs add column estimate_option_id uuid;
alter table public.jobs add foreign key (company_id, estimate_option_id) references public.estimate_options (company_id, id);
create unique index jobs_estimate_option_idx on public.jobs (estimate_option_id);

-- What a customer received, exactly as it was. Nothing here can be changed.
create table public.document_revisions (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  invoice_id uuid,
  estimate_id uuid,
  version integer not null,
  snapshot jsonb not null,
  created_by uuid default private.user_id() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(invoice_id, estimate_id) = 1),
  unique (invoice_id, version),
  unique (estimate_id, version),
  foreign key (company_id, invoice_id) references public.invoices (company_id, id) on delete cascade,
  foreign key (company_id, estimate_id) references public.estimates (company_id, id) on delete cascade
);

-- Links for people without an account. The token itself is shown once and never stored.
create table public.document_links (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  invoice_id uuid,
  estimate_id uuid,
  token_hash text not null unique check (length(token_hash) = 64),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (num_nonnulls(invoice_id, estimate_id) = 1),
  foreign key (company_id, invoice_id) references public.invoices (company_id, id) on delete cascade,
  foreign key (company_id, estimate_id) references public.estimates (company_id, id) on delete cascade
);
create index document_links_invoice_idx on public.document_links (invoice_id);
create index document_links_estimate_idx on public.document_links (estimate_id);

-- Rules of the rows ------------------------------------------------------------------------------------

create trigger invoices_touch before update on public.invoices for each row execute function private.touch_row();
create trigger payments_touch before update on public.payments for each row execute function private.touch_row();
create trigger estimates_touch before update on public.estimates for each row execute function private.touch_row();
create trigger estimate_options_touch before update on public.estimate_options for each row execute function private.touch_row();

create function private.check_payment() returns trigger language plpgsql set search_path = '' as $$
declare
  v_original public.payments;
  v_refunded bigint;
begin
  if new.paid_on > (now() + interval '1 day')::date or new.paid_on < '2000-01-01' then raise exception 'bad_date'; end if;
  if tg_op = 'UPDATE' then
    if new.deleted_at is not null and exists (select 1 from public.payments r where r.refund_of = new.id and r.deleted_at is null) then
      raise exception 'has_refund';
    end if;
  end if;
  if new.refund_of is not null and new.deleted_at is null then
    -- the lock makes two refunds at once wait for each other
    select * into v_original from public.payments p where p.id = new.refund_of and p.company_id = new.company_id for update;
    if v_original.id is null or v_original.job_id <> new.job_id or v_original.kind = 'refund' or v_original.deleted_at is not null then
      raise exception 'not_found';
    end if;
    select coalesce(sum(r.amount_cents), 0) into v_refunded from public.payments r
    where r.refund_of = new.refund_of and r.deleted_at is null and r.id <> new.id;
    if v_refunded + new.amount_cents > v_original.amount_cents then raise exception 'refund_too_big'; end if;
  end if;
  return new;
end $$;
create trigger payments_check before insert or update on public.payments for each row execute function private.check_payment();

create function private.fill_estimate() returns trigger language plpgsql set search_path = '' as $$
begin
  new.title := btrim(new.title);
  new.search_text := lower(concat_ws(' ', new.number, new.title, new.street, new.unit, new.city, new.zip));
  return new;
end $$;
create trigger estimates_fill before insert or update on public.estimates for each row execute function private.fill_estimate();

-- as in 006, for the new tables too
create or replace function private.log_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  c_hidden constant text[] := array['id', 'company_id', 'customer_id', 'user_id', 'created_at', 'updated_at',
    'created_by', 'search_text', 'value_normalized', 'match_key', 'request_id', 'deleted_at',
    'job_id', 'parent_id', 'price_item_id', 'category_id', 'position', 'last_used_at', 'number',
    'subtotal_cents', 'picked_at', 'items', 'logo_id', 'invoice_id', 'job_id', 'refund_of', 'answered_at', 'issuer_id', 'position', 'discount_value', 'discount_type', 'tax_rate'];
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
      'label', case when tg_argv[0] in ('job', 'estimate') and v_new ? 'number' then concat_ws(' ', '#' || (v_new ->> 'number'), v_new ->> 'title')
        else coalesce(v_new ->> 'value', v_new ->> 'street', v_new ->> 'display_name', v_new ->> 'name', '') end));
  return null;
end $$;

create trigger invoices_log after insert or update on public.invoices
  for each row execute function private.log_change('job', 'job_id', 'invoice_');
create trigger payments_log after insert or update on public.payments
  for each row execute function private.log_change('job', 'job_id', 'payment_');
create trigger estimates_log after insert or update on public.estimates
  for each row execute function private.log_change('estimate', 'id', '');
create trigger estimate_options_log after insert or update on public.estimate_options
  for each row execute function private.log_change('estimate', 'estimate_id', 'option_');

-- Access -----------------------------------------------------------------------------------------------

do $$
declare t text;
begin
  foreach t in array array['company_logos', 'invoices', 'payments', 'estimates', 'estimate_options', 'document_revisions', 'document_links'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "owner and office" on public.%I for all to authenticated
      using (company_id in (select private.my_company_ids(''{owner,office}'')))
      with check (company_id in (select private.my_company_ids(''{owner,office}'')))', t);
  end loop;
end $$;
grant select, insert on public.company_logos, public.document_revisions to authenticated;
grant select, insert, update on public.invoices, public.payments, public.estimates, public.estimate_options to authenticated;
grant select, insert on public.document_links to authenticated;
grant update (revoked_at) on public.document_links to authenticated;
grant update (logo_id, warn_limit_cents) on public.companies to authenticated;

-- a document may carry only a company where the person is the owner or the office
create function private.check_issuer() returns trigger language plpgsql set search_path = '' as $$
begin
  if (tg_op = 'INSERT' or new.issuer_id <> old.issuer_id) and new.issuer_id not in (select private.my_company_ids('{owner,office}')) then
    raise exception 'forbidden';
  end if;
  return new;
end $$;
create trigger invoices_issuer before insert or update on public.invoices for each row execute function private.check_issuer();
create trigger estimates_issuer before insert or update on public.estimates for each row execute function private.check_issuer();

-- Money of a job. Statuses are counted, never typed.
create view public.job_money with (security_invoker = true) as
select j.id as job_id, j.company_id, j.total_cents, i.id as invoice_id, i.number as invoice_number, i.status as invoice_status, i.due_date,
  p.paid_cents, p.refunded_cents,
  greatest(j.total_cents - p.paid_cents + p.refunded_cents, 0) as balance_cents,
  greatest(p.paid_cents - p.refunded_cents - j.total_cents, 0) as overpaid_cents,
  case
    when j.total_cents - p.paid_cents + p.refunded_cents <= 0 and (i.id is not null or p.paid_cents > 0) then 'paid'
    when i.id is null then 'not_invoiced'
    when i.due_date < (now() at time zone c.timezone)::date then 'overdue'
    when p.paid_cents > p.refunded_cents then 'partial'
    else 'unpaid'
  end as pay_status
from public.jobs j
join public.companies c on c.id = j.company_id
left join public.invoices i on i.job_id = j.id and i.status <> 'void'
cross join lateral (
  select coalesce(sum(x.amount_cents) filter (where x.kind <> 'refund'), 0)::bigint as paid_cents,
    coalesce(sum(x.amount_cents) filter (where x.kind = 'refund'), 0)::bigint as refunded_cents
  from public.payments x where x.job_id = j.id and x.deleted_at is null
) p;
grant select on public.job_money to authenticated;

-- as in 006, with the state of payment
drop function public.list_jobs(uuid, jsonb, integer, integer);
create function public.list_jobs(p_company uuid, p_filter jsonb, p_limit integer, p_offset integer)
returns table (id uuid, number integer, title text, status public.job_status, customer_id uuid, customer text, address text,
  created_at timestamptz, scheduled_start timestamptz, completed_at timestamptz, deleted_at timestamptz, total_cents bigint,
  assignees text, callback boolean, source text, job_type text, tags text[], total bigint, sum_cents bigint,
  pay_status text, balance_cents bigint)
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
    j.callback_of is not null, j.source, j.job_type, j.tags, count(*) over (), (sum(j.total_cents) over ())::bigint,
    m.pay_status, m.balance_cents
  from public.jobs j join public.customers c on c.id = j.customer_id join public.job_money m on m.job_id = j.id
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
    and (p_filter ->> 'pay' is null or case p_filter ->> 'pay'
      when 'debt' then m.pay_status in ('unpaid', 'partial', 'overdue') else m.pay_status = p_filter ->> 'pay' end)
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
grant execute on function public.list_jobs(uuid, jsonb, integer, integer) to authenticated;

create function private.patterns(p_text text) returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg('%' || regexp_replace(w, '([\\%_])', '\\\1', 'g') || '%'), '{}')
  from regexp_split_to_table(lower(btrim(replace(coalesce(p_text, ''), '#', ''))), '\s+') w where w <> ''
$$;
grant execute on function private.patterns(text) to authenticated;

create function public.list_invoices(p_company uuid, p_filter jsonb, p_limit integer, p_offset integer)
returns table (id uuid, number integer, issuer text, status text, invoice_date date, due_date date, job_id uuid, job_number integer, title text,
  customer_id uuid, customer text, total_cents bigint, paid_cents bigint, balance_cents bigint, pay_status text,
  total bigint, sum_cents bigint, sum_balance_cents bigint)
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_patterns text[] := private.patterns(p_filter ->> 'q');
  v_tab text := coalesce(p_filter ->> 'tab', 'all');
begin
  return query
  select i.id, i.number, n.name, i.status, i.invoice_date, i.due_date, j.id, j.number, j.title, c.id, c.display_name,
    j.total_cents, m.paid_cents - m.refunded_cents, case when i.status = 'void' then 0 else m.balance_cents end,
    case when i.status = 'void' then 'void' else m.pay_status end,
    count(*) over (), (sum(j.total_cents) over ())::bigint, (sum(case when i.status = 'void' then 0 else m.balance_cents end) over ())::bigint
  from public.invoices i
  join public.jobs j on j.id = i.job_id and j.deleted_at is null
  join public.customers c on c.id = j.customer_id
  join public.companies n on n.id = i.issuer_id
  join public.job_money m on m.job_id = j.id
  where i.company_id = p_company
    and (p_filter ->> 'customer' is null or c.id = (p_filter ->> 'customer')::uuid)
    and case v_tab
      when 'open' then i.status <> 'void' and m.pay_status <> 'paid'
      when 'overdue' then i.status <> 'void' and m.pay_status = 'overdue'
      when 'closed' then i.status <> 'void' and m.pay_status = 'paid'
      when 'draft' then i.status = 'draft'
      when 'void' then i.status = 'void'
      else i.status <> 'void' end
    and (p_filter ->> 'from' is null or i.invoice_date >= (p_filter ->> 'from')::date)
    and (p_filter ->> 'to' is null or i.invoice_date <= (p_filter ->> 'to')::date)
    and (cardinality(v_patterns) = 0 or (i.number || ' ' || j.search_text || ' ' || c.search_text) like all (v_patterns))
  order by i.invoice_date desc, i.number desc
  limit least(greatest(p_limit, 1), 10000) offset greatest(p_offset, 0);
end $$;

create function public.list_estimates(p_company uuid, p_filter jsonb, p_limit integer, p_offset integer)
returns table (id uuid, number integer, title text, outcome text, valid_until date, created_at timestamptz, customer_id uuid, customer text,
  address text, options integer, sent boolean, low_cents bigint, high_cents bigint, job_id uuid, deleted_at timestamptz,
  total bigint, sum_cents bigint)
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_patterns text[] := private.patterns(p_filter ->> 'q');
  v_tab text := coalesce(p_filter ->> 'tab', 'all');
begin
  return query
  select e.id, e.number, e.title, e.outcome, e.valid_until, e.created_at, c.id, c.display_name,
    concat_ws(', ', nullif(e.street, ''), nullif(e.unit, ''), nullif(e.city, '')),
    o.options, o.sent, o.low, o.high, o.job, e.deleted_at, count(*) over (), (sum(o.high) over ())::bigint
  from public.estimates e
  join public.customers c on c.id = e.customer_id
  cross join lateral (
    select count(*)::integer as options, bool_or(x.status <> 'draft') as sent,
      -- a won estimate is worth what was approved
      coalesce(min(x.total_cents) filter (where e.outcome <> 'won' or x.status = 'approved'), 0) as low,
      coalesce(max(x.total_cents) filter (where e.outcome <> 'won' or x.status = 'approved'), 0) as high,
      (select j.id from public.jobs j join public.estimate_options y on y.id = j.estimate_option_id where y.estimate_id = e.id limit 1) as job
    from public.estimate_options x where x.estimate_id = e.id and x.deleted_at is null
  ) o
  where e.company_id = p_company
    and (e.deleted_at is not null) = (v_tab = 'deleted')
    and (p_filter ->> 'customer' is null or c.id = (p_filter ->> 'customer')::uuid)
    and case when v_tab in ('open', 'won', 'lost') then e.outcome = v_tab when v_tab = 'closed' then e.outcome <> 'open' else true end
    and (p_filter ->> 'from' is null or e.created_at >= (p_filter ->> 'from')::timestamptz)
    and (p_filter ->> 'to' is null or e.created_at < (p_filter ->> 'to')::timestamptz)
    and (cardinality(v_patterns) = 0 or (e.search_text || ' ' || c.search_text) like all (v_patterns))
  order by e.number desc, e.id
  limit least(greatest(p_limit, 1), 10000) offset greatest(p_offset, 0);
end $$;

-- Sending ----------------------------------------------------------------------------------------------

-- Freezes the document as it is now. The same content keeps its version. With a token hash it also opens a link.
create function public.freeze_document(p_company uuid, p_kind text, p_id uuid, p_snapshot jsonb, p_token_hash text, p_expires timestamptz)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  v_invoice uuid := case when p_kind = 'invoice' then p_id end;
  v_estimate uuid := case when p_kind = 'estimate' then p_id end;
  v_last public.document_revisions;
begin
  if p_kind = 'invoice' then perform 1 from public.invoices i where i.company_id = p_company and i.id = p_id and i.status <> 'void' for update;
  else perform 1 from public.estimates e where e.company_id = p_company and e.id = p_id and e.deleted_at is null for update; end if;
  if not found then raise exception 'not_found'; end if;
  select * into v_last from public.document_revisions r where r.company_id = p_company and (r.invoice_id = v_invoice or r.estimate_id = v_estimate)
  order by r.version desc limit 1;
  if v_last.id is null or v_last.snapshot <> p_snapshot then
    insert into public.document_revisions (company_id, invoice_id, estimate_id, version, snapshot)
    values (p_company, v_invoice, v_estimate, coalesce(v_last.version, 0) + 1, p_snapshot) returning * into v_last;
  end if;
  if p_token_hash is not null then
    insert into public.document_links (company_id, invoice_id, estimate_id, token_hash, expires_at)
    values (p_company, v_invoice, v_estimate, p_token_hash, p_expires);
  end if;
  return v_last.version;
end $$;

-- After it really went out: the status, and a line of history that says how and to whom.
create function public.mark_sent(p_company uuid, p_kind text, p_id uuid, p_version integer, p_channel text, p_to text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_job uuid;
  v_number integer;
begin
  if p_company not in (select private.my_company_ids('{owner,office}')) or p_channel not in ('email', 'link') then raise exception 'forbidden'; end if;
  if p_kind = 'invoice' then
    update public.invoices i set status = 'sent' where i.company_id = p_company and i.id = p_id and i.status <> 'void' returning i.job_id, i.number into v_job, v_number;
  else
    select e.number into v_number from public.estimates e where e.company_id = p_company and e.id = p_id;
    update public.estimate_options o set status = 'sent' where o.company_id = p_company and o.estimate_id = p_id and o.status = 'draft' and o.deleted_at is null;
  end if;
  if v_number is null then raise exception 'not_found'; end if;
  perform private.add_event(p_company, case when p_kind = 'invoice' then 'job' else 'estimate' end, coalesce(v_job, p_id),
    case when p_kind = 'invoice' then 'invoice_sent_' else 'sent_' end || p_channel,
    jsonb_build_object('label', concat_ws(' ', '#' || v_number, 'v' || p_version, nullif(left(p_to, 320), ''))));
end $$;

-- Opening by a link: no account, so the token is the only right, and it shows one document.
create function private.link_of(p_token text) returns public.document_links
language sql stable security definer set search_path = '' as $$
  select l.* from public.document_links l
  where l.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') and l.revoked_at is null and l.expires_at > now()
$$;

create function public.open_document(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_link public.document_links := private.link_of(p_token);
  v_revision public.document_revisions;
  v_logo text;
begin
  if v_link.id is null then return null; end if;
  if v_link.invoice_id is not null and exists (select 1 from public.invoices i join public.jobs j on j.id = i.job_id
    where i.id = v_link.invoice_id and (i.status = 'void' or j.deleted_at is not null)) then return null; end if;
  if v_link.estimate_id is not null and exists (select 1 from public.estimates e where e.id = v_link.estimate_id and e.deleted_at is not null) then return null; end if;
  select * into v_revision from public.document_revisions r
  where (r.invoice_id = v_link.invoice_id or r.estimate_id = v_link.estimate_id) order by r.version desc limit 1;
  select encode(l.png, 'base64') into v_logo from public.company_logos l where l.id = (v_revision.snapshot -> 'issuer' ->> 'logo_id')::uuid;
  return jsonb_build_object('version', v_revision.version, 'snapshot', v_revision.snapshot, 'logo', v_logo,
    -- payments received after the invoice was sent count too
    'payments', case when v_link.invoice_id is not null then (
      select coalesce(jsonb_agg(jsonb_build_object('kind', p.kind, 'method', p.method, 'amount_cents', p.amount_cents, 'paid_on', p.paid_on) order by p.paid_on, p.created_at), '[]')
      from public.payments p join public.invoices i on i.job_id = p.job_id where i.id = v_link.invoice_id and p.deleted_at is null) end,
    'options', case when v_link.estimate_id is not null then (
      select jsonb_agg(jsonb_build_object('id', o.id, 'status', o.status, 'answered_name', o.answered_name, 'answered_at', o.answered_at) order by o.position)
      from public.estimate_options o where o.estimate_id = v_link.estimate_id and o.deleted_at is null) end,
    'today', (select (now() at time zone c.timezone)::date from public.companies c where c.id = v_link.company_id));
end $$;

-- One answer for the whole estimate: an option is approved, the others are declined; without an option all are declined.
create function private.answer(p_estimate uuid, p_option uuid, p_name text, p_by text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_option is not null and not exists (select 1 from public.estimate_options o where o.id = p_option and o.estimate_id = p_estimate and o.deleted_at is null) then
    raise exception 'not_found';
  end if;
  update public.estimate_options o set status = case when o.id = p_option then 'approved' else 'declined' end,
    answered_at = now(), answered_name = left(btrim(p_name), 200), answered_by = p_by
  where o.estimate_id = p_estimate and o.deleted_at is null;
  update public.estimates e set outcome = case when p_option is null then 'lost' else 'won' end where e.id = p_estimate;
end $$;

create function public.answer_estimate(p_token text, p_version integer, p_option uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_link public.document_links := private.link_of(p_token);
  v_estimate public.estimates;
begin
  if length(btrim(p_name)) not between 2 and 200 then raise exception 'name_required'; end if;
  select * into v_estimate from public.estimates e where e.id = v_link.estimate_id and e.deleted_at is null for update;
  if v_estimate.id is null then raise exception 'not_found'; end if;
  if v_estimate.outcome <> 'open' then raise exception 'already_answered'; end if;
  if v_estimate.valid_until < (select (now() at time zone c.timezone)::date from public.companies c where c.id = v_estimate.company_id) then raise exception 'estimate_expired'; end if;
  -- only what the customer sees now can be approved: not an older version, and not one being changed
  if p_version is distinct from (select max(r.version) from public.document_revisions r where r.estimate_id = v_estimate.id)
    or exists (select 1 from public.estimate_options o where o.estimate_id = v_estimate.id and o.deleted_at is null and o.status = 'draft') then
    raise exception 'estimate_changed';
  end if;
  perform private.answer(v_estimate.id, p_option, p_name, 'customer');
  insert into public.activity_events (company_id, entity_type, entity_id, event_type, actor_type, actor_name, data)
  values (v_estimate.company_id, 'estimate', v_estimate.id, case when p_option is null then 'customer_declined' else 'customer_approved' end, 'customer', left(btrim(p_name), 200),
    jsonb_build_object('label', concat_ws(' ', '#' || v_estimate.number, 'v' || p_version, (select o.name from public.estimate_options o where o.id = p_option))));
end $$;

-- The same answer noted by the owner or the office. The history shows that it was them.
create function public.note_answer(p_company uuid, p_estimate uuid, p_option uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_company not in (select private.my_company_ids('{owner,office}'))
    or not exists (select 1 from public.estimates e where e.id = p_estimate and e.company_id = p_company and e.deleted_at is null) then raise exception 'not_found'; end if;
  perform private.answer(p_estimate, p_option, p_name, 'user');
end $$;

grant execute on function public.list_invoices(uuid, jsonb, integer, integer), public.list_estimates(uuid, jsonb, integer, integer),
  public.freeze_document(uuid, text, uuid, jsonb, text, timestamptz), public.mark_sent(uuid, text, uuid, integer, text, text),
  public.note_answer(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.open_document(text), public.answer_estimate(text, integer, uuid, text) to anon, authenticated;
