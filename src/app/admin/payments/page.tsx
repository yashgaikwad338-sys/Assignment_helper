'use client'

import { useState, useEffect, useTransition } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  getPayments,
  recordPaymentClaim,
  verifyPayment,
  rejectPayment,
  getPaymentReceiptSignedUrl,
} from '@/app/actions/payments'
import { getOrders } from '@/app/actions/orders'
import { CustomerPayment, Order, PaymentMethod } from '@/lib/types'
import { formatPaise, rupeesToPaise } from '@/lib/currency'
import { computeOrderPaymentBreakdown } from '@/lib/order-validation'

export default function PaymentsPage() {
  const searchParams = useSearchParams()
  const [payments, setPayments] = useState<CustomerPayment[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  // Modals
  const [showRecordModal, setShowRecordModal] = useState(false)
  const [rejectingPayment, setRejectingPayment] = useState<CustomerPayment | null>(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [viewingReceiptId, setViewingReceiptId] = useState<string | null>(null)

  const [isPending, startTransition] = useTransition()

  // Form state
  const [selectedOrderId, setSelectedOrderId] = useState('')
  const [amountRs, setAmountRs] = useState<number>(500)
  const [method, setMethod] = useState<PaymentMethod>('upi')
  const [utrReference, setUtrReference] = useState('')
  const [notes, setNotes] = useState('')

  const handleViewReceipt = async (paymentId: string) => {
    setViewingReceiptId(paymentId)
    const res = await getPaymentReceiptSignedUrl(paymentId)
    setViewingReceiptId(null)
    if (res.success && res.data?.signedUrl) {
      window.open(res.data.signedUrl, '_blank')
    } else {
      setError(res.error || 'Failed to open receipt link.')
    }
  }

  const loadData = async () => {
    setLoading(true)
    setError(null)
    const [payRes, ordRes] = await Promise.all([
      getPayments({ status: filter }),
      getOrders(),
    ])

    if (payRes.success && payRes.data) {
      setPayments(payRes.data)
    } else {
      setError(payRes.error || 'Failed to load payments')
    }

    if (ordRes.success && ordRes.data) {
      setOrders(ordRes.data)
    }
    setLoading(false)
  }

  useEffect(() => {
    loadData()
  }, [filter])

  useEffect(() => {
    if (searchParams?.get('new') === 'true') {
      setShowRecordModal(true)
      const paramOrderId = searchParams.get('orderId')
      if (paramOrderId) {
        setSelectedOrderId(paramOrderId)
      }
      const paramAmount = searchParams.get('amount')
      if (paramAmount) {
        const parsed = parseInt(paramAmount, 10)
        if (!isNaN(parsed) && parsed > 0) {
          setAmountRs(parsed)
        }
      }
    }
  }, [searchParams])

  const flashSuccess = (msg: string) => {
    setSuccessMsg(msg)
    setTimeout(() => setSuccessMsg(null), 4000)
  }

  const handleRecordClaim = (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedOrderId) {
      setError('Please select an order')
      return
    }
    if (amountRs <= 0) {
      setError('Payment amount must be greater than zero')
      return
    }

    startTransition(async () => {
      setError(null)
      const res = await recordPaymentClaim({
        orderId: selectedOrderId,
        amountPaise: rupeesToPaise(amountRs),
        method,
        transactionReference: utrReference.trim() || undefined,
        notes: notes.trim() || undefined,
      })

      if (res.success) {
        setShowRecordModal(false)
        setSelectedOrderId('')
        setAmountRs(500)
        setUtrReference('')
        setNotes('')
        flashSuccess(
          `Payment claim of ₹${amountRs.toLocaleString('en-IN')} submitted for verification!`
        )
        loadData()
      } else {
        setError(res.error || 'Failed to record payment claim')
      }
    })
  }

  const handleVerify = (payment: CustomerPayment) => {
    startTransition(async () => {
      setError(null)
      const res = await verifyPayment(payment.id)
      if (res.success) {
        flashSuccess(
          `Payment of ${formatPaise(payment.amount)} verified! Realized in accounts.`
        )
        loadData()
      } else {
        setError(res.error || 'Failed to verify payment')
      }
    })
  }

  const handleReject = (e: React.FormEvent) => {
    e.preventDefault()
    if (!rejectingPayment) return
    if (!rejectionReason.trim()) {
      setError('A specific rejection reason is mandatory when declining a payment claim.')
      return
    }

    startTransition(async () => {
      setError(null)
      const res = await rejectPayment(rejectingPayment.id, rejectionReason.trim())
      if (res.success) {
        setRejectingPayment(null)
        setRejectionReason('')
        flashSuccess(`Payment claim marked as rejected.`)
        loadData()
      } else {
        setError(res.error || 'Failed to reject payment')
      }
    })
  }

  // Calculate live financial reconciliation metrics
  const totalConfirmed = payments
    .filter((p) => p.status === 'confirmed')
    .reduce((sum, p) => sum + p.amount, 0)

  const totalClaimed = payments
    .filter((p) => p.status === 'claimed')
    .reduce((sum, p) => sum + p.amount, 0)

  const filteredPayments = payments.filter((p) => {
    if (!search.trim()) return true
    const q = search.toLowerCase().trim()
    return (
      p.order?.order_code?.toLowerCase().includes(q) ||
      p.order?.customer?.name?.toLowerCase().includes(q) ||
      (p.transaction_reference && p.transaction_reference.toLowerCase().includes(q))
    )
  })

  // Selected order details preview in modal
  const activeOrderObj = orders.find((o) => o.id === selectedOrderId)

  return (
    <div className="space-y-6">
      {/* Toast Alert Messages */}
      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl flex items-center justify-between text-sm shadow-sm">
          <div className="flex items-center gap-2">
            <span>✅</span>
            <span className="font-medium">{successMsg}</span>
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-600 hover:text-emerald-900 text-xs">
            ✕
          </button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl flex items-center justify-between text-sm shadow-sm">
          <div className="flex items-center gap-2">
            <span>⚠️</span>
            <span className="font-medium">{error}</span>
          </div>
          <button onClick={() => setError(null)} className="text-red-600 hover:text-red-900 text-xs">
            ✕
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-gray-900">Customer Payments Ledger</h1>
            <span className="text-xs bg-gray-900 text-white font-medium px-2.5 py-0.5 rounded-full">
              Two-Step Reconciliation
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Student submits UTR/Transaction claim → Manager verifies against bank statement before realization
          </p>
        </div>
        <button
          onClick={() => {
            setSelectedOrderId('')
            setAmountRs(500)
            setUtrReference('')
            setNotes('')
            setShowRecordModal(true)
          }}
          className="text-xs font-semibold px-4 py-2 bg-gray-900 text-white rounded-lg hover:bg-gray-800 shadow-sm transition-colors flex items-center gap-1.5 self-start sm:self-auto"
        >
          <span>💰</span>
          <span>Record Payment Claim</span>
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-emerald-200 p-5 shadow-sm space-y-1.5 bg-emerald-50/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
              Verified Receipts (Cash In Hand)
            </span>
            <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full">
              Realized
            </span>
          </div>
          <div className="text-2xl font-bold text-emerald-950">
            {formatPaise(totalConfirmed)}
          </div>
          <p className="text-xs text-emerald-700">
            Confirmed customer payments checked against manager bank/UPI account
          </p>
        </div>

        <div className="bg-white rounded-xl border border-amber-200 p-5 shadow-sm space-y-1.5 bg-amber-50/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-800">
              Unverified Payment Claims
            </span>
            <span className="text-[10px] bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded-full">
              Never Treated As Realized
            </span>
          </div>
          <div className="text-2xl font-bold text-amber-950">
            {formatPaise(totalClaimed)}
          </div>
          <p className="text-xs text-amber-700">
            Pending student UTR submissions awaiting manager verification
          </p>
        </div>
      </div>

      {/* Filter and Search */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            placeholder="Search by order code, student name, or UTR / reference number..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-xs"
          />
          <div className="flex items-center gap-2">
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg text-xs bg-white text-gray-700"
            >
              <option value="all">All Claims</option>
              <option value="claimed">Claimed (Pending Verification)</option>
              <option value="confirmed">Confirmed (Verified)</option>
              <option value="rejected">Rejected</option>
            </select>
            <button
              onClick={loadData}
              className="px-3 py-2 border border-gray-200 rounded-lg text-xs text-gray-600 hover:bg-gray-50"
            >
              🔄
            </button>
          </div>
        </div>
      </div>

      {/* Ledger Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-xs text-gray-500">
            <div className="w-6 h-6 border-2 border-gray-900 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            Loading payments ledger from Supabase...
          </div>
        ) : filteredPayments.length === 0 ? (
          <div className="p-12 text-center">
            <span className="text-4xl">💰</span>
            <p className="text-sm font-semibold text-gray-700 mt-3">No payments recorded</p>
            <p className="text-xs text-gray-400 mt-1">
              Customer payment claims will appear here for manager review and reconciliation.
            </p>
            <button
              onClick={() => setShowRecordModal(true)}
              className="mt-4 px-4 py-2 bg-gray-900 text-white rounded-lg text-xs font-semibold hover:bg-gray-800"
            >
              + Record Payment Claim
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-4">Order Code</th>
                  <th className="py-3 px-4">Student Customer</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Method & UTR</th>
                  <th className="py-3 px-4">Claim Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Verification Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredPayments.map((p) => {
                  const isClaimed = p.status === 'claimed'
                  const isConfirmed = p.status === 'confirmed'
                  const isRejected = p.status === 'rejected'

                  return (
                    <tr key={p.id} className="hover:bg-gray-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-gray-900">
                        {p.order?.order_code || 'N/A'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-gray-900">
                          {p.order?.customer?.name || 'Customer'}
                        </div>
                        <div className="text-[11px] text-gray-400">
                          {p.order?.customer?.phone}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-bold text-gray-900 text-sm">
                        {formatPaise(p.amount)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="uppercase font-semibold text-gray-700">{p.method}</div>
                        <div className="font-mono text-[11px] text-gray-500">
                          UTR: {p.transaction_reference || 'Not provided'}
                        </div>
                        {p.proof_path && (
                          <button
                            type="button"
                            onClick={() => handleViewReceipt(p.id)}
                            disabled={viewingReceiptId === p.id}
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 underline"
                          >
                            <span>📎</span>
                            <span>{viewingReceiptId === p.id ? 'Loading...' : 'View Receipt'}</span>
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-4 text-gray-600">
                        {new Date(p.created_at).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                            isConfirmed
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                              : isClaimed
                              ? 'bg-amber-100 text-amber-800 border-amber-200'
                              : 'bg-red-100 text-red-800 border-red-200'
                          }`}
                        >
                          {isConfirmed ? '✓ Verified' : isClaimed ? '⏳ Claimed (Unverified)' : '✕ Rejected'}
                        </span>
                        {isRejected && p.rejection_reason && (
                          <div className="text-[10px] text-red-600 max-w-xs mt-1 font-medium italic">
                            Reason: {p.rejection_reason}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right space-x-1">
                        {isClaimed && (
                          <>
                            <button
                              onClick={() => handleVerify(p)}
                              disabled={isPending}
                              className="px-2.5 py-1 text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded shadow-sm disabled:opacity-50"
                            >
                              Verify & Confirm
                            </button>
                            <button
                              onClick={() => {
                                setRejectingPayment(p)
                                setRejectionReason('')
                              }}
                              disabled={isPending}
                              className="px-2.5 py-1 text-[11px] font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {isConfirmed && (
                          <span className="text-[11px] text-emerald-700 font-medium">
                            Confirmed in Bank
                          </span>
                        )}
                        {isRejected && (
                          <span className="text-[11px] text-red-600 italic">
                            Rejected Claim
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* MODAL: Record Payment Claim */}
      {/* ========================================================================= */}
      {showRecordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-base font-bold text-gray-900">Record Payment Claim</h2>
                <p className="text-xs text-gray-500">Log customer payment claim for verification</p>
              </div>
              <button
                onClick={() => setShowRecordModal(false)}
                className="text-gray-400 hover:text-gray-600 text-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleRecordClaim} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Select Order *
                </label>
                <select
                  value={selectedOrderId}
                  onChange={(e) => {
                    setSelectedOrderId(e.target.value)
                    const ord = orders.find((o) => o.id === e.target.value)
                    if (ord) {
                      const breakdown = computeOrderPaymentBreakdown(
                        ord.customer_total,
                        ord.customer_payments,
                        50,
                        ord.status
                      )
                      setAmountRs(
                        breakdown.suggestedPaymentPaise > 0
                          ? Math.round(breakdown.suggestedPaymentPaise / 100)
                          : Math.round(ord.customer_total / 200)
                      )
                    }
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs bg-white text-gray-900"
                  required
                >
                  <option value="">-- Choose Order to Credit --</option>
                  {orders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.order_code} — {o.customer?.name} ({formatPaise(o.customer_total)})
                    </option>
                  ))}
                </select>
              </div>

              {activeOrderObj && (() => {
                const breakdown = computeOrderPaymentBreakdown(
                  activeOrderObj.customer_total,
                  activeOrderObj.customer_payments,
                  50,
                  activeOrderObj.status
                )
                return (
                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 text-xs text-blue-900 space-y-1">
                    <div className="flex justify-between font-bold">
                      <span>Order Total:</span>
                      <span>{formatPaise(activeOrderObj.customer_total)}</span>
                    </div>
                    <div className="flex justify-between text-blue-700">
                      <span>Confirmed Received:</span>
                      <span className="font-semibold text-emerald-700">{formatPaise(breakdown.confirmedPaidPaise)}</span>
                    </div>
                    {breakdown.claimedPendingPaise > 0 && (
                      <div className="flex justify-between text-amber-700">
                        <span>Unverified Claims Pending:</span>
                        <span className="font-semibold">{formatPaise(breakdown.claimedPendingPaise)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-blue-800 border-t border-blue-200 pt-1">
                      <span>Outstanding Advance (50%):</span>
                      <span className="font-bold text-amber-900">{formatPaise(breakdown.outstandingAdvancePaise)}</span>
                    </div>
                    <div className="flex justify-between text-blue-950 font-bold">
                      <span>Total Remaining Balance:</span>
                      <span>{formatPaise(breakdown.outstandingBalancePaise)}</span>
                    </div>
                  </div>
                )
              })()}

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Payment Amount (₹) *
                </label>
                <input
                  type="number"
                  min="1"
                  value={amountRs}
                  onChange={(e) => setAmountRs(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  required
                />
                <span className="text-[10px] text-gray-400">Stored in integer paise ({rupeesToPaise(amountRs)}p)</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Method</label>
                  <select
                    value={method}
                    onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs bg-white"
                  >
                    <option value="upi">UPI (GPay, PhonePe, Paytm)</option>
                    <option value="cash">Cash (In-person Pune)</option>
                    <option value="bank_transfer">Bank NEFT/IMPS</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    UTR / Reference #
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 401928374655"
                    value={utrReference}
                    onChange={(e) => setUtrReference(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Student sent screenshot on WhatsApp"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowRecordModal(false)}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-5 py-2 bg-gray-900 text-white rounded-lg text-xs font-bold hover:bg-gray-800 disabled:opacity-50"
                >
                  {isPending ? 'Recording...' : 'Record Claim'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: Reject Payment Claim */}
      {/* ========================================================================= */}
      {rejectingPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-sm font-bold text-red-700">Reject Payment Claim</h3>
            <p className="text-xs text-gray-600">
              Rejecting payment claim of {formatPaise(rejectingPayment.amount)} for{' '}
              <span className="font-mono font-bold">{rejectingPayment.order?.order_code}</span>.
            </p>

            <form onSubmit={handleReject} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Rejection Reason
                </label>
                <input
                  type="text"
                  placeholder="e.g. UTR not matching statement, invalid amount"
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setRejectingPayment(null)}
                  className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs text-gray-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending || !rejectionReason.trim()}
                  className="px-4 py-1.5 bg-red-600 text-white rounded-lg text-xs font-bold hover:bg-red-700 disabled:opacity-50"
                >
                  Confirm Rejection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
