begin;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
select b,b,false,4000000,array['image/jpeg'] from unnest(array['food-scans','avatars','analysis-overlays','nutrition-labels']) b;
-- Only a trusted route re-encodes then writes. No direct insert/update grants to clients.
create policy own_photos on storage.objects for select to authenticated
using(bucket_id in ('food-scans','avatars','analysis-overlays','nutrition-labels') and (storage.foldername(name))[1]=(select auth.uid()::text));
create policy remove_photos on storage.objects for delete to authenticated
using(bucket_id in ('food-scans','avatars','analysis-overlays','nutrition-labels') and (storage.foldername(name))[1]=(select auth.uid()::text));
commit;
