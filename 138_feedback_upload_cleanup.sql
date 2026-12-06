create policy "submitters can clean up their own feedback uploads"
  on storage.objects for delete to authenticated
  using (bucket_id = 'feedback-images' and owner_id = (select auth.uid())::text);
