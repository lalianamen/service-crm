-- One document with blocks: warranty next to work, equipment and materials, blocks that can be switched off,
-- and what the customer sees of each block. One base of customers, jobs and prices for several companies.

-- The name is the text of the warranty, the unit is its term ("10 years"), the price is optional.
alter type public.item_kind add value 'warranty';

-- A switched-off block keeps its lines, but is not in the document and not in the total.
alter table public.jobs add column blocks_off text[] not null default '{}'
  check (blocks_off <@ array['service', 'equipment', 'material', 'warranty']);
alter table public.estimate_options add column blocks_off text[] not null default '{}'
  check (blocks_off <@ array['service', 'equipment', 'material', 'warranty']);

-- {"material": "names"}: shown without prices, {"equipment": "hidden"}: not shown. Both stay in the total. Nothing said: shown with prices.
alter table public.jobs add column block_show jsonb not null default '{}' check (jsonb_typeof(block_show) = 'object');
alter table public.estimates add column block_show jsonb not null default '{}' check (jsonb_typeof(block_show) = 'object');

-- A ready thank-you text for new companies and for those that had none. Cleared by the owner later, it stays empty.
alter table public.companies alter column thank_you_text
  set default 'Thank you for your business! We appreciate your trust. If you have any questions about this document or our work, please contact us.';
update public.companies set thank_you_text = default where btrim(coalesce(thank_you_text, '')) = '';

-- Several companies over one base. A company with base_id has no customers, jobs or people of its own: it is a name, a logo
-- and contacts for the documents of its base, and the rights in it are those in the base.
alter table public.companies add column base_id uuid references public.companies (id) on delete cascade check (base_id <> id);
create index companies_base_idx on public.companies (base_id) where base_id is not null;

create or replace function private.my_company_ids(p_roles public.member_role[] default null)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select c.id
  from public.memberships m
  join public.companies b on b.id = m.company_id
  join public.companies c on c.id = b.id or c.base_id = b.id
  where m.user_id = (select private.user_id())
    and m.deleted_at is null
    and b.deleted_at is null
    and c.deleted_at is null
    and (p_roles is null or m.role = any (p_roles))
$$;

create function public.add_issuer(p_company uuid, p_name text, p_request_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if p_company not in (select private.my_company_ids('{owner}'))
    or exists (select 1 from public.companies c where c.id = p_company and c.base_id is not null) then
    raise exception 'forbidden';
  end if;
  if (select count(*) from public.companies c where c.base_id = p_company and c.deleted_at is null) >= 20 then
    raise exception 'too_many_companies';
  end if;
  insert into public.companies (name, base_id, request_id, created_by)
  values (btrim(p_name), p_company, p_request_id, private.user_id())
  on conflict (request_id) do nothing
  returning id into v_id;
  if v_id is null then
    select c.id into v_id from public.companies c where c.request_id = p_request_id and c.base_id = p_company;
    if v_id is null then raise exception 'conflict'; end if;
  end if;
  return v_id;
end $$;
revoke execute on function public.add_issuer(uuid, text, uuid) from public;
grant execute on function public.add_issuer(uuid, text, uuid) to authenticated;

-- One row of numbers for the base: another company on a document does not change its number.
alter table public.invoices drop constraint invoices_issuer_id_number_key, add unique (company_id, number);
alter table public.estimates drop constraint estimates_issuer_id_number_key, add unique (company_id, number);

-- as in 007, and another company on a document is written down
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
    -- the company of a document by its name: an id says nothing to a reader
    if v_new ->> 'issuer_id' <> v_old ->> 'issuer_id' then
      select coalesce(v_changes, '{}') || jsonb_build_object('issuer', jsonb_build_object('from', o.name, 'to', n.name)) into v_changes
      from public.companies o, public.companies n
      where o.id = (v_old ->> 'issuer_id')::uuid and n.id = (v_new ->> 'issuer_id')::uuid;
    end if;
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
