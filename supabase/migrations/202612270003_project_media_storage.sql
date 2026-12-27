-- Public project images with authenticated administrator write access.
-- Existing bucket settings must be reviewed rather than silently changed.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'project-media',
  'project-media',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do nothing;

do $$
declare
  current_bucket storage.buckets%rowtype;
begin
  select * into current_bucket
  from storage.buckets
  where id = 'project-media';

  if not found then
    raise exception 'project-media bucket was not created';
  end if;

  if current_bucket.name is distinct from 'project-media'
     or current_bucket.public is distinct from true
     or current_bucket.file_size_limit is distinct from 5242880
     or current_bucket.allowed_mime_types is distinct from array['image/jpeg', 'image/png', 'image/webp']::text[] then
    raise exception 'Existing project-media bucket settings differ from the reviewed public 5 MB image-only configuration';
  end if;
end $$;

-- Recreate only the three policies owned by this migration so reruns retain
-- the same administrator-only write checks. Other Storage policies require
-- a separate catalog review because permissive policies are OR-combined.
drop policy if exists "Project media insert by administrators" on storage.objects;
create policy "Project media insert by administrators"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'project-media'
    and public.has_role(auth.uid(), 'admin'::public.app_role)
  );

drop policy if exists "Project media update by administrators" on storage.objects;
create policy "Project media update by administrators"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'project-media'
    and public.has_role(auth.uid(), 'admin'::public.app_role)
  )
  with check (
    bucket_id = 'project-media'
    and public.has_role(auth.uid(), 'admin'::public.app_role)
  );

drop policy if exists "Project media delete by administrators" on storage.objects;
create policy "Project media delete by administrators"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'project-media'
    and public.has_role(auth.uid(), 'admin'::public.app_role)
  );

commit;
