-- ============================================================
-- 001_foundation.sql
-- Phase 1: Assignment Helper OS – Foundation Schema
-- All monetary values stored as INTEGER in paise (never float)
-- ============================================================

-- --------------------------------------------------------
-- 0. Helper: updated_at trigger function
-- --------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- --------------------------------------------------------
-- 1. profiles – extends auth.users
-- --------------------------------------------------------
CREATE TABLE public.profiles (
  id          UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name   TEXT        NOT NULL,
  email       TEXT,
  phone       TEXT,
  role        TEXT        NOT NULL DEFAULT 'writer'
                          CHECK (role IN ('admin', 'writer')),
  is_active   BOOLEAN     DEFAULT true,
  created_at  TIMESTAMPTZ DEFAULT now(),
  updated_at  TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_profiles_role      ON public.profiles (role);
CREATE INDEX idx_profiles_is_active ON public.profiles (is_active);

CREATE TRIGGER set_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- --------------------------------------------------------
-- 2. writers
-- --------------------------------------------------------
CREATE TABLE public.writers (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id            UUID REFERENCES public.profiles(id),
  display_name          TEXT    NOT NULL,
  phone                 TEXT,
  default_rate_per_page INTEGER NOT NULL DEFAULT 0,   -- paise
  is_available          BOOLEAN DEFAULT true,
  max_concurrent_orders INTEGER DEFAULT 5,
  subjects              TEXT[]  DEFAULT '{}',
  notes                 TEXT,
  created_at            TIMESTAMPTZ DEFAULT now(),
  updated_at            TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_writers_profile_id   ON public.writers (profile_id);
CREATE INDEX idx_writers_is_available ON public.writers (is_available);

CREATE TRIGGER set_writers_updated_at
  BEFORE UPDATE ON public.writers
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- --------------------------------------------------------
-- 3. writer_rate_history
-- --------------------------------------------------------
CREATE TABLE public.writer_rate_history (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  writer_id      UUID        NOT NULL REFERENCES public.writers(id),
  rate_per_page  INTEGER     NOT NULL,   -- paise
  effective_from TIMESTAMPTZ DEFAULT now(),
  created_at     TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_writer_rate_history_writer_id ON public.writer_rate_history (writer_id);

-- --------------------------------------------------------
-- 4. customers
-- --------------------------------------------------------
CREATE TABLE public.customers (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  phone      TEXT NOT NULL,
  email      TEXT,
  college    TEXT,
  notes      TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_customers_phone ON public.customers (phone);

CREATE TRIGGER set_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- --------------------------------------------------------
-- 5. enquiries
-- --------------------------------------------------------
CREATE TABLE public.enquiries (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name      TEXT NOT NULL,
  customer_phone     TEXT NOT NULL,
  customer_email     TEXT,
  subject            TEXT NOT NULL,
  estimated_pages    INTEGER,
  requested_deadline TIMESTAMPTZ,
  description        TEXT,
  attachments        JSONB       DEFAULT '[]',
  status             TEXT        DEFAULT 'new'
                     CHECK (status IN ('new', 'quoted', 'converted', 'cancelled')),
  converted_order_id UUID,
  created_at         TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_enquiries_status         ON public.enquiries (status);
CREATE INDEX idx_enquiries_customer_phone ON public.enquiries (customer_phone);

-- --------------------------------------------------------
-- 6. orders
-- --------------------------------------------------------
CREATE TABLE public.orders (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code            TEXT        UNIQUE NOT NULL,
  customer_id           UUID        NOT NULL REFERENCES public.customers(id),
  enquiry_id            UUID        REFERENCES public.enquiries(id),
  subject               TEXT        NOT NULL,
  page_count            INTEGER     NOT NULL,
  customer_rate_per_page INTEGER    NOT NULL,           -- paise (snapshotted)
  writer_id             UUID        REFERENCES public.writers(id),
  writer_rate_per_page  INTEGER,                        -- paise (snapshotted)
  customer_total        INTEGER     NOT NULL,           -- paise
  writer_total          INTEGER     DEFAULT 0,          -- paise
  gross_commission      INTEGER     DEFAULT 0,          -- paise
  customer_deadline     TIMESTAMPTZ,
  internal_deadline     TIMESTAMPTZ,
  status                TEXT        DEFAULT 'new_enquiry'
                        CHECK (status IN (
                          'new_enquiry','quoted','awaiting_advance',
                          'ready_to_allocate','allocated','in_progress',
                          'submitted','quality_check','ready_for_delivery',
                          'delivered','completed','cancelled'
                        )),
  delivery_method       TEXT,
  delivery_address      TEXT,
  delivery_notes        TEXT,
  delivered_at          TIMESTAMPTZ,
  created_at            TIMESTAMPTZ DEFAULT now(),
  updated_at            TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_orders_order_code   ON public.orders (order_code);
CREATE INDEX idx_orders_customer_id  ON public.orders (customer_id);
CREATE INDEX idx_orders_writer_id    ON public.orders (writer_id);
CREATE INDEX idx_orders_enquiry_id   ON public.orders (enquiry_id);
CREATE INDEX idx_orders_status       ON public.orders (status);

CREATE TRIGGER set_orders_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- --------------------------------------------------------
-- 7. order_status_history
-- --------------------------------------------------------
CREATE TABLE public.order_status_history (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        UUID NOT NULL REFERENCES public.orders(id),
  previous_status TEXT,
  new_status      TEXT NOT NULL,
  changed_by      UUID REFERENCES public.profiles(id),
  note            TEXT,
  created_at      TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_order_status_history_order_id ON public.order_status_history (order_id);

-- --------------------------------------------------------
-- 8. order_files
-- --------------------------------------------------------
CREATE TABLE public.order_files (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id     UUID NOT NULL REFERENCES public.orders(id),
  uploaded_by  UUID REFERENCES public.profiles(id),
  file_type    TEXT CHECK (file_type IN (
                 'instruction','reference','submission',
                 'quality_check','delivery'
               )),
  file_name    TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  created_at   TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_order_files_order_id ON public.order_files (order_id);

-- --------------------------------------------------------
-- 9. customer_payments
-- --------------------------------------------------------
CREATE TABLE public.customer_payments (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id              UUID        NOT NULL REFERENCES public.orders(id),
  amount                INTEGER     NOT NULL,           -- paise
  method                TEXT        DEFAULT 'upi',
  status                TEXT        DEFAULT 'claimed'
                        CHECK (status IN ('claimed', 'confirmed', 'rejected')),
  transaction_reference TEXT,
  proof_path            TEXT,
  confirmed_by          UUID        REFERENCES public.profiles(id),
  confirmed_at          TIMESTAMPTZ,
  received_at           TIMESTAMPTZ,
  notes                 TEXT,
  created_at            TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_customer_payments_order_id ON public.customer_payments (order_id);
CREATE INDEX idx_customer_payments_status   ON public.customer_payments (status);

-- --------------------------------------------------------
-- 10. writer_payouts
-- --------------------------------------------------------
CREATE TABLE public.writer_payouts (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  writer_id         UUID        NOT NULL REFERENCES public.writers(id),
  order_id          UUID        REFERENCES public.orders(id),
  amount            INTEGER     NOT NULL,               -- paise
  status            TEXT        DEFAULT 'pending'
                    CHECK (status IN ('pending', 'paid')),
  paid_at           TIMESTAMPTZ,
  payment_method    TEXT,
  payment_reference TEXT,
  notes             TEXT,
  created_at        TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_writer_payouts_writer_id ON public.writer_payouts (writer_id);
CREATE INDEX idx_writer_payouts_order_id  ON public.writer_payouts (order_id);
CREATE INDEX idx_writer_payouts_status    ON public.writer_payouts (status);

-- --------------------------------------------------------
-- 11. order_adjustments
-- --------------------------------------------------------
CREATE TABLE public.order_adjustments (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        UUID    NOT NULL REFERENCES public.orders(id),
  adjustment_type TEXT    CHECK (adjustment_type IN (
                    'discount','extra_charge','bonus',
                    'penalty','refund','other'
                  )),
  amount          INTEGER NOT NULL,                     -- paise (can be negative)
  reason          TEXT    NOT NULL,
  created_by      UUID    REFERENCES public.profiles(id),
  created_at      TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_order_adjustments_order_id ON public.order_adjustments (order_id);

-- --------------------------------------------------------
-- 12. settings
-- --------------------------------------------------------
CREATE TABLE public.settings (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key        TEXT        UNIQUE NOT NULL,
  value      JSONB       NOT NULL,
  updated_by UUID        REFERENCES public.profiles(id),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_settings_key ON public.settings (key);

-- --------------------------------------------------------
-- 13. audit_log
-- --------------------------------------------------------
CREATE TABLE public.audit_log (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id    UUID REFERENCES public.profiles(id),
  entity_type TEXT NOT NULL,
  entity_id   UUID NOT NULL,
  action      TEXT NOT NULL,
  changes     JSONB,
  created_at  TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_audit_log_entity     ON public.audit_log (entity_type, entity_id);
CREATE INDEX idx_audit_log_actor_id   ON public.audit_log (actor_id);
CREATE INDEX idx_audit_log_created_at ON public.audit_log (created_at);

-- --------------------------------------------------------
-- 14. Default settings seed data
-- --------------------------------------------------------
INSERT INTO public.settings (key, value) VALUES
  ('advance_percentage', '50'::jsonb),
  ('order_code_prefix',  '"AH"'::jsonb);
