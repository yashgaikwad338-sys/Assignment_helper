-- Migration 005: Public Customer Enquiry Submission Policy
-- Allows anonymous and authenticated public visitors to submit new enquiries
-- Enforces status = 'new' and required contact/subject fields
-- Strictly denies anonymous SELECT, UPDATE, and DELETE to protect customer privacy

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT INSERT ON TABLE public.enquiries TO anon, authenticated;

DROP POLICY IF EXISTS public_enquiries_insert ON public.enquiries;
CREATE POLICY public_enquiries_insert ON public.enquiries
FOR INSERT
TO anon, authenticated
WITH CHECK (
  status = 'new'
  AND converted_order_id IS NULL
  AND customer_name IS NOT NULL
  AND length(trim(customer_name)) > 0
  AND customer_phone IS NOT NULL
  AND length(trim(customer_phone)) >= 10
  AND subject IS NOT NULL
  AND length(trim(subject)) > 0
);
