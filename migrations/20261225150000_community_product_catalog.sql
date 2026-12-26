-- Explicitly opted-in, revocable contributions to a shared product catalog.
-- The private label remains the source of truth; no photos, identities, profiles
-- or new copies of label text are stored in this contribution table.
create table public.suvali_community_contributions (
  label_id uuid primary key references public.suvali_product_labels(id) on delete cascade,
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  gtin text not null check (gtin ~ '^[0-9]{14}$' and gtin <> '00000000000000'),
  contributed_at timestamptz not null default now(),
  expires_at timestamptz not null,
  unique(owner_id,gtin) -- one vote for the exact product per account, not per profile/scan
);
create index suvali_community_exact on public.suvali_community_contributions(gtin);
create index suvali_community_expiry on public.suvali_community_contributions(expires_at);
alter table public.suvali_community_contributions enable row level security;
revoke all on public.suvali_community_contributions from public,anon,authenticated;
grant select(label_id,gtin,contributed_at,expires_at),delete on public.suvali_community_contributions to authenticated;
grant insert(label_id) on public.suvali_community_contributions to authenticated;
create policy community_contribution_read_own on public.suvali_community_contributions for select to authenticated using(owner_id=(select auth.uid()));
create policy community_contribution_create_own on public.suvali_community_contributions for insert to authenticated with check(owner_id=(select auth.uid()));
create policy community_contribution_withdraw_own on public.suvali_community_contributions for delete to authenticated using(owner_id=(select auth.uid()));

-- Validation and bounded admission. The narrowly scoped trigger is privileged
-- solely to check verified identity, read the opted-in owner's specified label
-- and enforce shared capacity across accounts. It cannot be called via RPC.
create function allerlens_private.admit_community_contribution() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  observation public.suvali_product_labels%rowtype;
begin
  if auth.uid() is null or new.owner_id is distinct from auth.uid() then
    raise exception 'Sign in to contribute' using errcode='42501';
  end if;
  if not exists(select 1 from auth."user" u where u.id=new.owner_id and u."emailVerified" is true) then
    raise exception 'Verify your email before contributing' using errcode='42501';
  end if;
  select * into observation from public.suvali_product_labels where id=new.label_id and owner_id=auth.uid();
  if not found then
    raise exception 'Choose your own saved label' using errcode='42501';
  end if;
  -- Only recent optical label readings: no hand-entered, sample, guessed or
  -- evidently truncated text. Browser flags are untrusted; these are structural
  -- checks, not proof a genuine package was photographed.
  if observation.reading_source not in ('device','nova','device+nova')
     or observation.language not in ('en','es','pt','fr','de','it')
     or observation.captured_at < now() - interval '90 days'
     or observation.label_text !~* '^[[:space:]]*(ingredients?|ingredientes?|ingrédients?|zutaten|ingredienti)[[:space:]]*[:：][[:space:]]*[^[:space:]]{2,}'
     or observation.label_text !~ '[.!?][[:space:]]*$'
     or observation.label_text ~* '(\[illegible\]|\[unreadable\]|\[cropped\]|\[unclear\]|�|…|\.\.\.|\?\?|https?://|www\.|[[:alnum:]_.%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,})'
     or exists (
       select 1 from pg_catalog.regexp_split_to_table(observation.label_text,E'\\n') as part(line)
       where part.line !~* '^[[:space:]]*(ingredients?|ingredientes?|ingrédients?|zutaten|ingredienti|may[[:space:]]|possibly[[:space:]]|contains?|allergen|allergy[[:space:]]|this[[:space:]]product[[:space:]]|manufactured[[:space:]]|produced[[:space:]]|made[[:space:]]|processed[[:space:]]|packed[[:space:]]|uses?[[:space:]]|shares?[[:space:]]|shared[[:space:]]|pode[[:space:]]conter|contém|alérgicos|puede[[:space:]]contener|contiene|alérgenos|peut[[:space:]]contenir|contient|allergènes|kann[[:space:]]|enthält|pu[òo][[:space:]]contenere)'
     )
     or (length(observation.label_text)-length(replace(observation.label_text,'(','')))<>(length(observation.label_text)-length(replace(observation.label_text,')','')))
  then
    raise exception 'A recent complete optical ingredient label with a supported language is required' using errcode='23514';
  end if;
  new.gtin := observation.gtin;
  new.contributed_at := now();
  new.expires_at := observation.captured_at + interval '90 days';
  -- One serialized admission check; no cross-account data is returned.
  perform pg_catalog.pg_advisory_xact_lock(822731094);
  -- Expired opt-in metadata is discarded, never original private labels.
  delete from public.suvali_community_contributions where expires_at<=now();
  if (select count(*) from public.suvali_community_contributions)>=5000 then
    raise exception 'Community catalog contribution capacity reached' using errcode='23514';
  end if;
  if (select count(*) from public.suvali_community_contributions where owner_id=auth.uid())>=30 then
    raise exception 'Account contribution limit reached' using errcode='23514';
  end if;
  if (select count(*) from public.suvali_community_contributions where gtin=new.gtin)>=20 then
    raise exception 'Barcode contribution capacity reached' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger suvali_community_admission before insert on public.suvali_community_contributions
for each row execute function allerlens_private.admit_community_contribution();
revoke all on function allerlens_private.admit_community_contribution() from public,anon,authenticated;

-- Deliberately public exact-barcode aggregate of *explicitly shared* readings.
-- PRIVILEGE BOUNDARY: the only outputs are count, state, recent observations
-- and (when >= 2 distinct verified accounts agree) ingredient/advisory wording.
-- Private labels without consent, identity, names and profiles never leave
-- their owner. No raw pending text or identifiers are served. Read-time
-- expiration, withdrawal and conflicts take effect immediately, without jobs.
create function public.suvali_community_product(p_gtin text)
returns table(gtin text, report_count integer, state text, label_text text, language text, last_observed_on date)
language sql stable security definer set search_path = '' as $$
  with eligible as (
    select l.label_text,l.language,l.captured_at,
      lower(regexp_replace(btrim(l.label_text),'[[:space:]]+',' ','g')) as normalized
    from public.suvali_community_contributions c
    join public.suvali_product_labels l on l.id=c.label_id and l.owner_id=c.owner_id and l.gtin=c.gtin
    join auth."user" u on u.id=c.owner_id and u."emailVerified" is true
    where p_gtin ~ '^[0-9]{14}$' and c.gtin=p_gtin and c.expires_at>now()
      and l.captured_at>=now()-interval '90 days'
  ), tally as (
    select count(*)::integer as n,count(distinct (normalized,language)) as variants,
      max(captured_at)::date as observed from eligible
  )
  select p_gtin,t.n,
    case when t.variants>1 then 'conflict' when t.n>=2 then 'corroborated' else 'pending' end,
    case when t.n>=2 and t.variants=1 then (select e.label_text from eligible e order by e.captured_at desc,e.label_text limit 1) else null end,
    case when t.n>=2 and t.variants=1 then (select e.language from eligible e limit 1) else null end,
    t.observed
  from tally t where t.n>0
$$;
revoke all on function public.suvali_community_product(text) from public,anon,authenticated;
grant execute on function public.suvali_community_product(text) to anon,authenticated;
