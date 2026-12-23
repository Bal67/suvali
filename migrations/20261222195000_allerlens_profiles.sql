-- All user data is private to the signed-in account. No anonymous grants.
create table public.allerlens_profiles (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  is_self boolean not null default false,
  selected text[] not null default '{}' check (cardinality(selected) <= 30 and octet_length(selected::text) <= 2048),
  custom text[] not null default '{}' check (cardinality(custom) <= 30 and octet_length(custom::text) <= 2048),
  remember_history boolean not null default true,
  created_at timestamptz not null default now(),
  unique (id, owner_id)
);
create unique index allerlens_one_self on public.allerlens_profiles(owner_id) where is_self;
create index allerlens_profiles_owner on public.allerlens_profiles(owner_id);
create table public.allerlens_scans (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid(),
  profile_id uuid not null,
  result jsonb not null check (jsonb_typeof(result) = 'object' and octet_length(result::text) <= 65536),
  created_at timestamptz not null default now(),
  foreign key (profile_id, owner_id) references public.allerlens_profiles(id, owner_id) on delete cascade
);
create index allerlens_scans_profile_recent on public.allerlens_scans(owner_id, profile_id, created_at desc);
alter table public.allerlens_profiles enable row level security;
alter table public.allerlens_scans enable row level security;
revoke all on public.allerlens_profiles, public.allerlens_scans from public, anon;
grant select, insert, update, delete on public.allerlens_profiles to authenticated;
grant select, insert, delete on public.allerlens_scans to authenticated;
create policy profiles_owner_select on public.allerlens_profiles for select to authenticated using (owner_id = (select auth.uid()));
create policy profiles_owner_insert on public.allerlens_profiles for insert to authenticated with check (owner_id = (select auth.uid()));
create policy profiles_owner_update on public.allerlens_profiles for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy profiles_owner_delete on public.allerlens_profiles for delete to authenticated using (owner_id = (select auth.uid()));
create policy scans_owner_select on public.allerlens_scans for select to authenticated using (owner_id = (select auth.uid()));
create policy scans_owner_insert on public.allerlens_scans for insert to authenticated with check (owner_id = (select auth.uid()) and exists (select 1 from public.allerlens_profiles p where p.id = profile_id and p.owner_id = (select auth.uid()) and p.remember_history));
create policy scans_owner_delete on public.allerlens_scans for delete to authenticated using (owner_id = (select auth.uid()));
