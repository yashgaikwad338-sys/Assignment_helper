/**
 * Sample Operational Data for Assignment Helper OS Demo Mode
 *
 * All money is represented in integer paise (100 paise = ₹1.00)
 * pursuant to the financial integrity rules in Section 3 of the project spec.
 *
 * Rules:
 *  - Customer Total = Page Count × Customer Rate + Extra Charges - Discount
 *  - Writer Total = Page Count × Writer Rate + Bonuses - Penalties
 *  - Booked Gross Commission = Customer Total - Writer Total
 *  - Realized Cash Margin = Confirmed Customer Receipts - Writer Payouts Actually Made
 */

export interface DemoWriter {
  id: string
  displayName: string
  phone: string
  defaultRatePerPage: number // in paise
  isAvailable: boolean
  maxConcurrentOrders: number
  activeOrdersCount: number
  subjects: string[]
  notes: string
}

export interface DemoCustomer {
  id: string
  name: string
  phone: string
  email: string
  college: string
  totalOrders: number
  notes: string
}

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

export interface DemoOrder {
  id: string
  orderCode: string
  customerId: string
  customerName: string
  customerPhone: string
  customerCollege: string
  subject: string
  pageCount: number
  customerRatePerPage: number // in paise
  writerId: string | null
  writerName: string | null
  writerRatePerPage: number | null // in paise
  customerTotal: number // in paise
  writerTotal: number // in paise
  grossCommission: number // in paise
  customerDeadline: string // ISO string
  internalDeadline: string // ISO string (earlier buffer)
  status: OrderStatus
  advanceRequired: number // 50% default
  advancePaid: number // in paise
  deliveryMethod: string
  deliveryAddress?: string
  notes?: string
}

export interface DemoPayment {
  id: string
  orderId: string
  orderCode: string
  customerName: string
  amount: number // in paise
  method: 'upi' | 'cash' | 'bank_transfer'
  status: 'claimed' | 'confirmed' | 'rejected'
  transactionReference: string
  receivedAt: string
  notes?: string
}

export interface DemoPayout {
  id: string
  writerId: string
  writerName: string
  orderId: string
  orderCode: string
  amount: number // in paise
  status: 'pending' | 'paid'
  paidAt?: string
  paymentMethod: string
  paymentReference?: string
  notes?: string
}

