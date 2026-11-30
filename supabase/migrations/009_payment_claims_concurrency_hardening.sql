-- Migration 009: Payment Claims Concurrency, UTR Uniqueness & Atomic Verification Hardening (Revision 2)
-- Environment: Staging project qeualesnvhmrgjjnbozj
-- Note: Submitting to ChatGPT Recall for formal review and authorization before staging execution.

-- 1. Preflight Diagnostic Check for Existing Duplicate Active UTRs
-- Aborts migration if duplicate transaction_reference values exist across 'claimed' and 'confirmed' records.
DO $$
DECLARE
  v_dup_count INTEGER;
  v_dup_samples TEXT;
BEGIN
  SELECT COUNT(*), string_agg(transaction_reference, ', ')
  INTO v_dup_count, v_dup_samples
  FROM (
    SELECT transaction_reference
    FROM public.customer_payments
    WHERE status IN ('claimed', 'confirmed')
      AND transaction_reference IS NOT NULL
    GROUP BY transaction_reference
    HAVING COUNT(*) > 1
    LIMIT 5
  ) dups;

  IF v_dup_count > 0 THEN
    RAISE EXCEPTION 'Migration 009 preflight failed: Found duplicate active transaction_reference values across claimed/confirmed payments: %. Manual resolution required before index creation.', v_dup_samples;
  END IF;
END $$;

-- 2. Atomic Database-Level Unique Constraint for Active UTRs
-- Enforces uniqueness across both 'claimed' and 'confirmed' statuses simultaneously.
-- Prevents race conditions and prevents claiming a UTR that is already claimed or confirmed.
CREATE UNIQUE INDEX IF NOT EXISTS idx_customer_payments_unique_active_utr
  ON public.customer_payments (transaction_reference)
  WHERE status IN ('claimed', 'confirmed')
    AND transaction_reference IS NOT NULL;

