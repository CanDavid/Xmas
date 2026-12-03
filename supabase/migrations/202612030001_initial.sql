begin;

create schema if not exists xmas_private;
revoke all on schema xmas_private from public, anon, authenticated;
create table xmas_private.allowed_account (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id) on delete cascade
);

create function public.xmas_allowed() returns boolean language sql stable security definer
set search_path = '' as $$
  select exists (select 1 from xmas_private.allowed_account where user_id = (select auth.uid()));
$$;
revoke all on function public.xmas_allowed() from public, anon;
grant execute on function public.xmas_allowed() to authenticated;

create table public.household_settings (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  active_campaign_id uuid,
  revision bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id,id),
  name text not null check (length(btrim(name)) between 1 and 120),
  season integer not null check (season between 1900 and 9998),
  archived boolean not null default false
);

create table public.celebrations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id,id),
  campaign_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 120),
  day date not null,
  kind text not null default 'other' check (kind in ('tio','noel','reyes','other')),
  unique (owner_id,campaign_id,id),
  foreign key (owner_id,campaign_id) references public.campaigns(owner_id,id) on delete cascade
);

create table public.people (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id,id),
  name text not null check (length(btrim(name)) between 1 and 120),
  recipient boolean not null default false,
  giver boolean not null default false,
  buyer boolean not null default false,
  color text not null default '#305849' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  relationship text,
  avatar text check (length(avatar) <= 16),
  archived boolean not null default false,
  check (recipient or giver or buyer)
);

create table public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id,id),
  name text not null check (length(btrim(name)) between 1 and 120),
  domain text check (length(domain) <= 255),
  archived boolean not null default false
);

create table public.storage_locations (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id,id),
  name text not null check (length(btrim(name)) between 1 and 120),
  archived boolean not null default false
);

create table public.gifts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id,id),
  campaign_id uuid not null,
  name text not null check (length(btrim(name)) between 1 and 160),
  description text,
  quantity integer not null default 1 check (quantity between 1 and 999),
  celebration_id uuid,
  recipient_id uuid,
  giver_id uuid,
  buyer_id uuid,
  store_id uuid,
  payer_id uuid,
  payer_kind text not null default 'unspecified' check (payer_kind in ('unspecified','parents','giver','other')),
  location_id uuid,
  expected_cents integer check (expected_cents between 0 and 100000000),
  actual_cents integer check (actual_cents between 0 and 100000000),
  refunded_cents bigint not null default 0 check (refunded_cents >= 0 and refunded_cents <= coalesce(actual_cents,0)::bigint * quantity),
  status text not null default 'idea' check (status in ('idea','pending','ordered','received','wrapped','delivered','cancelled')),
  product_url text check (length(product_url) <= 2500 and product_url ~* '^https?://'),
  reference text,
  order_number text,
  arrival_date date,
  notes text,
  purchased_on date,
  delivered_on date,
  unique (owner_id,campaign_id,id),
  unique (owner_id,campaign_id,giver_id,id),
  foreign key (owner_id,campaign_id) references public.campaigns(owner_id,id) on delete cascade,
  foreign key (owner_id,campaign_id,celebration_id) references public.celebrations(owner_id,campaign_id,id),
  foreign key (owner_id,recipient_id) references public.people(owner_id,id),
  foreign key (owner_id,giver_id) references public.people(owner_id,id),
  foreign key (owner_id,buyer_id) references public.people(owner_id,id),
  foreign key (owner_id,store_id) references public.stores(owner_id,id),
  foreign key (owner_id,payer_id) references public.people(owner_id,id),
  foreign key (owner_id,location_id) references public.storage_locations(owner_id,id)
);

create table public.gift_images (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id,id),
  gift_id uuid not null,
  position integer not null check (position between 0 and 4),
  path text not null unique check (path ~ ('^' || owner_id::text || '/' || id::text || '\.jpg$')),
  unique (gift_id,position),
  foreign key (owner_id,gift_id) references public.gifts(owner_id,id) on delete cascade
);

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id,id),
  campaign_id uuid not null,
  recipient_id uuid,
  celebration_id uuid,
  giver_id uuid,
  limit_cents integer not null check (limit_cents between 0 and 100000000),
  unique nulls not distinct (campaign_id,recipient_id,celebration_id,giver_id),
  foreign key (owner_id,campaign_id) references public.campaigns(owner_id,id) on delete cascade,
  foreign key (owner_id,campaign_id,celebration_id) references public.celebrations(owner_id,campaign_id,id),
  foreign key (owner_id,recipient_id) references public.people(owner_id,id),
  foreign key (owner_id,giver_id) references public.people(owner_id,id),
  check (giver_id is null or (recipient_id is null and celebration_id is null))
);

