-- Migration 006: Storage Receipt Isolation, Metadata Forgery Prevention & Payment Rejection Hardening
-- Applied to Staging project qeualesnvhmrgjjnbozj per explicit ChatGPT authorization

-- 1. Add rejection_reason to public.customer_payments
ALTER TABLE public.customer_payments 
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

-- 2. Revoke direct client UPDATE/DELETE on public.customer_payments from anonymous users and PUBLIC
-- Authenticated updates remain strictly governed by RLS policy admin_customer_payments_update (get_user_role() = 'admin')
REVOKE UPDATE, DELETE ON public.customer_payments FROM anon;
REVOKE UPDATE, DELETE ON public.customer_payments FROM PUBLIC;

-- 3. Eliminate Writer Metadata Forgery: Harden writer_order_files_insert
DROP POLICY IF EXISTS "writer_order_files_insert" ON public.order_files;

CREATE POLICY "writer_order_files_insert" ON public.order_files
  FOR INSERT TO authenticated
  WITH CHECK (
    public.get_user_role() = 'writer'
    AND uploaded_by = auth.uid()
    AND file_type = 'submission'
    AND order_id IN (
      SELECT id FROM public.orders 
      WHERE writer_id IN (
        SELECT id FROM public.writers WHERE profile_id = auth.uid()
      )
    )
    AND storage_path LIKE (order_id::text || '/submission/%')
  );

-- 4. Replace writer storage SELECT policy with authoritative metadata join
DROP POLICY IF EXISTS "writer_storage_order_files_select" ON storage.objects;

CREATE POLICY "writer_storage_order_files_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'order-files' 
    AND public.get_user_role() = 'writer'
    AND (
      name IN (
        SELECT f.storage_path 
        FROM public.order_files f
        JOIN public.orders o ON o.id = f.order_id
        JOIN public.writers w ON w.id = o.writer_id
        WHERE w.profile_id = auth.uid()
          AND f.file_type IN (
            'instruction', 
            'reference', 
            'submission', 
            'quality_check', 
            'delivery'
          )
      )
    )
  );

-- 5. Harden writer storage INSERT policy on storage.objects
DROP POLICY IF EXISTS "writer_storage_order_files_insert" ON storage.objects;

CREATE POLICY "writer_storage_order_files_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'order-files'
    AND public.get_user_role() = 'writer'
    AND SPLIT_PART(name, '/', 2) = 'submission'
    AND SPLIT_PART(name, '/', 1)::uuid IN (
      SELECT id FROM public.orders 
      WHERE writer_id IN (
        SELECT id FROM public.writers WHERE profile_id = auth.uid()
      )
    )
  );

-- 6. Audit Comment
COMMENT ON COLUMN public.customer_payments.rejection_reason IS 'Audited rejection reason provided by admin when declining a customer payment claim';
