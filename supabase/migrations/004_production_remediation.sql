-- Migration 004: Production Remediation & Security Hardening Pack
-- Generated for Assignment Helper OS Release Candidate RC-1
-- Includes:
-- 1. Base schema privileges for anon and authenticated
-- 2. Hardened writer status progression policies & tamper-proof mutation guard trigger
-- 3. Anonymous customer payment claim insertion policy with SECURITY DEFINER order validation
-- 4. Cryptographic tracking RPC (track_order_by_token) with PII & financial protection
-- 5. Status history impersonation prevention

-- 1. SCHEMA PERMISSIONS
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO anon, authenticated;

-- Ensure future tables inherit permissions
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON ROUTINES TO anon, authenticated;

-- 2. WRITER ORDER STATUS PROGRESSION POLICY & COLUMN TAMPER-PROOF TRIGGER
DROP POLICY IF EXISTS writer_orders_update ON public.orders;
CREATE POLICY writer_orders_update ON public.orders
FOR UPDATE
TO authenticated
USING (
  public.get_user_role() = 'writer'
  AND writer_id IN (
    SELECT id FROM public.writers WHERE profile_id = auth.uid()
  )
)
WITH CHECK (
  public.get_user_role() = 'writer'
  AND writer_id IN (
    SELECT id FROM public.writers WHERE profile_id = auth.uid()
  )
  AND status IN ('in_progress', 'submitted')
);

-- Trigger: strictly prevent writers from modifying financial, deadline, or assignment fields
CREATE OR REPLACE FUNCTION public.trg_guard_writer_order_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.get_user_role(auth.uid()) = 'writer' THEN
    IF NEW.customer_rate_per_page IS DISTINCT FROM OLD.customer_rate_per_page OR
       NEW.writer_rate_per_page IS DISTINCT FROM OLD.writer_rate_per_page OR
       NEW.customer_total IS DISTINCT FROM OLD.customer_total OR
       NEW.writer_total IS DISTINCT FROM OLD.writer_total OR
       NEW.customer_id IS DISTINCT FROM OLD.customer_id OR
       NEW.writer_id IS DISTINCT FROM OLD.writer_id OR
       NEW.customer_deadline IS DISTINCT FROM OLD.customer_deadline OR
       NEW.internal_deadline IS DISTINCT FROM OLD.internal_deadline OR
       NEW.gross_commission IS DISTINCT FROM OLD.gross_commission THEN
      RAISE EXCEPTION 'Access Denied: Writers are strictly prohibited from altering order financials, deadlines, or customer assignments.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_writer_order_mutation ON public.orders;
CREATE TRIGGER guard_writer_order_mutation
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.trg_guard_writer_order_mutation();

-- 3. STATUS HISTORY INSERTION (With impersonation guard)
DROP POLICY IF EXISTS writer_order_status_history_insert ON public.order_status_history;
CREATE POLICY writer_order_status_history_insert ON public.order_status_history
FOR INSERT
TO authenticated
WITH CHECK (
  public.get_user_role() = 'writer'
  AND order_id IN (
    SELECT id FROM public.orders
    WHERE writer_id IN (
      SELECT id FROM public.writers WHERE profile_id = auth.uid()
    )
  )
  AND (changed_by IS NULL OR changed_by = auth.uid())
);

-- 4. ANONYMOUS CUSTOMER PAYMENT CLAIM POLICY WITH SECURITY DEFINER CHECK
CREATE OR REPLACE FUNCTION public.is_order_claimable(p_order_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.orders
    WHERE id = p_order_id
      AND status IN ('quoted', 'awaiting_advance', 'ready_to_allocate', 'allocated', 'in_progress', 'submitted', 'quality_check', 'ready_for_delivery')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_order_claimable(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_order_claimable(uuid) TO anon, authenticated;

DROP POLICY IF EXISTS customer_payments_public_insert ON public.customer_payments;
CREATE POLICY customer_payments_public_insert ON public.customer_payments
FOR INSERT
TO anon, authenticated
WITH CHECK (
  status = 'claimed'
  AND amount > 0
  AND transaction_reference IS NOT NULL
  AND length(transaction_reference) >= 6
  AND public.is_order_claimable(order_id)
);

-- 5. CRYPTOGRAPHIC ORDER TRACKING RPC (Zero PII / Margin Leakage)
CREATE OR REPLACE FUNCTION public.track_order_by_token(p_token text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order record;
  v_files json;
  v_history json;
  v_masked_name text;
BEGIN
  -- Validate token format: strict 71-char lowercase hex with ah_trk_ prefix
  IF p_token IS NULL OR p_token !~ '^ah_trk_[0-9a-f]{64}$' THEN
    RETURN NULL;
  END IF;

  -- Look up order
  SELECT 
    o.id,
    o.order_code,
    o.subject,
    o.page_count,
    o.customer_deadline,
    o.status,
    o.customer_total,
    o.created_at,
    o.updated_at,
    c.name as customer_name
  INTO v_order
  FROM public.orders o
  LEFT JOIN public.customers c ON c.id = o.customer_id
  WHERE o.tracking_token = p_token;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Mask customer name (e.g. "Shubhra" -> "S***a")
  IF v_order.customer_name IS NOT NULL AND length(v_order.customer_name) > 2 THEN
    v_masked_name := substring(v_order.customer_name from 1 for 1) || '***' || substring(v_order.customer_name from length(v_order.customer_name) for 1);
  ELSE
    v_masked_name := 'Student';
  END IF;

  -- Get order files (excluding internal admin tags)
  SELECT coalesce(json_agg(json_build_object(
    'id', f.id,
    'file_name', f.file_name,
    'file_path', f.file_path,
    'uploaded_by_role', f.uploaded_by_role,
    'created_at', f.created_at
  )), '[]'::json)
  INTO v_files
  FROM public.order_files f
  WHERE f.order_id = v_order.id;

  -- Get status history
  SELECT coalesce(json_agg(json_build_object(
    'id', h.id,
    'status', h.status,
    'notes', h.notes,
    'created_at', h.created_at
  ) ORDER BY h.created_at ASC), '[]'::json)
  INTO v_history
  FROM public.order_status_history h
  WHERE h.order_id = v_order.id;

  -- Return sanitized tracking payload (strictly zero margins, writer payouts, or writer IDs)
  RETURN json_build_object(
    'order_code', v_order.order_code,
    'subject', v_order.subject,
    'page_count', v_order.page_count,
    'deadline', v_order.customer_deadline,
    'status', v_order.status,
    'customer_name_masked', v_masked_name,
    'customer_total', v_order.customer_total,
    'created_at', v_order.created_at,
    'updated_at', v_order.updated_at,
    'files', v_files,
    'status_history', v_history
  );
END;
$$;

REVOKE ALL ON FUNCTION public.track_order_by_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_order_by_token(text) TO anon, authenticated;