create table public.financial_movements (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id,id),
  campaign_id uuid not null,
  person_id uuid not null,
  gift_id uuid,
  day date not null,
  amount_cents integer not null check (amount_cents between -100000000 and 100000000 and amount_cents <> 0),
  kind text not null check (kind in ('received','advanced','returned','adjustment')),
  payment_method text,
  notes text,
  foreign key (owner_id,campaign_id) references public.campaigns(owner_id,id) on delete cascade,
  foreign key (owner_id,person_id) references public.people(owner_id,id),
  foreign key (owner_id,campaign_id,person_id,gift_id) references public.gifts(owner_id,campaign_id,giver_id,id),
  check (kind = 'adjustment' or amount_cents > 0),
  check (kind <> 'adjustment' or nullif(btrim(notes),'') is not null)
);

create table public.gift_status_history (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id,id),
  gift_id uuid not null,
  status text not null check (status in ('idea','pending','ordered','received','wrapped','delivered','cancelled')),
  foreign key (owner_id,gift_id) references public.gifts(owner_id,id) on delete cascade
);

alter table public.household_settings add foreign key (owner_id,active_campaign_id)
  references public.campaigns(owner_id,id) on delete set null (active_campaign_id);

create table public.photo_cleanup (
  owner_id uuid not null references auth.users(id) on delete cascade,
  path text primary key,
  created_at timestamptz not null default now()
);

create function xmas_private.stamp() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');
  return new;
end;
$$;

create function xmas_private.notify_change() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.household_settings(owner_id,revision) values (coalesce(new.owner_id, old.owner_id),1)
  on conflict (owner_id) do update set revision = public.household_settings.revision + 1;
  return null;
end;
$$;

create function xmas_private.record_status() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.gift_status_history(owner_id,gift_id,status) values (new.owner_id,new.id,new.status);
  end if;
  return null;
end;
$$;

create function xmas_private.queue_photo() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.photo_cleanup(owner_id,path) values (old.owner_id,old.path) on conflict do nothing;
  return null;
end;
$$;

do $$
declare t text;
begin
  foreach t in array array['household_settings','photo_cleanup','campaigns','celebrations','people','stores','storage_locations','gifts','gift_images','budgets','financial_movements','gift_status_history'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon, authenticated',t);
    execute format('grant select on public.%I to authenticated',t);
    execute format('create policy family_read on public.%I for select to authenticated using (owner_id = (select auth.uid()) and (select public.xmas_allowed()))',t);
    if t not in ('gift_status_history','photo_cleanup') then
      execute format('grant insert, update on public.%I to authenticated',t);
      execute format('create policy family_create on public.%I for insert to authenticated with check (owner_id = (select auth.uid()) and (select public.xmas_allowed()))',t);
      execute format('create policy family_update on public.%I for update to authenticated using (owner_id = (select auth.uid()) and (select public.xmas_allowed())) with check (owner_id = (select auth.uid()) and (select public.xmas_allowed()))',t);
      execute format('create trigger stamp before update on public.%I for each row execute function xmas_private.stamp()',t);
    end if;
    if t <> 'household_settings' then
      if t <> 'gift_status_history' then
        execute format('grant delete on public.%I to authenticated',t);
        execute format('create policy family_delete on public.%I for delete to authenticated using (owner_id = (select auth.uid()) and (select public.xmas_allowed()))',t);
      end if;
      if t not in ('gift_status_history','photo_cleanup') then
        execute format('create trigger notify_change after insert or update or delete on public.%I for each row execute function xmas_private.notify_change()',t);
      end if;
    end if;
  end loop;
end;
$$;

revoke update on public.gift_images from authenticated;
revoke insert, update on public.household_settings from authenticated;
grant update (active_campaign_id) on public.household_settings to authenticated;

create trigger record_status after insert or update of status on public.gifts for each row execute function xmas_private.record_status();
create trigger queue_photo after delete on public.gift_images for each row execute function xmas_private.queue_photo();

create index gifts_campaign_status on public.gifts(owner_id,campaign_id,status);
create index gifts_recipient on public.gifts(owner_id,campaign_id,recipient_id);
create index gifts_store on public.gifts(owner_id,campaign_id,store_id);
create index gifts_celebration on public.gifts(owner_id,campaign_id,celebration_id);
create index financial_campaign on public.financial_movements(owner_id,campaign_id,person_id);
create index history_gift on public.gift_status_history(owner_id,gift_id,created_at);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('xmas-photos','xmas-photos',false,524288,array['image/jpeg'])
on conflict (id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create policy xmas_photo_read on storage.objects for select to authenticated
using (bucket_id = 'xmas-photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.xmas_allowed()));
create policy xmas_photo_write on storage.objects for insert to authenticated
with check (bucket_id = 'xmas-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
  and name ~ ('^' || (select auth.uid())::text || '/[0-9a-f-]{36}\.jpg$') and (select public.xmas_allowed()));
create policy xmas_photo_delete on storage.objects for delete to authenticated
using (bucket_id = 'xmas-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
  and (select public.xmas_allowed()) and not exists (select 1 from public.gift_images where gift_images.path = objects.name));

alter publication supabase_realtime add table public.household_settings;

create function public.xmas_snapshot() returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'household_settings',(select to_jsonb(s) from public.household_settings s),
    'campaigns',(select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at,t.id),'[]'::jsonb) from public.campaigns t),
    'celebrations',(select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at,t.id),'[]'::jsonb) from public.celebrations t),
    'people',(select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at,t.id),'[]'::jsonb) from public.people t),
    'stores',(select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at,t.id),'[]'::jsonb) from public.stores t),
    'storage_locations',(select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at,t.id),'[]'::jsonb) from public.storage_locations t),
    'gifts',(select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at,t.id),'[]'::jsonb) from public.gifts t),
    'gift_images',(select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at,t.id),'[]'::jsonb) from public.gift_images t),
    'budgets',(select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at,t.id),'[]'::jsonb) from public.budgets t),
    'financial_movements',(select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at,t.id),'[]'::jsonb) from public.financial_movements t),
    'gift_status_history',(select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at,t.id),'[]'::jsonb) from public.gift_status_history t)
  ) where (select public.xmas_allowed());
