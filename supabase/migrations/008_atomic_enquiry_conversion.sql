-- ============================================================
-- Migration 008: Atomic Enquiry Conversion & Storage RLS Hardening
-- Workstream: AH-CUSTOMER-EXPERIENCE-002 (Revision 8 Final)
-- ============================================================

-- ------------------------------------------------------------
-- 1. Storage RLS Hardening: Drop Anonymous Direct INSERT Policy
-- Completely closes Gate 1 (direct unvalidated storage bypass)
-- ------------------------------------------------------------
DROP POLICY IF EXISTS "public_storage_enquiry_attachments_insert" ON storage.objects;

-- ------------------------------------------------------------
-- 2. Partial Unique Index on orders(enquiry_id)
-- Enforces database-level constraint preventing duplicate orders per enquiry
-- ------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_unique_enquiry_id
ON public.orders (enquiry_id)
WHERE enquiry_id IS NOT NULL;

-- ------------------------------------------------------------
-- 3. Atomic Conversion Stored Procedure
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.convert_enquiry_to_order_atomic(
  p_enquiry_id pg_catalog.uuid,
  p_order_code pg_catalog.text,
  p_customer_id pg_catalog.uuid,
  p_customer_rate pg_catalog.int4,
  p_customer_deadline pg_catalog.timestamptz,
  p_internal_deadline pg_catalog.timestamptz,
  p_delivery_method pg_catalog.text,
  p_delivery_address pg_catalog.text DEFAULT NULL,
  p_delivery_notes pg_catalog.text DEFAULT NULL
)
RETURNS TABLE (
  order_id pg_catalog.uuid,
  order_code pg_catalog.text,
  is_new pg_catalog.bool
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_enquiry public.enquiries%ROWTYPE;
  v_order_id pg_catalog.uuid;
  v_customer_total pg_catalog.int4;
  v_existing_order RECORD;
  v_att pg_catalog.jsonb;
  v_storage_path pg_catalog.text;
  v_file_name pg_catalog.text;
  v_expected_prefix pg_catalog.text;
  v_subpath pg_catalog.text;
  v_underscore_pos pg_catalog.int4;
  v_file_uuid_str pg_catalog.text;
  v_sanitized_name pg_catalog.text;
BEGIN
  -- A. Admin Privilege Verification
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Access denied: caller does not have administrative privileges.';
  END IF;

  -- B. Mandatory Input Nullability & Format Validations
  IF p_enquiry_id IS NULL THEN
    RAISE EXCEPTION 'p_enquiry_id is required and cannot be NULL.';
  END IF;

  IF p_order_code IS NULL OR pg_catalog.btrim(p_order_code) = '' THEN
    RAISE EXCEPTION 'p_order_code is required and cannot be empty.';
  END IF;

  IF p_customer_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.customers WHERE id = p_customer_id
  ) THEN
    RAISE EXCEPTION 'Valid customer record not found for customer_id: %', p_customer_id;
  END IF;

  -- Rate Bounds in Paise: ₹10 (1000 paise) to ₹500 (50000 paise)
  IF p_customer_rate IS NULL OR p_customer_rate < 1000 OR p_customer_rate > 50000 THEN
    RAISE EXCEPTION 'Customer rate per page (paise: %) is out of allowed business bounds: ₹10 (1000 paise) to ₹500 (50000 paise).',
      p_customer_rate;
  END IF;

  IF p_customer_deadline IS NULL OR p_internal_deadline IS NULL THEN
    RAISE EXCEPTION 'Customer delivery deadline and internal writer deadline are mandatory.';
  END IF;

  IF p_internal_deadline > p_customer_deadline THEN
    RAISE EXCEPTION 'Internal writer deadline (%) cannot be later than student delivery deadline (%).',
      p_internal_deadline, p_customer_deadline;
  END IF;

  IF p_delivery_method IS NULL OR p_delivery_method NOT IN ('digital_only', 'hand_delivery', 'courier', 'pickup') THEN
    RAISE EXCEPTION 'Invalid delivery method: %. Allowed values: digital_only, hand_delivery, courier, pickup.',
      p_delivery_method;
  END IF;

  -- C. Pessimistic Row Lock
  SELECT * INTO v_enquiry
  FROM public.enquiries
  WHERE id = p_enquiry_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Enquiry record % does not exist.', p_enquiry_id;
  END IF;

  -- D. Exhaustive Conversion Consistency & State Matrix Validation
  SELECT id, public.orders.order_code, public.orders.enquiry_id
  INTO v_existing_order
  FROM public.orders
  WHERE public.orders.enquiry_id = p_enquiry_id;

  IF FOUND THEN
    -- State 1: Fully consistent already-converted state -> return existing order idempotently
    IF v_enquiry.status = 'converted' AND v_enquiry.converted_order_id = v_existing_order.id THEN
      RETURN QUERY SELECT
        v_existing_order.id,
        v_existing_order.order_code,
        false::pg_catalog.bool;
      RETURN;
    END IF;

    -- State 2: Enquiry is marked converted but references a different order ID
    IF v_enquiry.status = 'converted' AND v_enquiry.converted_order_id IS DISTINCT FROM v_existing_order.id THEN
      RAISE EXCEPTION 'Inconsistent state: Enquiry % has converted_order_id % but order % references this enquiry.',
        p_enquiry_id, v_enquiry.converted_order_id, v_existing_order.id;
    END IF;

    -- State 3: Order references enquiry, but enquiry status is NOT converted
    IF v_enquiry.status <> 'converted' THEN
      RAISE EXCEPTION 'Inconsistent state: Order % already references enquiry % but enquiry status is %.',
        v_existing_order.id, p_enquiry_id, v_enquiry.status;
    END IF;
  ELSE
    -- No order row exists referencing this enquiry
    -- State 4: Enquiry claims to be converted, but no corresponding order exists
    IF v_enquiry.status = 'converted' THEN
      RAISE EXCEPTION 'Inconsistent state: Enquiry % is marked converted (order_ref: %) but no matching order exists.',
        p_enquiry_id, v_enquiry.converted_order_id;
    END IF;

    -- State 5: Enquiry has converted_order_id populated while status is not converted
    IF v_enquiry.converted_order_id IS NOT NULL THEN
      RAISE EXCEPTION 'Inconsistent state: Enquiry % has converted_order_id % but status is %.',
        p_enquiry_id, v_enquiry.converted_order_id, v_enquiry.status;
    END IF;
  END IF;

  -- E. Enquiry Status Eligibility Check (with explicit NULL guard)
  IF v_enquiry.status IS NULL OR v_enquiry.status NOT IN ('new', 'quoted') THEN
    RAISE EXCEPTION 'Enquiry % with status "%" is not eligible for conversion. Only "new" or "quoted" enquiries may be converted.',
      p_enquiry_id, COALESCE(v_enquiry.status, 'NULL');
  END IF;

  -- F. Business Page Count & 64-Bit Financial Multiplication
  IF v_enquiry.estimated_pages IS NULL OR v_enquiry.estimated_pages < 1 OR v_enquiry.estimated_pages > 1000 THEN
    RAISE EXCEPTION 'Enquiry % has invalid estimated_pages (%). Allowed range: 1 to 1000 pages.',
      p_enquiry_id, v_enquiry.estimated_pages;
  END IF;

  -- 64-bit integer multiplication before cast to int4
  IF (v_enquiry.estimated_pages::pg_catalog.int8 * p_customer_rate::pg_catalog.int8) > 2147483647::pg_catalog.int8 THEN
    RAISE EXCEPTION 'Calculated customer total exceeds maximum 32-bit integer boundary.';
  END IF;

  v_customer_total := (v_enquiry.estimated_pages::pg_catalog.int8 * p_customer_rate::pg_catalog.int8)::pg_catalog.int4;

  -- G. Strict JSONB Attachment Validation (Count <= 10, Literal Dot, Allowed Extensions)
  v_expected_prefix := 'enquiries/' || v_enquiry.id::pg_catalog.text || '/attachment/';

  IF v_enquiry.attachments IS NOT NULL THEN
    IF pg_catalog.jsonb_typeof(v_enquiry.attachments) <> 'array' THEN
      RAISE EXCEPTION 'Enquiry % attachments field must be a valid JSON array.', p_enquiry_id;
    END IF;

    -- Enforce maximum attachment count ceiling (<= 10)
    IF pg_catalog.jsonb_array_length(v_enquiry.attachments) > 10 THEN
      RAISE EXCEPTION 'An enquiry cannot contain more than 10 attachments (found: %).',
        pg_catalog.jsonb_array_length(v_enquiry.attachments);
    END IF;

    -- Validate array elements using explicit alias AS a(value)
    FOR v_att IN
      SELECT a.value
      FROM pg_catalog.jsonb_array_elements(v_enquiry.attachments) AS a(value)
    LOOP
      IF pg_catalog.jsonb_typeof(v_att) <> 'object' THEN
        RAISE EXCEPTION 'Enquiry % contains non-object attachment element.', p_enquiry_id;
      END IF;

      v_storage_path := v_att->>'storage_path';
      v_file_name := v_att->>'file_name';

      IF v_storage_path IS NULL OR pg_catalog.btrim(v_storage_path) = '' THEN
        RAISE EXCEPTION 'Enquiry % attachment entry missing required storage_path.', p_enquiry_id;
      END IF;

      IF v_file_name IS NULL OR pg_catalog.btrim(v_file_name) = '' THEN
        RAISE EXCEPTION 'Enquiry % attachment entry missing required file_name.', p_enquiry_id;
      END IF;

      -- Enforce strict category & prefix boundary
      IF NOT (v_storage_path LIKE (v_expected_prefix || '%')) THEN
        RAISE EXCEPTION 'Attachment path % violates storage boundary for enquiry %.',
          v_storage_path, p_enquiry_id;
      END IF;

      -- Extract file key: {file_uuid}_{sanitized_filename}
      v_subpath := pg_catalog.substring(v_storage_path, pg_catalog.length(v_expected_prefix) + 1);

      -- Prohibit subdirectories, single backslashes via chr(92), traversal sequences
      IF pg_catalog.length(v_subpath) = 0
         OR pg_catalog.strpos(v_subpath, '/') > 0
         OR pg_catalog.strpos(v_subpath, pg_catalog.chr(92)) > 0
         OR v_storage_path LIKE '%..%' THEN
        RAISE EXCEPTION 'Attachment path % contains invalid nested separators or path traversal.', v_storage_path;
      END IF;

      -- Validate UUID prefix structure: {uuid}_
      v_underscore_pos := pg_catalog.strpos(v_subpath, '_');
      IF v_underscore_pos <= 1 THEN
        RAISE EXCEPTION 'Attachment path % missing required UUID prefix separator.', v_storage_path;
      END IF;

      v_file_uuid_str := pg_catalog.substring(v_subpath, 1, v_underscore_pos - 1);
      v_sanitized_name := pg_catalog.substring(v_subpath, v_underscore_pos + 1);

      -- Validate 36-character UUID format (8-4-4-4-12 hex)
      IF v_file_uuid_str !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'Attachment path % contains invalid file UUID prefix: %', v_storage_path, v_file_uuid_str;
      END IF;

      -- Validate sanitized filename with literal dot escaping and strict extension allowlist
      -- Allowed extensions: pdf, doc, docx, jpg, jpeg, png (case-insensitive)
      IF v_sanitized_name !~* '^[a-zA-Z0-9_-]+\\.(pdf|doc|docx|jpg|jpeg|png)$' THEN
        RAISE EXCEPTION 'Attachment path % contains non-conforming filename or unpermitted extension: %',
          v_storage_path, v_sanitized_name;
      END IF;

      -- Verify stored file_name matches the sanitized filename portion
      IF v_file_name <> v_sanitized_name THEN
        RAISE EXCEPTION 'Mismatch between metadata file_name (%) and storage filename (%) in enquiry %.',
          v_file_name, v_sanitized_name, p_enquiry_id;
      END IF;

      -- Verify that the object actually exists in storage.objects in bucket 'order-files'
      IF NOT EXISTS (
        SELECT 1 FROM storage.objects
        WHERE bucket_id = 'order-files'
          AND name = v_storage_path
      ) THEN
        RAISE EXCEPTION 'Attachment object does not exist in storage: % (bucket: order-files)', v_storage_path;
      END IF;
    END LOOP;

    -- Detect duplicate storage_path within JSONB array
    IF (
      SELECT pg_catalog.count(DISTINCT a.value->>'storage_path')
      FROM pg_catalog.jsonb_array_elements(v_enquiry.attachments) AS a(value)
    ) <> pg_catalog.jsonb_array_length(v_enquiry.attachments) THEN
      RAISE EXCEPTION 'Duplicate storage_path detected within enquiry % attachments array.', p_enquiry_id;
    END IF;
  END IF;

  -- Generate primary order UUID
  v_order_id := gen_random_uuid();

  -- H. Atomic Order Insertion with Concurrency-Safe Constraint Handling
  BEGIN
    INSERT INTO public.orders (
      id,
      order_code,
      customer_id,
      enquiry_id,
      subject,
      page_count,
      customer_rate_per_page,
      customer_total,
      writer_id,
      writer_rate_per_page,
      writer_total,
      gross_commission,
      customer_deadline,
      internal_deadline,
      status,
      delivery_method,
      delivery_address,
      delivery_notes
    ) VALUES (
      v_order_id,
      p_order_code,
      p_customer_id,
      p_enquiry_id,
      v_enquiry.subject,
      v_enquiry.estimated_pages,
      p_customer_rate,
      v_customer_total,
      NULL,
      NULL,
      0,
      0,
      p_customer_deadline,
      p_internal_deadline,
      'awaiting_advance',
      p_delivery_method,
      p_delivery_address,
      p_delivery_notes
    );
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'Order creation failed: Unique constraint violation (order_code % or enquiry_id % already exists).',
        p_order_code, p_enquiry_id;
  END;

  -- I. Status History Record
  INSERT INTO public.order_status_history (
    order_id,
    previous_status,
    new_status,
    changed_by,
    note
  ) VALUES (
    v_order_id,
    NULL,
    'awaiting_advance',
    auth.uid(),
    'Order created from converted enquiry'
  );

  -- J. Transfer Validated Attachment Metadata to public.order_files
  IF v_enquiry.attachments IS NOT NULL AND pg_catalog.jsonb_array_length(v_enquiry.attachments) > 0 THEN
    FOR v_att IN
      SELECT a.value
      FROM pg_catalog.jsonb_array_elements(v_enquiry.attachments) AS a(value)
    LOOP
      INSERT INTO public.order_files (
        order_id,
        file_name,
        storage_path,
        file_type,
        uploaded_by
      ) VALUES (
        v_order_id,
        v_att->>'file_name',
        v_att->>'storage_path',
        'instruction',
        auth.uid()
      );
    END LOOP;
  END IF;

  -- K. Update Enquiry to Converted
  UPDATE public.enquiries
  SET
    status = 'converted',
    converted_order_id = v_order_id
  WHERE id = p_enquiry_id;

  -- L. Return Minimal Safe Tuple (order_id, order_code, is_new)
  RETURN QUERY SELECT
    v_order_id,
    p_order_code,
    true::pg_catalog.bool;
END;
$$;

-- ------------------------------------------------------------
-- 4. Execution Grants (Explicit REVOKE from anon and PUBLIC)
-- ------------------------------------------------------------
REVOKE ALL ON FUNCTION public.convert_enquiry_to_order_atomic(
  pg_catalog.uuid, pg_catalog.text, pg_catalog.uuid, pg_catalog.int4,
  pg_catalog.timestamptz, pg_catalog.timestamptz, pg_catalog.text,
  pg_catalog.text, pg_catalog.text
) FROM PUBLIC;

REVOKE ALL ON FUNCTION public.convert_enquiry_to_order_atomic(
  pg_catalog.uuid, pg_catalog.text, pg_catalog.uuid, pg_catalog.int4,
  pg_catalog.timestamptz, pg_catalog.timestamptz, pg_catalog.text,
  pg_catalog.text, pg_catalog.text
) FROM anon;

GRANT EXECUTE ON FUNCTION public.convert_enquiry_to_order_atomic(
  pg_catalog.uuid, pg_catalog.text, pg_catalog.uuid, pg_catalog.int4,
  pg_catalog.timestamptz, pg_catalog.timestamptz, pg_catalog.text,
  pg_catalog.text, pg_catalog.text
) TO authenticated;
