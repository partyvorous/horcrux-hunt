-- Images for clues and missions, uploaded from the rich text editor in the control room.
--
-- A public storage bucket: anyone with the link can see an image (players need to, and they are
-- not signed in), but only signed-in admins can add, replace or delete them. The editor shrinks
-- photos before uploading, and the bucket refuses anything that is not a picture or is over 6 MB.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hunt-media', 'hunt-media', true, 6291456,
        array['image/webp', 'image/jpeg', 'image/png', 'image/gif'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "hunt media: admins add" on storage.objects;
drop policy if exists "hunt media: admins change" on storage.objects;
drop policy if exists "hunt media: admins remove" on storage.objects;

create policy "hunt media: admins add" on storage.objects
  for insert to authenticated with check (bucket_id = 'hunt-media');
create policy "hunt media: admins change" on storage.objects
  for update to authenticated using (bucket_id = 'hunt-media') with check (bucket_id = 'hunt-media');
create policy "hunt media: admins remove" on storage.objects
  for delete to authenticated using (bucket_id = 'hunt-media');