$$;

create function public.xmas_new_campaign(
  campaign_name text, campaign_season integer, event_rows jsonb, copy_from uuid default null,
  starter_names text[] default '{}', starter_stores boolean default false
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  campaign uuid;
  event_id uuid;
  event_row record;
  event_map jsonb := '{}'::jsonb;
begin
  if not public.xmas_allowed() then raise exception 'Acceso denegado'; end if;
  insert into public.campaigns(name,season) values (campaign_name,campaign_season) returning id into campaign;
  for event_row in select * from jsonb_to_recordset(event_rows) e(name text,day date,kind text,source_id uuid) loop
    insert into public.celebrations(campaign_id,name,day,kind)
      values (campaign,event_row.name,event_row.day,event_row.kind) returning id into event_id;
    if event_row.source_id is not null then
      event_map := event_map || jsonb_build_object(event_row.source_id::text,event_id);
    end if;
  end loop;
  if copy_from is not null then
    insert into public.budgets(campaign_id,recipient_id,giver_id,celebration_id,limit_cents)
    select campaign,b.recipient_id,b.giver_id,(event_map->>b.celebration_id::text)::uuid,b.limit_cents
    from public.budgets b where b.campaign_id=copy_from and (b.celebration_id is null or event_map ? b.celebration_id::text);
  end if;
  insert into public.people(name,recipient) select btrim(n),true from unnest(starter_names) n where length(btrim(n))>0;
  if starter_stores then
    insert into public.stores(name,domain) values ('DRIM','drim.es'),('Toys“R”Us','toysrus.es'),('Juguettos','juguettos.com'),('Amazon','amazon.es'),('Otras tiendas',null);
  end if;
  update public.household_settings set active_campaign_id=campaign where owner_id=(select auth.uid());
  return campaign;
end;
$$;

create function public.xmas_restore(payload jsonb, make_active uuid default null) returns void language plpgsql security definer set search_path = '' as $$
declare
  t text;
  previous_campaign boolean;
begin
  if not public.xmas_allowed() then raise exception 'Acceso denegado'; end if;
  select exists (select 1 from public.campaigns where owner_id=(select auth.uid())) into previous_campaign;
  foreach t in array array['campaigns','celebrations','people','stores','storage_locations','gifts','gift_images','budgets','financial_movements','gift_status_history'] loop
    if jsonb_typeof(payload->t) is distinct from 'array' or jsonb_array_length(payload->t)>20000 then
      raise exception 'Tabla inválida en la copia: %',t;
    end if;
    if t='gift_status_history' then
      delete from public.gift_status_history h where h.gift_id in (select (x->>'id')::uuid from jsonb_array_elements(payload->'gifts') x);
    end if;
    execute format(
      'insert into public.%1$I select r.* from jsonb_array_elements($1) x cross join lateral jsonb_populate_record(null::public.%1$I, x || jsonb_build_object(''owner_id'', $2)) r',
      t
    ) using payload->t, auth.uid();
  end loop;
  if not previous_campaign and make_active is not null then
    update public.household_settings set active_campaign_id=make_active where owner_id=(select auth.uid());
  end if;
end;
$$;

revoke all on function public.xmas_snapshot(), public.xmas_new_campaign(text,integer,jsonb,uuid,text[],boolean), public.xmas_restore(jsonb,uuid) from public, anon;
grant execute on function public.xmas_snapshot(), public.xmas_new_campaign(text,integer,jsonb,uuid,text[],boolean), public.xmas_restore(jsonb,uuid) to authenticated;
commit;
