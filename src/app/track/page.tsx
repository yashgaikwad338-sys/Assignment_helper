'use client'

import { useState, useEffect, useTransition } from 'react'
import Link from 'next/link'
import {
  trackOrder,
  submitCustomerPaymentClaim,
  uploadPaymentReceipt,
  getCustomerReceiptSignedUrl,
  PublicOrderDetails,
} from '@/app/actions/tracking'
import { formatPaise, rupeesToPaise } from '@/lib/currency'
import { OrderStatus } from '@/lib/types'

const STEPPER_STAGES: Array<{
  key: string
  label: string
  statuses: OrderStatus[]
  description: string
}> = [
  {
    key: 'order_received',
    label: '1. Order Received',
    statuses: ['new_enquiry', 'quoted'],
    description: 'Enquiry received, page count & quote calculated.',
  },
  {
    key: 'advance',
    label: '2. Advance Payment',
    statuses: ['awaiting_advance'],
    description: 'Awaiting minimum advance payment confirmation.',
  },
  {
    key: 'in_progress',
    label: '3. In Progress',
    statuses: ['ready_to_allocate', 'allocated', 'in_progress'],
    description: 'Handwritten assignment is being written by allocated Pune writer.',
  },
  {
    key: 'quality_check',
    label: '4. Quality Check',
    statuses: ['submitted', 'quality_check'],
    description: 'Writer submitted pages; manager verifying handwriting & guidelines.',
  },
  {
    key: 'delivery',
    label: '5. Ready for Delivery',
    statuses: ['ready_for_delivery', 'delivered'],
    description: 'Quality check approved! Assignment is ready for handover or pickup.',
  },
  {
    key: 'completed',
    label: '6. Completed',
    statuses: ['completed'],
    description: 'Assignment handed over and verified.',
  },
]

function getStageIndex(status: OrderStatus): number {
  if (status === 'cancelled') return -1
  for (let i = 0; i < STEPPER_STAGES.length; i++) {
    if (STEPPER_STAGES[i].statuses.includes(status)) {
      return i
    }
  }
  return 0
}

