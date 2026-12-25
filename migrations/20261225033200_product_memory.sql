-- Additive, no edits to existing profiles/history. Ingredient observations are private,
-- account-wide (not tied to an allergy profile), append-only and explicitly saved.
create table public.suvali_product_labels (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  gtin text not null check (gtin ~ '^[0-9]{14}$' and gtin <> '00000000000000'),
  product_name text not null check (char_length(btrim(product_name)) between 1 and 150),
  label_text text not null check (octet_length(label_text) between 5 and 6000),
  language text not null check (language in ('en','es','pt','fr','de','it','unknown')),
  reading_source text not null check (reading_source in ('device','nova','device+nova','entered')),
  captured_at timestamptz not null default now(),
  label_fingerprint text generated always as (md5(label_text)) stored,
  -- 14-digit normalized GTIN checksum; no guessed/corrected identifiers.
  constraint product_gtin_checksum check (
    (3*(substr(gtin,1,1)::int+substr(gtin,3,1)::int+substr(gtin,5,1)::int+substr(gtin,7,1)::int+substr(gtin,9,1)::int+substr(gtin,11,1)::int+substr(gtin,13,1)::int)
     +substr(gtin,2,1)::int+substr(gtin,4,1)::int+substr(gtin,6,1)::int+substr(gtin,8,1)::int+substr(gtin,10,1)::int+substr(gtin,12,1)::int+substr(gtin,14,1)::int) % 10=0),
  unique(owner_id,gtin,label_fingerprint)
);
create index suvali_product_labels_recent on public.suvali_product_labels(owner_id,captured_at desc);
create index suvali_product_labels_exact on public.suvali_product_labels(owner_id,gtin,captured_at desc);
alter table public.suvali_product_labels enable row level security;
revoke all on public.suvali_product_labels from public,anon,authenticated;
grant select,delete on public.suvali_product_labels to authenticated;
grant insert(gtin,product_name,label_text,language,reading_source) on public.suvali_product_labels to authenticated;
create policy product_label_read_own on public.suvali_product_labels for select to authenticated using (owner_id=(select auth.uid()));
create policy product_label_create_own on public.suvali_product_labels for insert to authenticated with check (owner_id=(select auth.uid()));
create policy product_label_delete_own on public.suvali_product_labels for delete to authenticated using (owner_id=(select auth.uid()));

-- Enforce limits at the database, not merely in the UI. No silent eviction.
create function allerlens_private.limit_product_labels() returns trigger
language plpgsql security invoker set search_path=public,pg_catalog as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id,275));
  if (select count(*) from public.suvali_product_labels where owner_id=new.owner_id)>=100 then
    raise exception 'Product memory limit reached' using errcode='23514';
  end if;
  if (select count(*) from public.suvali_product_labels where owner_id=new.owner_id and gtin=new.gtin)>=4 then
    raise exception 'Product label version limit reached' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger suvali_product_label_limit before insert on public.suvali_product_labels
for each row execute function allerlens_private.limit_product_labels();
revoke all on function allerlens_private.limit_product_labels() from public,anon,authenticated;

-- Future reviewed catalog. Only a privileged reviewer can publish product facts.
-- No account identity, profile information, scan history or image in this table.
create table public.suvali_product_catalog (
  id uuid primary key default gen_random_uuid(),
  gtin text not null check (gtin ~ '^[0-9]{14}$' and gtin <> '00000000000000'),
  product_name text not null check (char_length(btrim(product_name)) between 1 and 150),
  label_text text not null check (octet_length(label_text) between 5 and 6000),
  language text not null check (language in ('en','es','pt','fr','de','it','unknown')),
  label_observed_on date not null,
  reviewed_at timestamptz not null,
  provenance text not null check (char_length(btrim(provenance)) between 1 and 240),
  published_at timestamptz,
  constraint catalog_gtin_checksum check (
    (3*(substr(gtin,1,1)::int+substr(gtin,3,1)::int+substr(gtin,5,1)::int+substr(gtin,7,1)::int+substr(gtin,9,1)::int+substr(gtin,11,1)::int+substr(gtin,13,1)::int)
     +substr(gtin,2,1)::int+substr(gtin,4,1)::int+substr(gtin,6,1)::int+substr(gtin,8,1)::int+substr(gtin,10,1)::int+substr(gtin,12,1)::int+substr(gtin,14,1)::int) % 10=0),
  unique(gtin,language,label_observed_on)
);
create index suvali_catalog_exact on public.suvali_product_catalog(gtin,reviewed_at desc) where published_at is not null;
alter table public.suvali_product_catalog enable row level security;
revoke all on public.suvali_product_catalog from public,anon,authenticated;
grant select on public.suvali_product_catalog to anon,authenticated;
create policy product_catalog_published_only on public.suvali_product_catalog for select to anon,authenticated using (published_at is not null);
