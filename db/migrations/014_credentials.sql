-- Licenses, insurance, bonds and other papers of a company, and certificates of a person (EPA 608 is given to a person).

create table public.credentials (
  id uuid primary key default gen_random_uuid(),
  -- the base, like in every business table
  company_id uuid not null references public.companies (id) on delete cascade,
  -- whose it is: a company of this base, or a person who works in it
  issuer_id uuid references public.companies (id) on delete cascade,
  member_id uuid,
  kind text not null check (kind in ('license', 'insurance', 'bond', 'other', 'certificate')),
  name text not null default '' check (length(name) <= 200),
  -- not "number": the history leaves that one out, as the number of a document
  paper_number text not null default '' check (length(paper_number) <= 100),
  class text not null default '' check (length(class) <= 100),
  provider text not null default '' check (length(provider) <= 200),
  starts_on date,
  expires_on date,
  amount_cents bigint check (amount_cents between 0 and 100000000000),
  show_customer boolean not null default false,
  note text not null default '' check (length(note) <= 2000),
  request_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, id),
  unique (company_id, request_id),
  check (num_nonnulls(issuer_id, member_id) = 1),
  check ((kind = 'certificate') = (member_id is not null)),
  check (kind <> 'certificate' or not show_customer),
  check (expires_on >= starts_on)
);
comment on column public.credentials.provider is 'The insurer, or the company that gave the bond';
comment on column public.credentials.class is 'Class of a license, type of an EPA 608 certificate';
comment on column public.credentials.amount_cents is 'Limit of an insurance, sum of a bond';
create index credentials_issuer_idx on public.credentials (issuer_id) where deleted_at is null;
create index credentials_member_idx on public.credentials (company_id, member_id);

alter table public.memberships add unique (company_id, id);
alter table public.credentials add foreign key (company_id, member_id) references public.memberships (company_id, id) on delete cascade;

-- A company of another base cannot be named, even by the owner of both.
create function private.credential_issuer() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.issuer_id is not null and not exists (
    select 1 from public.companies c where c.id = new.issuer_id and coalesce(c.base_id, c.id) = new.company_id
  ) then
    raise exception 'not_found';
  end if;
  return new;
end $$;
create trigger credentials_issuer before insert or update of issuer_id, company_id on public.credentials
  for each row execute function private.credential_issuer();
create trigger credentials_touch before update on public.credentials for each row execute function private.touch_row();
create trigger credentials_log after insert or update on public.credentials
  for each row execute function private.log_change('credential', 'id', '');

alter table public.credentials enable row level security;
grant select, insert on public.credentials to authenticated;
-- whose it is and what it is never change
grant update (name, paper_number, class, provider, starts_on, expires_on, amount_cents, show_customer, note, deleted_at) on public.credentials to authenticated;
create policy "owner and office" on public.credentials for all to authenticated
  using (company_id in (select private.my_company_ids('{owner,office}')))
  with check (company_id in (select private.my_company_ids('{owner,office}')));

-- The number typed before in the company settings becomes the first record. It was printed in documents, and still is.
insert into public.credentials (company_id, issuer_id, kind, paper_number, show_customer)
select coalesce(c.base_id, c.id), c.id, 'license', left(btrim(c.license_number), 100), true
from public.companies c where btrim(coalesce(c.license_number, '')) <> '' and c.deleted_at is null;
comment on column public.companies.license_number is 'No longer used, see credentials';
