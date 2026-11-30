// ============================================================
// Phase 2: Assignment Helper OS – Core Domain Types
// All monetary fields in paise (100 paise = 1 INR)
// ============================================================

export type UserRole = 'admin' | 'writer'

export type OrderStatus =
  | 'new_enquiry'
  | 'quoted'
  | 'awaiting_advance'
  | 'ready_to_allocate'
  | 'allocated'
  | 'in_progress'
  | 'submitted'
  | 'quality_check'
  | 'ready_for_delivery'
  | 'delivered'
  | 'completed'
  | 'cancelled'

export type EnquiryStatus = 'new' | 'quoted' | 'converted' | 'cancelled'

export type PaymentStatus = 'claimed' | 'confirmed' | 'rejected'

export type PaymentMethod = 'upi' | 'cash' | 'bank_transfer'

export type PayoutStatus = 'pending' | 'paid'

export type DeliveryMethod = 'digital_only' | 'hand_delivery' | 'courier' | 'pickup'

export interface Customer {
  id: string
  name: string
  phone: string
  email?: string | null
  college?: string | null
  notes?: string | null
  created_at: string
  updated_at: string
}

export interface Writer {
  id: string
  profile_id?: string | null
  display_name: string
  phone?: string | null
  default_rate_per_page: number // paise
  is_available: boolean
  max_concurrent_orders: number
  subjects: string[]
  notes?: string | null
  created_at: string
  updated_at: string
}

export interface WriterRateHistory {
  id: string
  writer_id: string
  rate_per_page: number // paise
  effective_from: string
  created_at: string
}

export interface Order {
  id: string
  order_code: string
  customer_id: string
  enquiry_id?: string | null
  subject: string
  page_count: number
  customer_rate_per_page: number // paise
  writer_id?: string | null
  writer_rate_per_page?: number | null // paise
  customer_total: number // paise
  writer_total: number // paise
  gross_commission: number // paise
  customer_deadline?: string | null
  internal_deadline?: string | null
  status: OrderStatus
  delivery_method?: string | null
  delivery_address?: string | null
  delivery_notes?: string | null
  delivered_at?: string | null
  tracking_token?: string | null
  created_at: string
  updated_at: string
  // Joins
  customer?: Customer
  writer?: Writer
  customer_payments?: CustomerPayment[]
}

export interface OrderStatusHistory {
  id: string
  order_id: string
  previous_status?: string | null
  new_status: string
  changed_by?: string | null
  note?: string | null
  created_at: string
  changed_by_profile?: {
    full_name: string
  }
}

export interface EnquiryAttachment {
  id: string
  file_name: string
  storage_path: string
  file_size: number
  mime_type: string
  uploaded_at: string
}

export interface Enquiry {
  id: string
  customer_name: string
  customer_phone: string
  customer_email?: string | null
  subject: string
  estimated_pages?: number | null
  requested_deadline?: string | null
  description?: string | null
  attachments?: EnquiryAttachment[]
  status: EnquiryStatus
  converted_order_id?: string | null
  created_at: string
}

export interface CustomerPayment {
  id: string
  order_id: string
  amount: number // paise
  method: PaymentMethod
  status: PaymentStatus
  transaction_reference?: string | null
  proof_path?: string | null
  rejection_reason?: string | null
  confirmed_by?: string | null
  confirmed_at?: string | null
  received_at?: string | null
  notes?: string | null
  created_at: string
  // Joins
  order?: {
    order_code: string
    subject: string
    customer_id: string
    customer_total: number
    customer?: {
      name: string
      phone: string
    }
  }
}

export interface WriterPayout {
  id: string
  writer_id: string
  order_id?: string | null
  amount: number // paise
  status: PayoutStatus
  paid_at?: string | null
  payment_method?: string | null
  payment_reference?: string | null
  notes?: string | null
  created_at: string
  // Joins
  writer?: {
    display_name: string
    phone?: string | null
  }
  order?: {
    order_code: string
    subject: string
    status: OrderStatus
  }
}

export interface SettingItem<T = unknown> {
  id: string
  key: string
  value: T
  updated_by?: string | null
  updated_at: string
}

export interface UpiSettings {
  upi_id: string
  payee_name: string
  qr_code_url?: string
}

export interface DeliveryZone {
  name: string
  charge: number // paise
  is_active: boolean
}

export type OrderFileType = 'instruction' | 'reference' | 'submission' | 'quality_check' | 'delivery'

export interface OrderFile {
  id: string
  order_id: string
  uploaded_by?: string | null
  file_type: OrderFileType
  file_name: string
  storage_path: string
  created_at: string
  uploader?: {
    full_name: string
    role: string
  }
}

