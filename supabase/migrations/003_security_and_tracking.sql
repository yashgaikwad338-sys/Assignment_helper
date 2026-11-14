-- ============================================================
-- 003_security_and_tracking.sql
-- Security Hardening: 256-bit CSPRNG Tracking Tokens, Duplicate UTR Protection, and Storage RLS
-- ============================================================

-- Ensure pgcrypto is available for cryptographically secure random bytes
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- --------------------------------------------------------
-- 1. Helper Function: 256-bit Cryptographically Secure Token Generator
-- --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.generate_tracking_token()
RETURNS TEXT AS $$
BEGIN
  -- 32 bytes from CSPRNG encoded as hex (64 chars, 256 bits of true entropy)
  RETURN 'ah_trk_' || encode(gen_random_bytes(32), 'hex');
EXCEPTION WHEN OTHERS THEN
  -- Fallback using dual UUID v4 if pgcrypto schema differs
  RETURN 'ah_trk_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- --------------------------------------------------------
-- 2. Tracking Tokens on public.orders
-- --------------------------------------------------------
ALTER TABLE public.orders 
  ADD COLUMN IF NOT EXISTS tracking_token TEXT UNIQUE;

-- Backfill any existing orders with a cryptographically secure token
UPDATE public.orders 
SET tracking_token = public.generate_tracking_token()
WHERE tracking_token IS NULL;

-- Make tracking_token DEFAULT public.generate_tracking_token()
ALTER TABLE public.orders
  ALTER COLUMN tracking_token SET DEFAULT public.generate_tracking_token();

CREATE INDEX IF NOT EXISTS idx_orders_tracking_token ON public.orders (tracking_token);

-- --------------------------------------------------------
-- 3. Duplicate Confirmed UTR Protection
-- Strictly blocks two confirmed payments from sharing the same non-empty UTR
-- --------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_customer_payments_confirmed_utr 
  ON public.customer_payments (transaction_reference) 
  WHERE status = 'confirmed' AND transaction_reference IS NOT NULL AND transaction_reference != '';

-- --------------------------------------------------------
-- 4. Storage Bucket & Policies for 'order-files'
-- Ensure private storage with least-privilege RLS
-- --------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'order-files',
  'order-files',
  false, -- Strictly PRIVATE bucket
  26214400, -- 25MB file size limit in bytes
  ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png',
    'text/plain',
    'application/zip'
  ]
)
ON CONFLICT (id) DO UPDATE SET 
  public = false,
  file_size_limit = 26214400;

-- Storage object RLS: Admin full access
CREATE POLICY "admin_storage_order_files_all" ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'order-files' AND public.get_user_role() = 'admin'
  )
  WITH CHECK (
    bucket_id = 'order-files' AND public.get_user_role() = 'admin'
  );

-- Storage object RLS: Writers can view authorized files on their assigned orders
CREATE POLICY "writer_storage_order_files_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'order-files' 
    AND public.get_user_role() = 'writer'
    AND (
      -- Path convention: {order_id}/{file_type}/{file_name}
      SPLIT_PART(name, '/', 1)::uuid IN (
        SELECT id FROM public.orders WHERE writer_id IN (
          SELECT id FROM public.writers WHERE profile_id = auth.uid()
        )
      )
    )
  );

-- Storage object RLS: Writers can only upload their own submissions
CREATE POLICY "writer_storage_order_files_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'order-files'
    AND public.get_user_role() = 'writer'
    AND SPLIT_PART(name, '/', 2) = 'submission'
    AND SPLIT_PART(name, '/', 1)::uuid IN (
      SELECT id FROM public.orders WHERE writer_id IN (
        SELECT id FROM public.writers WHERE profile_id = auth.uid()
      )
    )
  );
