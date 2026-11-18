-- REVIEW ONLY: not applied by this audit. Run in staging, then explicitly approve
-- production execution. Adds the two optional fields already offered by the editor.
-- Existing rows receive empty tags and featured=false. RLS and roles are unchanged.
begin;
alter table public.posts
    add column if not exists tags text[] not null default '{}',
    add column if not exists featured boolean not null default false;
commit;
