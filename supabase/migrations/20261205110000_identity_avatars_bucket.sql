-- Identity & Access: the private avatars Storage bucket (ADR-067).
-- Owner: Ishant. One file per person, at <user_id>/avatar.jpg. No table, no column on
-- profiles: the app asks for the path and shows initials when there is no file.
--
-- Only the person can read, write or delete their own file. Not the organisation's owner
-- either: a face is personal data and colleagues do not see it yet (ADR-067 A4).
-- The policy names the whole path, not just the folder, so a second file or a differently
-- named file in the person's folder is refused.
--
-- Storage itself enforces the 512 KB and JPEG-only limits on upload.
-- Insert, update and select together let the phone replace the file with upsert.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 524288, array['image/jpeg'])
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy avatars_objects_select on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and name = auth.uid()::text || '/avatar.jpg');

create policy avatars_objects_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and name = auth.uid()::text || '/avatar.jpg');

create policy avatars_objects_update on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and name = auth.uid()::text || '/avatar.jpg')
  with check (bucket_id = 'avatars' and name = auth.uid()::text || '/avatar.jpg');

create policy avatars_objects_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and name = auth.uid()::text || '/avatar.jpg');
