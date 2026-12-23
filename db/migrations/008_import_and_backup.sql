-- Stage 5: moving from another system, and the daily copy of the whole database.

create table public.imports (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  kind text not null check (kind in ('customers', 'jobs', 'estimates', 'invoices', 'payments')),
  file_name text not null check (length(file_name) between 1 and 300),
  -- counts and sums of the file and of what was made from it
  report jsonb not null,
  created_by uuid default private.user_id() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  undone_at timestamptz,
  unique (company_id, id)
);

-- What came from where. The same line of a file is never brought in twice.
create table public.import_records (
  company_id uuid not null,
  import_id uuid not null,
  entity text not null check (entity in ('customers', 'jobs', 'estimates', 'invoices', 'payments')),
  external_id text not null check (length(external_id) between 1 and 300),
  record_id uuid not null,
  primary key (company_id, entity, external_id),
  foreign key (company_id, import_id) references public.imports (company_id, id) on delete cascade
);
create index import_records_import_idx on public.import_records (import_id);
create index import_records_record_idx on public.import_records (company_id, entity, record_id);

alter table public.imports enable row level security;
alter table public.import_records enable row level security;
create policy "owner" on public.imports for all to authenticated
  using (company_id in (select private.my_company_ids('{owner}'))) with check (company_id in (select private.my_company_ids('{owner}')));
create policy "owner" on public.import_records for all to authenticated
  using (company_id in (select private.my_company_ids('{owner}'))) with check (company_id in (select private.my_company_ids('{owner}')));
grant select, insert on public.imports, public.import_records to authenticated;

-- New documents continue after the largest number that was brought in.
create function public.raise_counter(p_company uuid, p_kind text, p_to integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_company not in (select private.my_company_ids('{owner}')) then raise exception 'forbidden'; end if;
  insert into public.document_counters as c (company_id, kind, last_number) values (p_company, p_kind, p_to)
  on conflict (company_id, kind) do update set last_number = greatest(c.last_number, excluded.last_number);
end $$;

-- Takes back one import completely, if nothing was added to its records since.
create function public.undo_import(p_company uuid, p_import uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_ids uuid[];
begin
  if p_company not in (select private.my_company_ids('{owner}')) then raise exception 'forbidden'; end if;
  perform 1 from public.imports i where i.company_id = p_company and i.id = p_import and i.undone_at is null for update;
  if not found then raise exception 'not_found'; end if;
  create temp table undo on commit drop as
    select r.entity, r.record_id from public.import_records r where r.company_id = p_company and r.import_id = p_import;

  -- what hangs on these records, but came later or by hand
  if exists (select 1 from public.payments x where x.company_id = p_company
      and (x.job_id in (select record_id from pg_temp.undo where entity = 'jobs') or x.refund_of in (select record_id from pg_temp.undo where entity = 'payments'))
      and x.id not in (select record_id from pg_temp.undo where entity = 'payments'))
    or exists (select 1 from public.invoices x where x.company_id = p_company and x.job_id in (select record_id from pg_temp.undo where entity = 'jobs')
      and x.id not in (select record_id from pg_temp.undo where entity = 'invoices'))
    or exists (select 1 from public.job_files x where x.company_id = p_company and x.job_id in (select record_id from pg_temp.undo where entity = 'jobs') and x.deleted_at is null)
    or exists (select 1 from public.document_revisions x where x.company_id = p_company
      and (x.invoice_id in (select record_id from pg_temp.undo) or x.estimate_id in (select record_id from pg_temp.undo)))
    or exists (select 1 from public.customer_assets x where x.company_id = p_company and x.customer_id in (select record_id from pg_temp.undo where entity = 'customers'))
  then raise exception 'import_in_use'; end if;

  begin
    delete from public.payments x where x.company_id = p_company and x.id in (select record_id from pg_temp.undo where entity = 'payments');
    delete from public.invoices x where x.company_id = p_company and x.id in (select record_id from pg_temp.undo where entity = 'invoices');
    delete from public.jobs x where x.company_id = p_company and x.id in (select record_id from pg_temp.undo where entity = 'jobs');
    delete from public.estimates x where x.company_id = p_company and x.id in (select record_id from pg_temp.undo where entity = 'estimates');
    delete from public.customers x where x.company_id = p_company and x.id in (select record_id from pg_temp.undo where entity = 'customers');
  exception when foreign_key_violation then raise exception 'import_in_use';
  end;
  delete from public.import_records r where r.company_id = p_company and r.import_id = p_import;
  update public.imports set undone_at = now() where id = p_import;
end $$;
grant execute on function public.raise_counter(uuid, text, integer), public.undo_import(uuid, uuid) to authenticated;

-- The copy ---------------------------------------------------------------------------------------------

-- A login that can do one thing: read everything through this function. It is kept apart from the logins of the site.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'crm_backup') then create role crm_backup login; end if;
end $$;
create schema if not exists backup;
revoke all on schema backup from public;
grant usage on schema backup to crm_backup;
create function backup.dump() returns table (name text, line jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare v record;
begin
  for v in select n.nspname, c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r' and n.nspname in ('public', 'auth', 'migrations') order by 1, 2
  loop
    return query execute format('select %L::text, to_jsonb(t) from %I.%I t', v.nspname || '.' || v.relname, v.nspname, v.relname);
  end loop;
end $$;
revoke all on function backup.dump() from public;
grant execute on function backup.dump() to crm_backup;
