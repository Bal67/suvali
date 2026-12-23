-- Add bounded profile preferences. Existing names, allergens, scans, ownership and policies remain unchanged.
alter table public.allerlens_profiles
  add column avatar_theme text not null default 'peach' check (avatar_theme in ('peach','lavender','plum','rose','sage','sand')),
  add column relationship text not null default 'family' check (relationship in ('family','child','partner','parent','sibling','friend','other')),
  add column card_language text not null default 'en' check (card_language in ('en','pt','es'));
-- Existing authenticated table-level grants and owner-only RLS remain applicable.
