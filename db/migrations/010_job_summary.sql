-- What was done, in words for the customer. Printed on the invoice under the name of the job.
alter table public.jobs add column summary text not null default '' check (length(summary) <= 5000);
