-- Stage 9: phone lines and calls.

create table public.phone_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  number text not null check (number ~ '^\+[1-9]\d{7,14}$'),
  -- ring a person first, or let the assistant answer at once
  mode text not null default 'forward' check (mode in ('forward', 'assistant')),
  forward_to text not null default '' check (forward_to = '' or forward_to ~ '^\+[1-9]\d{7,14}$'),
  language text not null default 'en' check (language in ('en', 'es', 'ru')),
  -- what the assistant may tell: services, area, hours
  about text not null default '' check (length(about) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (company_id, id),
  check (mode <> 'forward' or forward_to <> ''),
  -- a call to itself would never end
  check (forward_to <> number)
);
create unique index phone_lines_number_idx on public.phone_lines (number) where deleted_at is null;
create trigger phone_lines_touch before update on public.phone_lines for each row execute function private.touch_row();

create table public.calls (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  line_id uuid not null,
  sid text not null unique check (length(sid) between 10 and 64),
  caller text not null default '' check (length(caller) <= 50),
  customer_id uuid,
  lead_id uuid,
  -- active, answered by a person, talked to the assistant or left a message, hung up
  outcome text not null default 'active' check (outcome in ('active', 'answered', 'assistant', 'missed')),
  seconds integer,
  -- [{"who": "caller" | "assistant", "text": ".."}]; there is no recording of the voice
  turns jsonb not null default '[]' check (jsonb_typeof(turns) = 'array'),
  draft jsonb not null default '{}',
  created_at timestamptz not null default now(),
  foreign key (company_id, line_id) references public.phone_lines (company_id, id),
  foreign key (company_id, customer_id) references public.customers (company_id, id) on delete set null (customer_id),
  foreign key (company_id, lead_id) references public.leads (company_id, id) on delete set null (lead_id)
);
create index calls_list_idx on public.calls (company_id, created_at desc);

alter table public.phone_lines enable row level security;
alter table public.calls enable row level security;
create policy "owner" on public.phone_lines for all to authenticated
  using (company_id in (select private.my_company_ids('{owner}')))
  with check (company_id in (select private.my_company_ids('{owner}')));
create policy "office reads" on public.phone_lines for select to authenticated
  using (company_id in (select private.my_company_ids('{owner,office}')));
create policy "owner and office" on public.calls for select to authenticated
  using (company_id in (select private.my_company_ids('{owner,office}')));
grant select, insert, update on public.phone_lines to authenticated;
grant select on public.calls to authenticated;

create or replace function private.follow_merge() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.leads set customer_id = new.merged_into where company_id = new.company_id and customer_id = new.id;
  update public.calls set customer_id = new.merged_into where company_id = new.company_id and customer_id = new.id;
  return null;
end $$;

-- Below: called by the site for the telephone company, after its signature is checked. There is no person behind it.
create function public.call_state(p_sid text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('company', c.name, 'email', c.email, 'mode', l.mode, 'forward_to', l.forward_to, 'language', l.language, 'about', l.about,
    'caller', x.caller, 'outcome', x.outcome, 'turns', x.turns, 'draft', x.draft, 'lead_id', x.lead_id)
  from public.calls x join public.phone_lines l on l.id = x.line_id join public.companies c on c.id = x.company_id
  where x.sid = p_sid
$$;
create function public.call_begin(p_sid text, p_to text, p_from text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.calls (company_id, line_id, sid, caller, customer_id)
  select l.company_id, l.id, p_sid, left(p_from, 50), private.customer_by_phone(l.company_id, p_from)
  from public.phone_lines l where l.number = p_to and l.deleted_at is null
  on conflict (sid) do nothing;
  return public.call_state(p_sid);
end $$;
create function public.call_save(p_sid text, p_turns jsonb, p_draft jsonb, p_outcome text, p_seconds integer) returns void
language sql security definer set search_path = '' as $$
  update public.calls set turns = coalesce(p_turns, turns), draft = coalesce(p_draft, draft), outcome = coalesce(p_outcome, outcome), seconds = coalesce(p_seconds, seconds)
  where sid = p_sid
$$;
-- One call makes one lead, however many times it is asked for. Returns null when there was one already.
create function public.call_lead(p_sid text, p_name text, p_address text, p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_call public.calls;
  v_lead uuid;
begin
  select * into v_call from public.calls where sid = p_sid for update;
  if v_call.id is null or v_call.lead_id is not null then return null; end if;
  insert into public.leads (company_id, name, phone, address, note, source, customer_id)
  values (v_call.company_id, left(coalesce(p_name, ''), 200), coalesce(nullif(v_call.caller, ''), '?'), left(coalesce(p_address, ''), 300), left(coalesce(p_note, ''), 10000), 'Phone', v_call.customer_id)
  returning id into v_lead;
  update public.calls set lead_id = v_lead where id = v_call.id;
  return v_lead;
end $$;
grant execute on function public.call_state(text), public.call_begin(text, text, text), public.call_save(text, jsonb, jsonb, text, integer), public.call_lead(text, text, text, text) to anon;
