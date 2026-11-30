-- Migration 007: Enquiry Attachments Storage Isolation
-- Applied to Staging project qeualesnvhmrgjjnbozj per Phase 4/6 authorization
-- Enables anonymous and authenticated visitors to upload customer assignment briefs
-- Strictly constrained to the enquiries/{enquiry_id}/attachment/* path prefix
-- Anonymous SELECT, UPDATE, and DELETE remain strictly denied (write-only quarantine)

DROP POLICY IF EXISTS "public_storage_enquiry_attachments_insert" ON storage.objects;

CREATE POLICY "public_storage_enquiry_attachments_insert" ON storage.objects
FOR INSERT TO anon, authenticated
WITH CHECK (
  bucket_id = 'order-files'
  AND SPLIT_PART(name, '/', 1) = 'enquiries'
  AND SPLIT_PART(name, '/', 3) = 'attachment'
);
