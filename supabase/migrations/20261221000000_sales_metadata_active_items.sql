alter table public.sales
  add column if not exists account text,
  add column if not exists payment_type text;

alter table public.inventory
  add column if not exists is_active boolean not null default true;

alter table public.item_catalog
  add column if not exists is_active boolean not null default true;