-- 3. Atomic Verification RPC with Row-Level Locking (FOR UPDATE)
-- Serializes concurrent verifications on the same order, guaranteeing exact cash totals
-- and strictly single advance-threshold state transitions without lost updates.
-- Authoritative caller identity is derived strictly from auth.uid().
CREATE OR REPLACE FUNCTION public.verify_payment_claim_atomic(
  p_payment_id UUID,
  p_notes TEXT DEFAULT NULL
)
RETURNS TABLE (
  payment_id UUID,
  order_id UUID,
  total_confirmed_paise INTEGER,
  order_status TEXT,
  transitioned_to_ready_to_allocate BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_id UUID;
  v_payment RECORD;
  v_order RECORD;
  v_advance_percentage INTEGER := 50;
  v_required_advance INTEGER;
  v_total_confirmed_numeric NUMERIC;
  v_total_confirmed INTEGER;
  v_transitioned BOOLEAN := FALSE;
  v_now TIMESTAMPTZ := pg_catalog.now();
  v_setting_val TEXT;
BEGIN
  -- A. Authentication & Authoritative Admin Identity Derivation
  v_admin_id := auth.uid();
  IF v_admin_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = v_admin_id AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Unauthorized: Only administrator can verify payment claims.';
  END IF;

  -- B. Lock Payment Row FOR UPDATE
  SELECT * INTO v_payment
  FROM public.customer_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment claim % not found.', p_payment_id;
  END IF;

  -- C. Lock Parent Order Row FOR UPDATE Consistently
  SELECT id, order_code, status, customer_total
  INTO v_order
  FROM public.orders
  WHERE id = v_payment.order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % for payment % not found.', v_payment.order_id, p_payment_id;
  END IF;

  -- D. Idempotency Check for Already-Confirmed Payment
  -- Returns actual confirmed total, current order status, and transitioned = FALSE
  IF v_payment.status = 'confirmed' THEN
    SELECT COALESCE(SUM(cp.amount::BIGINT), 0)
    INTO v_total_confirmed_numeric
    FROM public.customer_payments cp
    WHERE cp.order_id = v_order.id
      AND cp.status = 'confirmed';

    IF v_total_confirmed_numeric > 2147483647 THEN
      RAISE EXCEPTION 'Confirmed payments total exceeds 32-bit integer limits: % paise.', v_total_confirmed_numeric;
    END IF;

    v_total_confirmed := v_total_confirmed_numeric::INTEGER;

    RETURN QUERY SELECT
      v_payment.id,
      v_order.id,
      v_total_confirmed,
      v_order.status,
      FALSE;
    RETURN;
  END IF;

  -- E. Rejected Claim & State Guard: Only 'claimed' payments can be verified
  IF v_payment.status <> 'claimed' THEN
    RAISE EXCEPTION 'Only pending claims can be verified. Current status: %', v_payment.status;
  END IF;

  -- F. Confirm Payment using authoritative v_admin_id (never client-supplied)
  UPDATE public.customer_payments
  SET
    status = 'confirmed',
    confirmed_by = v_admin_id,
    confirmed_at = v_now,
    received_at = v_now,
    notes = CASE WHEN p_notes IS NOT NULL AND pg_catalog.btrim(p_notes) <> ''
                 THEN COALESCE(notes || E'\n' || p_notes, p_notes)
                 ELSE notes END
  WHERE id = p_payment_id;

  -- G. Recalculate Total Confirmed Payments Under Order Row Lock with Overflow Protection
  SELECT COALESCE(SUM(cp.amount::BIGINT), 0)
  INTO v_total_confirmed_numeric
  FROM public.customer_payments cp
  WHERE cp.order_id = v_order.id
    AND cp.status = 'confirmed';

  IF v_total_confirmed_numeric > 2147483647 THEN
    RAISE EXCEPTION 'Confirmed payments total exceeds 32-bit integer limits: % paise.', v_total_confirmed_numeric;
  END IF;

  v_total_confirmed := v_total_confirmed_numeric::INTEGER;

  -- H. Retrieve and Strictly Validate Configured Advance Percentage
  SELECT value::TEXT INTO v_setting_val
  FROM public.settings
  WHERE key IN ('advance_percentage', 'advance_payment_percentage')
  ORDER BY CASE WHEN key = 'advance_percentage' THEN 1 ELSE 2 END
  LIMIT 1;

  IF v_setting_val IS NOT NULL AND pg_catalog.btrim(v_setting_val) <> '' THEN
    BEGIN
      v_advance_percentage := v_setting_val::INTEGER;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Malformed advance_payment_percentage configuration: %', v_setting_val;
    END;

    IF v_advance_percentage < 0 OR v_advance_percentage > 100 THEN
      RAISE EXCEPTION 'Invalid advance_payment_percentage configuration: %. Must be between 0 and 100.', v_advance_percentage;
    END IF;
  ELSE
    v_advance_percentage := 50;
  END IF;

  v_required_advance := pg_catalog.ceil((v_order.customer_total::pg_catalog.int8 * v_advance_percentage::pg_catalog.int8) / 100.0)::INTEGER;

  -- I. State Transition: awaiting_advance -> ready_to_allocate strictly once
  IF v_order.status = 'awaiting_advance' AND v_total_confirmed >= v_required_advance THEN
    UPDATE public.orders
    SET status = 'ready_to_allocate'
    WHERE id = v_order.id;

    INSERT INTO public.order_status_history (
      order_id,
      previous_status,
      new_status,
      changed_by,
      note
    ) VALUES (
      v_order.id,
      'awaiting_advance',
      'ready_to_allocate',
      v_admin_id,
      'Advance payment verified (' || (v_total_confirmed / 100)::TEXT || ' INR). Ready for allocation.'
    );

    v_transitioned := TRUE;
    v_order.status := 'ready_to_allocate';
  END IF;

  -- J. Return Structured State Tuple
  RETURN QUERY SELECT
    v_payment.id,
    v_order.id,
    v_total_confirmed,
    v_order.status,
    v_transitioned;
END;
$$;

-- 4. Restrict Permissions
REVOKE EXECUTE ON FUNCTION public.verify_payment_claim_atomic(UUID, TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.verify_payment_claim_atomic(UUID, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION public.verify_payment_claim_atomic(UUID, TEXT) TO authenticated;
