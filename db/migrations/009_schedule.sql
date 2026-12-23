-- Schedule: jobs on their day. A job entered after it was done stands on the day it was finished.

create index jobs_day_idx on public.jobs (company_id, (coalesce(scheduled_start, completed_at))) where deleted_at is null;

-- The owner and the office see every job, a technician only their own, without sums.
create function public.list_schedule(p_company uuid, p_from timestamptz, p_to timestamptz)
returns table (id uuid, number integer, title text, status public.job_status, customer text, address text,
  starts timestamptz, ends timestamptz, planned boolean, people uuid[], names text)
language sql stable security definer set search_path = '' as $$
  select j.id, j.number, j.title, j.status, c.display_name,
    concat_ws(', ', nullif(j.street, ''), nullif(j.unit, ''), nullif(j.city, '')),
    coalesce(j.scheduled_start, j.completed_at), j.scheduled_end, j.scheduled_start is not null,
    coalesce(a.people, '{}'), coalesce(a.names, '')
  from public.jobs j
  join public.customers c on c.id = j.customer_id
  cross join lateral (
    select array_agg(x.user_id) as people, string_agg(x.name, ', ' order by x.name) as names
    from public.job_assignees x where x.job_id = j.id and x.deleted_at is null
  ) a
  where j.company_id = p_company and j.deleted_at is null and j.status <> 'canceled'
    and coalesce(j.scheduled_start, j.completed_at) >= p_from and coalesce(j.scheduled_start, j.completed_at) < p_to
    and (p_company in (select private.my_company_ids('{owner,office}')) or j.id in (select private.my_job_ids()))
  order by 7, j.number
  limit 2000
$$;
grant execute on function public.list_schedule(uuid, timestamptz, timestamptz) to authenticated;
