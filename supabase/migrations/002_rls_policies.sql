-- ============================================================
-- 002_rls_policies.sql
-- Phase 1: Assignment Helper OS – Row Level Security
-- ============================================================

-- --------------------------------------------------------
-- 0. Helper function: get_user_role()
-- Returns the role of the currently authenticated user
-- --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS TEXT AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- --------------------------------------------------------
-- 1. Enable RLS on ALL tables
-- --------------------------------------------------------
ALTER TABLE public.profiles           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.writers            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.writer_rate_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enquiries          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_files        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_payments  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.writer_payouts     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_adjustments  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log          ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 2. ADMIN policies – full CRUD on every table
-- ============================================================

-- profiles
CREATE POLICY admin_profiles_select ON public.profiles
  FOR SELECT USING (public.get_user_role() = 'admin');
CREATE POLICY admin_profiles_insert ON public.profiles
  FOR INSERT WITH CHECK (public.get_user_role() = 'admin');
CREATE POLICY admin_profiles_update ON public.profiles
  FOR UPDATE USING (public.get_user_role() = 'admin');
CREATE POLICY admin_profiles_delete ON public.profiles
  FOR DELETE USING (public.get_user_role() = 'admin');

-- writers
CREATE POLICY admin_writers_select ON public.writers
  FOR SELECT USING (public.get_user_role() = 'admin');
CREATE POLICY admin_writers_insert ON public.writers
  FOR INSERT WITH CHECK (public.get_user_role() = 'admin');
CREATE POLICY admin_writers_update ON public.writers
  FOR UPDATE USING (public.get_user_role() = 'admin');
CREATE POLICY admin_writers_delete ON public.writers
  FOR DELETE USING (public.get_user_role() = 'admin');

-- writer_rate_history
CREATE POLICY admin_writer_rate_history_select ON public.writer_rate_history
  FOR SELECT USING (public.get_user_role() = 'admin');
CREATE POLICY admin_writer_rate_history_insert ON public.writer_rate_history
  FOR INSERT WITH CHECK (public.get_user_role() = 'admin');
CREATE POLICY admin_writer_rate_history_update ON public.writer_rate_history
  FOR UPDATE USING (public.get_user_role() = 'admin');
CREATE POLICY admin_writer_rate_history_delete ON public.writer_rate_history
  FOR DELETE USING (public.get_user_role() = 'admin');

-- customers
CREATE POLICY admin_customers_select ON public.customers
  FOR SELECT USING (public.get_user_role() = 'admin');
CREATE POLICY admin_customers_insert ON public.customers
  FOR INSERT WITH CHECK (public.get_user_role() = 'admin');
CREATE POLICY admin_customers_update ON public.customers
  FOR UPDATE USING (public.get_user_role() = 'admin');
CREATE POLICY admin_customers_delete ON public.customers
  FOR DELETE USING (public.get_user_role() = 'admin');

-- enquiries
CREATE POLICY admin_enquiries_select ON public.enquiries
  FOR SELECT USING (public.get_user_role() = 'admin');
CREATE POLICY admin_enquiries_insert ON public.enquiries
  FOR INSERT WITH CHECK (public.get_user_role() = 'admin');
CREATE POLICY admin_enquiries_update ON public.enquiries
  FOR UPDATE USING (public.get_user_role() = 'admin');
CREATE POLICY admin_enquiries_delete ON public.enquiries
  FOR DELETE USING (public.get_user_role() = 'admin');

-- orders
CREATE POLICY admin_orders_select ON public.orders
  FOR SELECT USING (public.get_user_role() = 'admin');
CREATE POLICY admin_orders_insert ON public.orders
  FOR INSERT WITH CHECK (public.get_user_role() = 'admin');
CREATE POLICY admin_orders_update ON public.orders
  FOR UPDATE USING (public.get_user_role() = 'admin');
CREATE POLICY admin_orders_delete ON public.orders
  FOR DELETE USING (public.get_user_role() = 'admin');

-- order_status_history
CREATE POLICY admin_order_status_history_select ON public.order_status_history
  FOR SELECT USING (public.get_user_role() = 'admin');
CREATE POLICY admin_order_status_history_insert ON public.order_status_history
  FOR INSERT WITH CHECK (public.get_user_role() = 'admin');
CREATE POLICY admin_order_status_history_update ON public.order_status_history
  FOR UPDATE USING (public.get_user_role() = 'admin');
CREATE POLICY admin_order_status_history_delete ON public.order_status_history
  FOR DELETE USING (public.get_user_role() = 'admin');

-- order_files
CREATE POLICY admin_order_files_select ON public.order_files
  FOR SELECT USING (public.get_user_role() = 'admin');
CREATE POLICY admin_order_files_insert ON public.order_files
  FOR INSERT WITH CHECK (public.get_user_role() = 'admin');
CREATE POLICY admin_order_files_update ON public.order_files
  FOR UPDATE USING (public.get_user_role() = 'admin');
CREATE POLICY admin_order_files_delete ON public.order_files
  FOR DELETE USING (public.get_user_role() = 'admin');

-- customer_payments
CREATE POLICY admin_customer_payments_select ON public.customer_payments
  FOR SELECT USING (public.get_user_role() = 'admin');
