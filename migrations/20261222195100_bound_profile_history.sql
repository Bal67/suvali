-- Keep the Basic plan footprint bounded for ordinary use, including direct API writes.
create schema if not exists allerlens_private;
revoke all on schema allerlens_private from public, anon, authenticated;
create function allerlens_private.enforce_profile_limit() returns trigger
language plpgsql security invoker set search_path = public, pg_catalog as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.owner_id, 173));
  if (select count(*) from public.allerlens_profiles where owner_id=new.owner_id) >= 8 then
    raise exception 'Profile limit reached' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger allerlens_profile_limit before insert on public.allerlens_profiles
for each row execute function allerlens_private.enforce_profile_limit();
create function allerlens_private.prune_profile_history() returns trigger
language plpgsql security invoker set search_path = public, pg_catalog as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.profile_id::text, 197));
  delete from public.allerlens_scans
  where owner_id=new.owner_id and profile_id=new.profile_id and id in
  (select id from public.allerlens_scans
   where owner_id=new.owner_id and profile_id=new.profile_id
   order by created_at desc, id desc offset 40);
  return new;
end;
$$;
create trigger allerlens_prune_scans after insert on public.allerlens_scans
for each row execute function allerlens_private.prune_profile_history();
revoke all on function allerlens_private.enforce_profile_limit(), allerlens_private.prune_profile_history() from public, anon, authenticated;