export default function TrackOrderPage() {
  const [query, setQuery] = useState('')
  const [orders, setOrders] = useState<PublicOrderDetails[]>([])
  const [selectedOrder, setSelectedOrder] = useState<PublicOrderDetails | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  // Payment Claim Form
  const [showClaimForm, setShowClaimForm] = useState(false)
  const [claimAmountRs, setClaimAmountRs] = useState<number>(0)
  const [claimMethod, setClaimMethod] = useState<'upi' | 'bank_transfer' | 'cash'>('upi')
  const [claimUtr, setClaimUtr] = useState('')
  const [receiptFile, setReceiptFile] = useState<File | null>(null)
  const [claimNotes, setClaimNotes] = useState('')
  const [claimSuccess, setClaimSuccess] = useState<string | null>(null)
  const [claimError, setClaimError] = useState<string | null>(null)
  const [isClaiming, startClaimTransition] = useTransition()
  const [copiedUpi, setCopiedUpi] = useState(false)
  const [viewingReceiptId, setViewingReceiptId] = useState<string | null>(null)

  // Auto-fetch if token query param provided
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const token = params.get('token')
      if (token && token.trim().startsWith('ah_trk_')) {
        setQuery(token.trim())
        startTransition(async () => {
          const res = await trackOrder(token.trim())
          if (res.success && res.data && res.data.length > 0) {
            setOrders(res.data)
            setSelectedOrder(res.data[0])
            const defaultClaim =
              res.data[0].remainingBalancePaise > 0
                ? res.data[0].remainingBalancePaise / 100
                : (res.data[0].customerTotalPaise * 0.5) / 100
            setClaimAmountRs(Math.round(defaultClaim))
          } else {
            setError(res.error || 'No matching orders found.')
          }
        })
      }
    }
  }, [])

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault()
    if (!query.trim()) return

    setError(null)
    setOrders([])
    setSelectedOrder(null)

    startTransition(async () => {
      const res = await trackOrder(query)
      if (res.success && res.data && res.data.length > 0) {
        setOrders(res.data)
        setSelectedOrder(res.data[0])
        const defaultClaim = res.data[0].remainingBalancePaise > 0
          ? res.data[0].remainingBalancePaise / 100
          : (res.data[0].customerTotalPaise * 0.5) / 100
        setClaimAmountRs(Math.round(defaultClaim))
      } else {
        setError(res.error || 'No matching orders found.')
      }
    })
  }

  const handleViewCustomerReceipt = async (paymentId: string) => {
    if (!selectedOrder?.trackingToken) return
    setViewingReceiptId(paymentId)
    const res = await getCustomerReceiptSignedUrl(selectedOrder.trackingToken, paymentId)
    setViewingReceiptId(null)
    if (res.success && res.data?.signedUrl) {
      window.open(res.data.signedUrl, '_blank')
    } else {
      setClaimError(res.error || 'Unable to open receipt.')
    }
  }

  const handleClaimPayment = (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedOrder) return

    setClaimError(null)
    setClaimSuccess(null)

    startClaimTransition(async () => {
      let receiptStoragePath: string | undefined = undefined

      if (!selectedOrder.trackingToken) {
        setClaimError('A valid tracking link is required to submit a payment claim.')
        return
      }

      if (receiptFile) {
        const formData = new FormData()
        formData.append('file', receiptFile)
        formData.append('trackingToken', selectedOrder.trackingToken)

        const uploadRes = await uploadPaymentReceipt(formData)
        if (!uploadRes.success) {
          setClaimError(uploadRes.error || 'Failed to upload payment receipt.')
          return
        }
        receiptStoragePath = uploadRes.data?.storagePath
      }

      const res = await submitCustomerPaymentClaim({
        trackingToken: selectedOrder.trackingToken,
        amountPaise: rupeesToPaise(claimAmountRs),
        method: claimMethod,
        utrReference: claimUtr.trim() || undefined,
        receiptStoragePath,
        notes: claimNotes.trim() || undefined,
      })

      if (res.success) {
        setClaimSuccess(`Payment claim for ₹${claimAmountRs} submitted successfully! Operations will verify and update your status shortly.`)
        setClaimUtr('')
        setClaimNotes('')
        setReceiptFile(null)
        setShowClaimForm(false)

        // Refresh order details using trackingToken
        const tokenToRefresh = selectedOrder.trackingToken || query
        if (tokenToRefresh) {
          const refresh = await trackOrder(tokenToRefresh)
          if (refresh.success && refresh.data && refresh.data.length > 0) {
            setSelectedOrder(refresh.data[0])
          }
        }
      } else {
        setClaimError(res.error || 'Failed to submit payment claim.')
      }
    })
  }

  const copyUpiId = (upiId: string) => {
    navigator.clipboard.writeText(upiId)
    setCopiedUpi(true)
    setTimeout(() => setCopiedUpi(false), 2000)
  }

  const activeStageIdx = selectedOrder ? getStageIndex(selectedOrder.status) : 0

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navigation */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 font-bold text-lg text-indigo-700">
            <span>✍️</span>
            <span>Assignment Helper Pune</span>
          </Link>
          <div className="flex items-center gap-4 text-sm font-medium">
            <Link href="/enquiry" className="text-slate-600 hover:text-indigo-600 transition-colors">
              Get a Quote
            </Link>
            <Link
              href="/login"
              className="text-xs px-3 py-1.5 rounded-md border border-slate-300 text-slate-600 hover:bg-slate-100 transition-colors"
            >
              Staff Login
            </Link>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {/* Hero & Search Box */}
        <div className="text-center max-w-2xl mx-auto mb-10">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900">
            Track Your Handwritten Assignment
          </h1>
          <p className="mt-3 text-base text-slate-600">
            Enter your secure <strong>256-bit Tracking Link or Token</strong> (starts with <code className="bg-slate-200 px-1.5 py-0.5 rounded text-indigo-900">ah_trk_...</code>) provided in your order confirmation to check real-time progress, page allocation, deadlines, and payment details.
          </p>

          <form onSubmit={handleSearch} className="mt-6 flex flex-col sm:flex-row gap-2 max-w-md mx-auto">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. ah_trk_a1b2c3d4..."
              className="flex-1 px-4 py-3 border border-slate-300 rounded-lg shadow-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none text-base"
              disabled={isPending}
            />
            <button
              type="submit"
              disabled={isPending || !query.trim()}
              className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold rounded-lg shadow transition-colors"
            >
              {isPending ? 'Searching...' : 'Track Order'}
            </button>
          </form>

          {error && (
            <div className="mt-4 p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-sm">
              {error}
            </div>
          )}

          {claimSuccess && (
            <div className="mt-4 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-sm">
              {claimSuccess}
            </div>
          )}
        </div>

        {/* Multiple Orders Selector if searched by phone */}
        {orders.length > 1 && (
          <div className="mb-6 p-4 bg-white border border-slate-200 rounded-xl shadow-sm">
            <p className="text-sm font-semibold text-slate-700 mb-2">Multiple orders found for this phone number. Select one to view:</p>
            <div className="flex flex-wrap gap-2">
              {orders.map((o) => (
                <button
                  key={o.orderCode}
                  onClick={() => setSelectedOrder(o)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
                    selectedOrder?.orderCode === o.orderCode
                      ? 'bg-indigo-600 text-white border-indigo-600'
                      : 'bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {o.orderCode} — {o.subject}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Selected Order Dashboard */}
        {selectedOrder && (
          <div className="space-y-6">
            {/* Header Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-3">
                  <span className="text-2xl font-black text-indigo-700">{selectedOrder.orderCode}</span>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-indigo-100 text-indigo-800 border border-indigo-200">
                    {selectedOrder.status.replace(/_/g, ' ')}
                  </span>
                </div>
                <h2 className="text-lg font-bold text-slate-900 mt-1">{selectedOrder.subject}</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Ordered on {new Date(selectedOrder.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} • {selectedOrder.pageCount} Pages • Student: {selectedOrder.maskedStudentName} • Delivery: {selectedOrder.deliveryMethod?.replace(/_/g, ' ') || 'Digital'}
                </p>
              </div>

              {selectedOrder.customerDeadline && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-right">
                  <div className="text-xs font-semibold text-slate-500 uppercase">Delivery Deadline</div>
                  <div className="text-sm font-bold text-rose-700 mt-0.5">
                    {new Date(selectedOrder.customerDeadline).toLocaleString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Doorstep / Digital Fulfillment Card */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
              <div className="flex items-center justify-between border-b pb-3 mb-3">
                <div className="flex items-center gap-2.5">
                  <span className="text-2xl">
                    {selectedOrder.deliveryMethod === 'digital_only'
                      ? '💻'
                      : selectedOrder.deliveryMethod === 'hand_delivery'
                      ? '🛵'
                      : selectedOrder.deliveryMethod === 'courier'
                      ? '📦'
                      : '🏪'}
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {selectedOrder.deliveryMethod === 'digital_only'
                        ? 'Digital Delivery (High-Res Scans & PDF)'
                        : selectedOrder.deliveryMethod === 'hand_delivery'
                        ? 'Doorstep Hand Delivery in Pune'
                        : selectedOrder.deliveryMethod === 'courier'
                        ? 'Speed Courier Dispatch'
                        : selectedOrder.deliveryMethod === 'pickup'
                        ? 'Campus / Center Pickup'
                        : 'Assignment Delivery & Fulfillment'}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {selectedOrder.deliveredAt
                        ? `Delivered on ${new Date(selectedOrder.deliveredAt).toLocaleString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : selectedOrder.status === 'ready_for_delivery'
                        ? 'Ready for dispatch / handover! Remaining balance due upon delivery.'
                        : 'Delivery will be arranged upon Quality Check completion.'}
                    </p>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${
                    selectedOrder.deliveredAt ||
                    selectedOrder.status === 'delivered' ||
                    selectedOrder.status === 'completed'
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                      : selectedOrder.status === 'ready_for_delivery'
                      ? 'bg-cyan-100 text-cyan-800 border border-cyan-300'
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}
                >
                  {selectedOrder.deliveredAt ||
                  selectedOrder.status === 'delivered' ||
                  selectedOrder.status === 'completed'
                    ? 'Delivered ✓'
                    : selectedOrder.status === 'ready_for_delivery'
                    ? 'Ready for Delivery'
                    : 'Scheduled'}
                </span>
              </div>

              {(selectedOrder.deliveryAddress || selectedOrder.deliveryNotes) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-1">
                  {selectedOrder.deliveryAddress && (
                    <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                        Delivery Address
                      </span>
                      <p className="font-medium text-slate-800 whitespace-pre-wrap">
                        {selectedOrder.deliveryAddress}
                      </p>
                    </div>
                  )}
                  {selectedOrder.deliveryNotes && (
                    <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                        Delivery Instructions
                      </span>
                      <p className="font-medium text-slate-800 whitespace-pre-wrap">
                        {selectedOrder.deliveryNotes}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Stepper Progress */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">
              <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-6">Workflow Progress</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {STEPPER_STAGES.map((stg, i) => {
                  const isPast = activeStageIdx > i
                  const isCurrent = activeStageIdx === i
                  const isFuture = activeStageIdx < i

                  return (
                    <div
                      key={stg.key}
                      className={`p-3 rounded-lg border text-center flex flex-col justify-between transition-all ${
                        isCurrent
                          ? 'bg-indigo-50 border-indigo-500 ring-2 ring-indigo-200 shadow-sm'
                          : isPast
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : 'bg-slate-50 border-slate-200 opacity-60'
                      }`}
                    >
                      <div>
                        <div className="text-base mb-1">
                          {isPast ? '✅' : isCurrent ? '⏳' : '⚪'}
                        </div>
                        <div className={`text-xs font-bold ${isCurrent ? 'text-indigo-900' : isPast ? 'text-emerald-900' : 'text-slate-500'}`}>
                          {stg.label}
                        </div>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-2">
                        {isCurrent ? stg.description : ''}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Financial Summary & Payment Options */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Payment Summary */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm flex flex-col justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-4">Payment Summary</h3>
                  <div className="space-y-3 text-sm">
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-600">Total Assignment Charge ({selectedOrder.pageCount} pages):</span>
                      <span className="font-bold text-slate-900">{formatPaise(selectedOrder.customerTotalPaise)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-600">Required Advance Payment (50%):</span>
                      <span className="font-semibold text-amber-800">{formatPaise(selectedOrder.advanceRequiredPaise)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-600">Confirmed Paid to Date:</span>
                      <span className="font-bold text-emerald-700">{formatPaise(selectedOrder.confirmedPaymentsPaise)}</span>
                    </div>
                    {selectedOrder.claimedPaymentsPaise > 0 && (
                      <div className="flex justify-between py-1 border-b border-slate-100 text-amber-700">
                        <span>Claimed Under Verification:</span>
                        <span className="font-medium">{formatPaise(selectedOrder.claimedPaymentsPaise)}</span>
                      </div>
                    )}
                    <div className="flex justify-between py-2 text-base font-extrabold text-slate-900 border-t border-slate-200">
                      <span>Remaining Balance:</span>
                      <span className={selectedOrder.remainingBalancePaise > 0 ? 'text-rose-700' : 'text-emerald-700'}>
                        {selectedOrder.remainingBalancePaise > 0 ? formatPaise(selectedOrder.remainingBalancePaise) : 'Fully Paid ✓'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-6 pt-4 border-t border-slate-100">
                  {!selectedOrder.isAdvancePaid ? (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                      ⚠️ <strong>Advance Payment Required:</strong> Writer allocation will start immediately once the advance is confirmed.
                    </div>
                  ) : selectedOrder.isFullyPaid ? (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 font-semibold">
                      🎉 Full payment confirmed! Thank you.
                    </div>
                  ) : (
                    <div className="p-3 bg-sky-50 border border-sky-200 rounded-lg text-xs text-sky-900">
                      ✓ Advance confirmed! Balance can be paid upon quality check or delivery.
                    </div>
                  )}
                </div>
              </div>

              {/* Direct UPI Payment Details */}
              <div className="bg-gradient-to-br from-indigo-50 to-slate-50 border border-indigo-100 rounded-xl p-6 shadow-sm">
                <h3 className="text-sm font-bold text-indigo-900 uppercase tracking-wider mb-2">Direct UPI Payment</h3>
                <p className="text-xs text-slate-600 mb-4">
                  Pay via any UPI app (Google Pay, PhonePe, Paytm, BHIM, CRED).
                </p>

                <div className="bg-white border border-indigo-200 rounded-lg p-4 space-y-2">
                  <div className="text-xs text-slate-500 font-medium">Official Operations UPI ID:</div>
                  <div className="flex items-center justify-between gap-2 bg-slate-50 p-2 rounded border border-slate-200 font-mono text-sm font-bold text-indigo-900">
                    <span className="truncate">{selectedOrder.managerUpiId}</span>
                    <button
                      type="button"
                      onClick={() => copyUpiId(selectedOrder.managerUpiId)}
                      className="px-2 py-1 bg-indigo-600 text-white rounded text-xs hover:bg-indigo-700 shrink-0"
                    >
                      {copiedUpi ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                  <div className="text-xs text-slate-500">
                    Verified Payee: <strong>{selectedOrder.managerPayeeName}</strong>
                  </div>
                </div>

                {/* Submit Payment Claim Toggle */}
                <div className="mt-5">
                  <button
                    onClick={() => setShowClaimForm(!showClaimForm)}
                    className="w-full py-2.5 px-4 bg-slate-900 hover:bg-black text-white font-semibold rounded-lg text-sm shadow transition-colors flex items-center justify-center gap-2"
                  >
                    <span>{showClaimForm ? 'Hide Payment Form' : "I've Made a Payment — Submit Claim"}</span>
                  </button>
                </div>

                {/* Payment Claim Submission Form */}
                {showClaimForm && (
                  <form onSubmit={handleClaimPayment} className="mt-4 p-4 bg-white border border-slate-300 rounded-lg space-y-3">
                    <h4 className="text-xs font-bold text-slate-800 uppercase">Submit Payment Verification Claim</h4>
                    <p className="text-[11px] text-slate-500">
                      Partial payments and multiple instalments are fully supported. Enter your payment details below:
                    </p>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Payment Method:</label>
                      <select
                        value={claimMethod}
                        onChange={(e) => setClaimMethod(e.target.value as 'upi' | 'bank_transfer' | 'cash')}
                        className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm bg-white focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                      >
                        <option value="upi">UPI (GPay / PhonePe / Paytm / QR)</option>
                        <option value="bank_transfer">Bank Transfer (NEFT / IMPS)</option>
                        <option value="cash">Cash (In-person Pune Office)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Amount Paid (₹):</label>
                      <input
                        type="number"
                        min="1"
                        value={claimAmountRs}
                        onChange={(e) => setClaimAmountRs(Number(e.target.value))}
                        className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                        required
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">UPI Reference / UTR Number (Optional):</label>
                      <input
                        type="text"
                        value={claimUtr}
                        onChange={(e) => setClaimUtr(e.target.value)}
                        placeholder="e.g. 431209876543"
                        className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm focus:ring-1 focus:ring-indigo-500 focus:outline-none font-mono"
                      />
                      <span className="text-[10px] text-slate-400">12-digit transaction number from your banking/UPI app.</span>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Upload Receipt Screenshot / PDF (Optional):</label>
                      <input
                        type="file"
                        accept=".pdf,image/png,image/jpeg"
                        onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                        className="w-full text-xs text-slate-500 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
                      />
                      <span className="text-[10px] text-slate-400">Accepted formats: PDF, JPG, PNG (Max 25MB). Stored securely.</span>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Notes / Remarks (Optional):</label>
                      <input
                        type="text"
                        value={claimNotes}
                        onChange={(e) => setClaimNotes(e.target.value)}
                        placeholder="e.g. Paid from HDFC account in the name of..."
                        className="w-full px-3 py-1.5 border border-slate-300 rounded text-sm focus:ring-1 focus:ring-indigo-500 focus:outline-none"
                      />
                    </div>

                    {!claimUtr.trim() && !receiptFile && (
                      <p className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded border border-amber-200">
                        ℹ️ Note: If submitting without a UTR or receipt screenshot, your claim will be routed for manual manager review.
                      </p>
                    )}

                    {claimError && (
                      <p className="text-xs text-rose-600 font-semibold">{claimError}</p>
                    )}

                    <button
                      type="submit"
                      disabled={isClaiming || claimAmountRs <= 0}
                      className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold rounded text-sm shadow transition-colors"
                    >
                      {isClaiming ? 'Submitting...' : 'Submit Payment Claim'}
                    </button>
                  </form>
                )}
              </div>
            </div>

            {/* Payment & Claim Transaction History */}
            <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm mt-6">
              <h3 className="text-sm font-bold text-slate-800 uppercase tracking-wider mb-4">Payment & Claim History</h3>

              {(!selectedOrder.payments || selectedOrder.payments.length === 0) ? (
                <p className="text-xs text-slate-500 italic py-2">
                  No payment claims submitted yet. Use &ldquo;I&apos;ve Made a Payment&rdquo; above to submit an advance or balance payment.
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {selectedOrder.payments.map((p) => {
                    const isConfirmed = p.status === 'confirmed'
                    const isClaimed = p.status === 'claimed'
                    const isRejected = p.status === 'rejected'

                    return (
                      <div key={p.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-slate-900">{formatPaise(p.amount)}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                                isConfirmed
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : isClaimed
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {isConfirmed ? '✓ Confirmed & Received' : isClaimed ? '⏳ Under Manager Verification' : '✕ Declined'}
                            </span>
                          </div>
                          {p.transactionReference && (
                            <p className="text-slate-500 font-mono text-[11px]">
                              UTR / Ref: {p.transactionReference}
                            </p>
                          )}
                          {isRejected && p.rejectionReason && (
                            <p className="text-rose-600 font-medium text-[11px]">
                              Reason: {p.rejectionReason}
                            </p>
                          )}
                          {isClaimed && (
                            <p className="text-slate-400 text-[10px]">
                              Pending claims do not reduce the outstanding balance until manager verifies receipt in bank statement.
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-3 text-slate-500 shrink-0">
                          {p.hasReceipt && (
                            <button
                              type="button"
                              onClick={() => handleViewCustomerReceipt(p.id)}
                              disabled={viewingReceiptId === p.id}
                              className="text-indigo-600 hover:text-indigo-800 underline font-medium"
                            >
                              {viewingReceiptId === p.id ? 'Opening...' : '📎 View Receipt'}
                            </button>
                          )}
                          <span>
                            {new Date(p.createdAt).toLocaleDateString('en-IN', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