CREATE POLICY admin_customer_payments_insert ON public.customer_payments
  FOR INSERT WITH CHECK (public.get_user_role() = 'admin');
CREATE POLICY admin_customer_payments_update ON public.customer_payments
  FOR UPDATE USING (public.get_user_role() = 'admin');
CREATE POLICY admin_customer_payments_delete ON public.customer_payments
  FOR DELETE USING (public.get_user_role() = 'admin');

-- writer_payouts
CREATE POLICY admin_writer_payouts_select ON public.writer_payouts
  FOR SELECT USING (public.get_user_role() = 'admin');
CREATE POLICY admin_writer_payouts_insert ON public.writer_payouts
  FOR INSERT WITH CHECK (public.get_user_role() = 'admin');
CREATE POLICY admin_writer_payouts_update ON public.writer_payouts
  FOR UPDATE USING (public.get_user_role() = 'admin');
CREATE POLICY admin_writer_payouts_delete ON public.writer_payouts
  FOR DELETE USING (public.get_user_role() = 'admin');

-- order_adjustments
CREATE POLICY admin_order_adjustments_select ON public.order_adjustments
  FOR SELECT USING (public.get_user_role() = 'admin');
CREATE POLICY admin_order_adjustments_insert ON public.order_adjustments
  FOR INSERT WITH CHECK (public.get_user_role() = 'admin');
CREATE POLICY admin_order_adjustments_update ON public.order_adjustments
  FOR UPDATE USING (public.get_user_role() = 'admin');
CREATE POLICY admin_order_adjustments_delete ON public.order_adjustments
  FOR DELETE USING (public.get_user_role() = 'admin');

-- settings
CREATE POLICY admin_settings_select ON public.settings
  FOR SELECT USING (public.get_user_role() = 'admin');
CREATE POLICY admin_settings_insert ON public.settings
  FOR INSERT WITH CHECK (public.get_user_role() = 'admin');
CREATE POLICY admin_settings_update ON public.settings
  FOR UPDATE USING (public.get_user_role() = 'admin');
CREATE POLICY admin_settings_delete ON public.settings
  FOR DELETE USING (public.get_user_role() = 'admin');

-- audit_log
CREATE POLICY admin_audit_log_select ON public.audit_log
  FOR SELECT USING (public.get_user_role() = 'admin');
CREATE POLICY admin_audit_log_insert ON public.audit_log
  FOR INSERT WITH CHECK (public.get_user_role() = 'admin');
CREATE POLICY admin_audit_log_update ON public.audit_log
  FOR UPDATE USING (public.get_user_role() = 'admin');
CREATE POLICY admin_audit_log_delete ON public.audit_log
  FOR DELETE USING (public.get_user_role() = 'admin');

-- ============================================================
-- 3. WRITER policies – limited access to own data only
-- ============================================================

-- Writers can view their own profile
CREATE POLICY writer_profiles_select ON public.profiles
  FOR SELECT USING (
    public.get_user_role() = 'writer' AND id = auth.uid()
  );

-- Writers can view their own writer record (matched via profile_id)
CREATE POLICY writer_writers_select ON public.writers
  FOR SELECT USING (
    public.get_user_role() = 'writer' AND profile_id = auth.uid()
  );

-- Writers can view their own rate history
CREATE POLICY writer_rate_history_select ON public.writer_rate_history
  FOR SELECT USING (
    public.get_user_role() = 'writer'
    AND writer_id IN (
      SELECT id FROM public.writers WHERE profile_id = auth.uid()
    )
  );

-- Writers can view orders assigned to them (SELECT only)
CREATE POLICY writer_orders_select ON public.orders
  FOR SELECT USING (
    public.get_user_role() = 'writer'
    AND writer_id IN (
      SELECT id FROM public.writers WHERE profile_id = auth.uid()
    )
  );

-- Writers can view status history of their assigned orders
CREATE POLICY writer_order_status_history_select ON public.order_status_history
  FOR SELECT USING (
    public.get_user_role() = 'writer'
    AND order_id IN (
      SELECT id FROM public.orders
      WHERE writer_id IN (
        SELECT id FROM public.writers WHERE profile_id = auth.uid()
      )
    )
  );

-- Writers can view files on their assigned orders
CREATE POLICY writer_order_files_select ON public.order_files
  FOR SELECT USING (
    public.get_user_role() = 'writer'
    AND order_id IN (
      SELECT id FROM public.orders
      WHERE writer_id IN (
        SELECT id FROM public.writers WHERE profile_id = auth.uid()
      )
    )
  );


-- Writers can upload only their own submissions
CREATE POLICY writer_order_files_insert ON public.order_files
  FOR INSERT WITH CHECK (
    public.get_user_role() = 'writer'
    AND uploaded_by = auth.uid()
    AND file_type = 'submission'
    AND order_id IN (
      SELECT id FROM public.orders
      WHERE writer_id IN (
        SELECT id FROM public.writers WHERE profile_id = auth.uid()
      )
    )
  );

-- Writers can view their own payouts
CREATE POLICY writer_payouts_select ON public.writer_payouts
  FOR SELECT USING (
    public.get_user_role() = 'writer'
    AND writer_id IN (
      SELECT id FROM public.writers WHERE profile_id = auth.uid()
    )
  );
