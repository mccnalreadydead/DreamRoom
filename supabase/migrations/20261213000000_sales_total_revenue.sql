alter table public.sales
  add column if not exists total_revenue numeric(12, 2) not null default 0;