export function formatPaise(paise: number): string {
  const rupees = (paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  return `₹${rupees}`
}

// ---------------------------------------------------------------------------
// 6 SAMPLE WRITERS
// ---------------------------------------------------------------------------
export const DEMO_WRITERS: DemoWriter[] = [
  {
    id: 'w-1',
    displayName: 'Pooja Sharma',
    phone: '+91 98220 11223',
    defaultRatePerPage: 1000, // ₹10/pg
    isAvailable: true,
    maxConcurrentOrders: 5,
    activeOrdersCount: 2,
    subjects: ['Computer Science', 'IT', 'Programming', 'Data Structures'],
    notes: 'Fast turnaround, neat handwriting for tech lab manuals.',
  },
  {
    id: 'w-2',
    displayName: 'Rahul Deshmukh',
    phone: '+91 98221 22334',
    defaultRatePerPage: 1200, // ₹12/pg
    isAvailable: true,
    maxConcurrentOrders: 4,
    activeOrdersCount: 2,
    subjects: ['Mechanical Engineering', 'Physics', 'Fluid Mechanics'],
    notes: 'Excellent diagrams and neat calculation presentation.',
  },
  {
    id: 'w-3',
    displayName: 'Snehal Patil',
    phone: '+91 98222 33445',
    defaultRatePerPage: 1500, // ₹15/pg
    isAvailable: true,
    maxConcurrentOrders: 3,
    activeOrdersCount: 1,
    subjects: ['Law', 'Constitutional Law', 'Corporate Jurisprudence'],
    notes: 'Legal case studies specialist with formal legal citations.',
  },
  {
    id: 'w-4',
    displayName: 'Amit Kulkarni',
    phone: '+91 98223 44556',
    defaultRatePerPage: 800, // ₹8/pg
    isAvailable: true,
    maxConcurrentOrders: 6,
    activeOrdersCount: 1,
    subjects: ['Commerce', 'Accountancy', 'Economics', 'Taxation'],
    notes: 'High speed, ideal for 50+ page ledger assignments.',
  },
  {
    id: 'w-5',
    displayName: 'Neha Joshi',
    phone: '+91 98224 55667',
    defaultRatePerPage: 1400, // ₹14/pg
    isAvailable: false, // Currently on exam leave
    maxConcurrentOrders: 4,
    activeOrdersCount: 0,
    subjects: ['Pharmacy', 'Biochemistry', 'Medical Sciences'],
    notes: 'On college exam leave until next Monday.',
  },
  {
    id: 'w-6',
    displayName: 'Rohan Shinde',
    phone: '+91 98225 66778',
    defaultRatePerPage: 1100, // ₹11/pg
    isAvailable: true,
    maxConcurrentOrders: 5,
    activeOrdersCount: 1,
    subjects: ['Civil Engineering', 'Applied Mathematics', 'Surveying'],
    notes: 'Dependable, handles urgent overnight assignments.',
  },
]

// ---------------------------------------------------------------------------
// 8 SAMPLE CUSTOMERS
// ---------------------------------------------------------------------------
export const DEMO_CUSTOMERS: DemoCustomer[] = [
  {
    id: 'c-1',
    name: 'Aditya Verma',
    phone: '+91 97650 11001',
    email: 'aditya.v@coep.ac.in',
    college: 'COEP Technological University, Pune',
    totalOrders: 3,
    notes: 'Repeat customer from Computer Engineering dept.',
  },
  {
    id: 'c-2',
    name: 'Priya Nair',
    phone: '+91 97650 22002',
    email: 'priya.nair@fergusson.edu',
    college: 'Fergusson College, Pune',
    totalOrders: 2,
    notes: 'Prefers black gel pen on ruled sheets.',
  },
  {
    id: 'c-3',
    name: 'Siddharth Rao',
    phone: '+91 97650 33003',
    email: 's.rao@mitwpu.edu.in',
    college: 'MIT World Peace University, Kothrud',
    totalOrders: 1,
    notes: 'Enquired via WhatsApp through friend referral.',
  },
  {
    id: 'c-4',
    name: 'Tanvi Mehta',
    phone: '+91 97650 44004',
    email: 'tanvi.m@symbiosis.ac.in',
    college: 'Symbiosis Law School, Viman Nagar',
    totalOrders: 2,
    notes: 'Requires A4 unruled pages with 2-inch left margin.',
  },
  {
    id: 'c-5',
    name: 'Kunal Shah',
    phone: '+91 97650 55005',
    email: 'kunal.bmcc@gmail.com',
    college: 'BMCC (Brihan Maharashtra College of Commerce)',
    totalOrders: 2,
    notes: 'B.Com student; always pays full advance promptly.',
  },
  {
    id: 'c-6',
    name: 'Ananya Kulkarni',
    phone: '+91 97650 66006',
    email: 'ananya.k@sppu.ac.in',
    college: 'Savitribai Phule Pune University Campus',
    totalOrders: 1,
    notes: 'Pickup from University Main Gate.',
  },
  {
    id: 'c-7',
    name: 'Vikram More',
    phone: '+91 97650 77007',
    email: 'vikram.more@viit.ac.in',
    college: 'VIIT Kondhwa, Pune',
    totalOrders: 1,
    notes: 'Civil 3rd Year; needs structural sketches.',
  },
  {
    id: 'c-8',
    name: 'Riya Sen',
    phone: '+91 97650 88008',
    email: 'riya.sen@bvuniversity.edu.in',
    college: 'Bharati Vidyapeeth University, Katraj',
    totalOrders: 1,
    notes: 'Order cancelled due to date conflict.',
  },
]

// ---------------------------------------------------------------------------
// 12 SAMPLE ORDERS
// ---------------------------------------------------------------------------
const now = new Date()
const formatISO = (offsetHours: number) =>
  new Date(now.getTime() + offsetHours * 60 * 60 * 1000).toISOString()

export const DEMO_ORDERS: DemoOrder[] = [
  {
    id: 'ord-1',
    orderCode: 'AH-1001',
    customerId: 'c-1',
    customerName: 'Aditya Verma',
    customerPhone: '+91 97650 11001',
    customerCollege: 'COEP Technological University',
    subject: 'Data Structures & Algorithms Lab Manual',
    pageCount: 25,
    customerRatePerPage: 2200, // ₹22/pg
    writerId: null,
    writerName: null,
    writerRatePerPage: null,
    customerTotal: 55000, // ₹550.00
    writerTotal: 0,
    grossCommission: 0,
    customerDeadline: formatISO(30), // tomorrow
    internalDeadline: formatISO(20),
    status: 'new_enquiry',
    advanceRequired: 27500, // 50% = ₹275
    advancePaid: 0,
    deliveryMethod: 'Campus Pickup',
    notes: 'Customer submitted assignment brief via WhatsApp enquiry form.',
  },
  {
    id: 'ord-2',
    orderCode: 'AH-1002',
    customerId: 'c-3',
    customerName: 'Siddharth Rao',
    customerPhone: '+91 97650 33003',
    customerCollege: 'MIT WPU Kothrud',
    subject: 'Thermal Engineering Cycle Computations',
    pageCount: 30,
    customerRatePerPage: 2000, // ₹20/pg
    writerId: null,
    writerName: null,
    writerRatePerPage: null,
    customerTotal: 60000, // ₹600.00
    writerTotal: 0,
    grossCommission: 0,
    customerDeadline: formatISO(72), // 3 days
    internalDeadline: formatISO(50),
    status: 'quoted',
    advanceRequired: 30000, // 50% = ₹300
    advancePaid: 0,
    deliveryMethod: 'Local Delivery (Dunzo/Porter)',
    notes: 'Quote sent via WhatsApp with UPI QR link.',
  },
  {
    id: 'ord-3',
    orderCode: 'AH-1003',
    customerId: 'c-4',
    customerName: 'Tanvi Mehta',
    customerPhone: '+91 97650 44004',
    customerCollege: 'Symbiosis Law School',
    subject: 'Corporate Law Merger Case Analysis',
    pageCount: 20,
    customerRatePerPage: 3000, // ₹30/pg
    writerId: null,
    writerName: null,
    writerRatePerPage: null,
    customerTotal: 60000, // ₹600.00
    writerTotal: 0,
    grossCommission: 0,
    customerDeadline: formatISO(96), // 4 days
    internalDeadline: formatISO(70),
    status: 'awaiting_advance',
    advanceRequired: 30000, // ₹300.00
    advancePaid: 0,
    deliveryMethod: 'Courier (DTDC)',
    notes: 'Customer accepted quote; payment screenshot pending verification.',
  },
  {
    id: 'ord-4',
    orderCode: 'AH-1004',
    customerId: 'c-5',
    customerName: 'Kunal Shah',
    customerPhone: '+91 97650 55005',
    customerCollege: 'BMCC Pune',
    subject: 'Financial Accounting Journals & Ledgers',
    pageCount: 40,
    customerRatePerPage: 1800, // ₹18/pg
    writerId: null,
    writerName: null,
    writerRatePerPage: null,
    customerTotal: 72000, // ₹720.00
    writerTotal: 0,
    grossCommission: 0,
    customerDeadline: formatISO(26), // tomorrow (Urgent!)
    internalDeadline: formatISO(16),
    status: 'ready_to_allocate',
    advanceRequired: 36000,
    advancePaid: 36000, // Advance verified!
    deliveryMethod: 'Pickup from FC Road Office',
    notes: 'Advance confirmed. Recommended writer: Amit Kulkarni (₹8/pg).',
  },
  {
    id: 'ord-5',
    orderCode: 'AH-1005',
    customerId: 'c-7',
    customerName: 'Vikram More',
    customerPhone: '+91 97650 77007',
    customerCollege: 'VIIT Kondhwa',
    subject: 'Structural Analysis Truss Calculations',
    pageCount: 35,
    customerRatePerPage: 2200, // ₹22/pg
    writerId: 'w-6',
    writerName: 'Rohan Shinde',
    writerRatePerPage: 1100, // ₹11/pg
    customerTotal: 77000, // ₹770.00
    writerTotal: 38500, // ₹385.00
    grossCommission: 38500, // ₹385.00
    customerDeadline: formatISO(6), // DUE TODAY!
    internalDeadline: formatISO(2),
    status: 'allocated',
    advanceRequired: 38500,
    advancePaid: 38500,
    deliveryMethod: 'Campus Handover',
    notes: 'DUE TODAY: Internal writer deadline expires in 2 hours.',
  },
  {
    id: 'ord-6',
    orderCode: 'AH-1006',
    customerId: 'c-2',
    customerName: 'Priya Nair',
    customerPhone: '+91 97650 22002',
    customerCollege: 'Fergusson College',
    subject: 'Biotechnology Genetics Notes',
    pageCount: 22,
    customerRatePerPage: 2400, // ₹24/pg
    writerId: 'w-1',
    writerName: 'Pooja Sharma',
    writerRatePerPage: 1000, // ₹10/pg
    customerTotal: 52800, // ₹528.00
    writerTotal: 22000, // ₹220.00
    grossCommission: 30800, // ₹308.00
    customerDeadline: formatISO(-5), // OVERDUE by 5 hours!
    internalDeadline: formatISO(-9),
    status: 'in_progress',
    advanceRequired: 26400,
    advancePaid: 52800, // Full payment done!
    deliveryMethod: 'Digital Scan + Pickup',
    notes: 'AT RISK: Internal deadline passed. Writer confirmed 80% done.',
  },
  {
    id: 'ord-7',
    orderCode: 'AH-1007',
    customerId: 'c-1',
    customerName: 'Aditya Verma',
    customerPhone: '+91 97650 11001',
    customerCollege: 'COEP Technological University',
    subject: 'Fluid Mechanics Numerical Problems',
    pageCount: 28,
    customerRatePerPage: 2500, // ₹25/pg
    writerId: 'w-2',
    writerName: 'Rahul Deshmukh',
    writerRatePerPage: 1200, // ₹12/pg
    customerTotal: 70000, // ₹700.00
    writerTotal: 33600, // ₹336.00
    grossCommission: 36400, // ₹364.00
    customerDeadline: formatISO(48), // 2 days
    internalDeadline: formatISO(34),
    status: 'in_progress',
    advanceRequired: 35000,
    advancePaid: 35000,
    deliveryMethod: 'Campus Pickup',
    notes: 'Writer on track; 15 pages written so far.',
  },
  {
    id: 'ord-8',
    orderCode: 'AH-1008',
    customerId: 'c-4',
    customerName: 'Tanvi Mehta',
    customerPhone: '+91 97650 44004',
    customerCollege: 'Symbiosis Law School',
    subject: 'Constitutional Law Fundamental Rights Essay',
    pageCount: 18,
    customerRatePerPage: 3200, // ₹32/pg
    writerId: 'w-3',
    writerName: 'Snehal Patil',
    writerRatePerPage: 1500, // ₹15/pg
    customerTotal: 57600, // ₹576.00
    writerTotal: 27000, // ₹270.00
    grossCommission: 30600, // ₹306.00
    customerDeadline: formatISO(60), // 2.5 days
    internalDeadline: formatISO(40),
    status: 'submitted',
    advanceRequired: 28800,
    advancePaid: 28800,
    deliveryMethod: 'Speed Post Courier',
    notes: 'Writer completed and uploaded work scans. Needs manager QC.',
  },
  {
    id: 'ord-9',
    orderCode: 'AH-1009',
    customerId: 'c-5',
    customerName: 'Kunal Shah',
    customerPhone: '+91 97650 55005',
    customerCollege: 'BMCC Pune',
    subject: 'Cost & Management Accounting Problem Set',
    pageCount: 50,
    customerRatePerPage: 1800, // ₹18/pg
    writerId: 'w-4',
    writerName: 'Amit Kulkarni',
    writerRatePerPage: 800, // ₹8/pg
    customerTotal: 90000, // ₹900.00
    writerTotal: 40000, // ₹400.00
    grossCommission: 50000, // ₹500.00
    customerDeadline: formatISO(18), // Tomorrow morning
    internalDeadline: formatISO(8),
    status: 'quality_check',
    advanceRequired: 45000,
    advancePaid: 45000,
    deliveryMethod: 'Pickup',
    notes: 'Manager checking handwriting uniformity and margin guidelines.',
  },
  {
    id: 'ord-10',
    orderCode: 'AH-1010',
    customerId: 'c-6',
    customerName: 'Ananya Kulkarni',
    customerPhone: '+91 97650 66006',
    customerCollege: 'Savitribai Phule Pune University',
    subject: 'Operating Systems Virtual Memory Assignment',
    pageCount: 20,
    customerRatePerPage: 2200, // ₹22/pg
    writerId: 'w-1',
    writerName: 'Pooja Sharma',
    writerRatePerPage: 1000, // ₹10/pg
    customerTotal: 44000, // ₹440.00
    writerTotal: 20000, // ₹200.00
    grossCommission: 24000, // ₹240.00
    customerDeadline: formatISO(12), // Today evening
    internalDeadline: formatISO(-2),
    status: 'ready_for_delivery',
    advanceRequired: 22000,
    advancePaid: 44000, // Fully paid!
    deliveryMethod: 'Main Gate Pickup',
    notes: 'Packaged with assignment cover sheet. Customer notified via WhatsApp.',
  },
  {
    id: 'ord-11',
    orderCode: 'AH-1011',
    customerId: 'c-1',
    customerName: 'Aditya Verma',
    customerPhone: '+91 97650 11001',
    customerCollege: 'COEP Technological University',
    subject: 'Applied Mathematics Numerical Methods',
    pageCount: 15,
    customerRatePerPage: 2000, // ₹20/pg
    writerId: 'w-2',
    writerName: 'Rahul Deshmukh',
    writerRatePerPage: 1200, // ₹12/pg
    customerTotal: 30000, // ₹300.00
    writerTotal: 18000, // ₹180.00
    grossCommission: 12000, // ₹120.00
    customerDeadline: formatISO(-48),
    internalDeadline: formatISO(-72),
    status: 'completed',
    advanceRequired: 15000,
    advancePaid: 30000, // Fully paid
    deliveryMethod: 'Campus Handover',
    notes: 'Order delivered, customer paid full balance, writer payout settled.',
  },
  {
    id: 'ord-12',
    orderCode: 'AH-1012',
    customerId: 'c-8',
    customerName: 'Riya Sen',
    customerPhone: '+91 97650 88008',
    customerCollege: 'Bharati Vidyapeeth University',
    subject: 'Organic Chemistry Practical Manual',
    pageCount: 12,
    customerRatePerPage: 2500, // ₹25/pg
    writerId: null,
    writerName: null,
    writerRatePerPage: null,
    customerTotal: 30000, // ₹300.00
    writerTotal: 0,
    grossCommission: 0,
    customerDeadline: formatISO(-24),
    internalDeadline: formatISO(-36),
    status: 'cancelled',
    advanceRequired: 15000,
    advancePaid: 0,
    deliveryMethod: 'Cancelled',
    notes: 'Customer cancelled prior to allocation. College postponed assignment.',
  },
]

// ---------------------------------------------------------------------------
// SAMPLE CUSTOMER PAYMENTS
// ---------------------------------------------------------------------------
export const DEMO_PAYMENTS: DemoPayment[] = [
  {
    id: 'pay-1',
    orderId: 'ord-4',
    orderCode: 'AH-1004',
    customerName: 'Kunal Shah',
    amount: 36000, // ₹360.00
    method: 'upi',
    status: 'confirmed',
    transactionReference: '430198273612',
    receivedAt: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
    notes: '50% Advance received via GPay.',
  },
  {
    id: 'pay-2',
    orderId: 'ord-5',
    orderCode: 'AH-1005',
    customerName: 'Vikram More',
    amount: 38500, // ₹385.00
    method: 'upi',
    status: 'confirmed',
    transactionReference: '430199182734',
    receivedAt: new Date(Date.now() - 18 * 3600 * 1000).toISOString(),
    notes: 'Advance verified against bank statement.',
  },
  {
    id: 'pay-3',
    orderId: 'ord-6',
    orderCode: 'AH-1006',
    customerName: 'Priya Nair',
    amount: 52800, // ₹528.00 (100% full payment)
    method: 'upi',
    status: 'confirmed',
    transactionReference: '430200871625',
    receivedAt: new Date(Date.now() - 36 * 3600 * 1000).toISOString(),
    notes: 'Full amount paid upfront through PhonePe.',
  },
  {
    id: 'pay-4',
    orderId: 'ord-7',
    orderCode: 'AH-1007',
    customerName: 'Aditya Verma',
    amount: 35000, // ₹350.00
    method: 'upi',
    status: 'confirmed',
    transactionReference: '430201992837',
    receivedAt: new Date(Date.now() - 12 * 3600 * 1000).toISOString(),
    notes: 'Advance received.',
  },
  {
    id: 'pay-5',
    orderId: 'ord-8',
    orderCode: 'AH-1008',
    customerName: 'Tanvi Mehta',
    amount: 28800, // ₹288.00
    method: 'upi',
    status: 'confirmed',
    transactionReference: '430202119928',
    receivedAt: new Date(Date.now() - 14 * 3600 * 1000).toISOString(),
    notes: 'Advance received.',
  },
  {
    id: 'pay-6',
    orderId: 'ord-9',
    orderCode: 'AH-1009',
    customerName: 'Kunal Shah',
    amount: 45000, // ₹450.00
    method: 'upi',
    status: 'confirmed',
    transactionReference: '430203876541',
    receivedAt: new Date(Date.now() - 10 * 3600 * 1000).toISOString(),
    notes: 'Advance received.',
  },
  {
    id: 'pay-7',
    orderId: 'ord-10',
    orderCode: 'AH-1010',
    customerName: 'Ananya Kulkarni',
    amount: 44000, // ₹440.00 (Full payment)
    method: 'upi',
    status: 'confirmed',
    transactionReference: '430204661829',
    receivedAt: new Date(Date.now() - 8 * 3600 * 1000).toISOString(),
    notes: '100% payment cleared.',
  },
  {
    id: 'pay-8',
    orderId: 'ord-11',
    orderCode: 'AH-1011',
    customerName: 'Aditya Verma',
    amount: 30000, // ₹300.00
    method: 'upi',
    status: 'confirmed',
    transactionReference: '430190772819',
    receivedAt: new Date(Date.now() - 72 * 3600 * 1000).toISOString(),
    notes: 'Order fully settled and closed.',
  },
  {
    id: 'pay-9',
    orderId: 'ord-3',
    orderCode: 'AH-1003',
    customerName: 'Tanvi Mehta',
    amount: 30000, // ₹300.00
    method: 'upi',
    status: 'claimed', // PENDING ADMIN VERIFICATION!
    transactionReference: '430209448812',
    receivedAt: new Date(Date.now() - 1 * 3600 * 1000).toISOString(),
    notes: 'Customer submitted UTR. Verification against UPI app pending.',
  },
  {
    id: 'pay-10',
    orderId: 'ord-8',
    orderCode: 'AH-1008',
    customerName: 'Tanvi Mehta',
    amount: 28800, // ₹288.00 (Balance payment claimed)
    method: 'upi',
    status: 'claimed', // PENDING ADMIN VERIFICATION!
    transactionReference: '430210557718',
    receivedAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
    notes: 'Customer submitted final balance screenshot after submission review.',
  },
]

// ---------------------------------------------------------------------------
// SAMPLE WRITER PAYOUTS
// ---------------------------------------------------------------------------
export const DEMO_PAYOUTS: DemoPayout[] = [
  {
    id: 'payout-1',
    writerId: 'w-2',
    writerName: 'Rahul Deshmukh',
    orderId: 'ord-11',
    orderCode: 'AH-1011',
    amount: 18000, // ₹180.00
    status: 'paid',
    paidAt: new Date(Date.now() - 48 * 3600 * 1000).toISOString(),
    paymentMethod: 'UPI Direct',
    paymentReference: 'PAY-10928',
    notes: 'Order passed QC and delivered. Payout recorded by manager.',
  },
  {
    id: 'payout-2',
    writerId: 'w-1',
    writerName: 'Pooja Sharma',
    orderId: 'ord-10',
    orderCode: 'AH-1010',
    amount: 20000, // ₹200.00
    status: 'paid',
    paidAt: new Date(Date.now() - 4 * 3600 * 1000).toISOString(),
    paymentMethod: 'UPI Direct',
    paymentReference: 'PAY-10929',
    notes: 'Order packaged for delivery; writer payout approved.',
  },
  {
    id: 'payout-3',
    writerId: 'w-3',
    writerName: 'Snehal Patil',
    orderId: 'ord-8',
    orderCode: 'AH-1008',
    amount: 27000, // ₹270.00
    status: 'pending',
    paymentMethod: 'UPI',
    notes: 'Pending final QC approval from manager.',
  },
  {
    id: 'payout-4',
    writerId: 'w-4',
    writerName: 'Amit Kulkarni',
    orderId: 'ord-9',
    orderCode: 'AH-1009',
    amount: 40000, // ₹400.00
    status: 'pending',
    paymentMethod: 'UPI',
    notes: 'Pending quality check sign-off.',
  },
]

// ---------------------------------------------------------------------------
// FINANCIAL TOTALS CALCULATION
// ---------------------------------------------------------------------------
export function getDemoFinancialSummary() {
  // Booked calculations: orders with writer assigned (ord-5, 6, 7, 8, 9, 10, 11)
  const confirmedOrders = DEMO_ORDERS.filter(
    (o) => o.status !== 'cancelled' && o.status !== 'new_enquiry'
  )
  const totalBookedCustomerRevenue = confirmedOrders.reduce(
    (sum, o) => sum + o.customerTotal,
    0
  )
  const totalBookedWriterCost = confirmedOrders.reduce(
    (sum, o) => sum + o.writerTotal,
    0
  )
  const bookedGrossCommission = totalBookedCustomerRevenue - totalBookedWriterCost

  // Cash ledger: Confirmed customer payments
  const confirmedCustomerReceipts = DEMO_PAYMENTS
    .filter((p) => p.status === 'confirmed')
    .reduce((sum, p) => sum + p.amount, 0)

  // Cash ledger: Actual writer payouts made
  const completedWriterPayouts = DEMO_PAYOUTS
    .filter((p) => p.status === 'paid')
    .reduce((sum, p) => sum + p.amount, 0)

  // Realized Cash Margin = Confirmed Receipts - Payouts Actually Made
  const realizedCashMargin = confirmedCustomerReceipts - completedWriterPayouts

  const pendingCustomerPayments = DEMO_PAYMENTS
    .filter((p) => p.status === 'claimed')
    .reduce((sum, p) => sum + p.amount, 0)

  const pendingWriterPayouts = DEMO_PAYOUTS
    .filter((p) => p.status === 'pending')
    .reduce((sum, p) => sum + p.amount, 0)

  return {
    totalBookedCustomerRevenue,
    totalBookedWriterCost,
    bookedGrossCommission,
    confirmedCustomerReceipts,
    completedWriterPayouts,
    realizedCashMargin,
    pendingCustomerPayments,
    pendingWriterPayouts,
  }
}

