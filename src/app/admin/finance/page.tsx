'use client'

import { useState, useEffect, useTransition } from 'react'
import {
  getFinancialMetrics,
  getPayouts,
  createWriterPayout,
  markPayoutPaid,
  FinancialMetrics,
} from '@/app/actions/finance'
import { getOrders } from '@/app/actions/orders'
import { getWriters, WriterWithMetrics } from '@/app/actions/writers'
import { WriterPayout, Order } from '@/lib/types'
import { formatPaise, rupeesToPaise } from '@/lib/currency'

export default function FinancePage() {
  const [metrics, setMetrics] = useState<FinancialMetrics>({
    bookedCustomerRevenue: 0,
    bookedWriterCost: 0,
    bookedGrossCommission: 0,
    bookedMarginPercentage: 0,
    confirmedCustomerReceipts: 0,
    paidWriterPayouts: 0,
    realizedCashMargin: 0,
    realizedMarginPercentage: 0,
    pendingCustomerReceivables: 0,
    claimedUnverifiedCustomerReceipts: 0,
    pendingWriterPayouts: 0,
  })

  const [payouts, setPayouts] = useState<WriterPayout[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [writers, setWriters] = useState<WriterWithMetrics[]>([])
  const [loading, setLoading] = useState(true)
  const [payoutFilter, setPayoutFilter] = useState<'all' | 'pending' | 'paid'>('all')
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  // Modals
  const [showScheduleModal, setShowScheduleModal] = useState(false)
  const [payingPayout, setPayingPayout] = useState<WriterPayout | null>(null)

  const [isPending, startTransition] = useTransition()

  // Schedule Payout Form
  const [selectedOrderId, setSelectedOrderId] = useState('')
  const [selectedWriterId, setSelectedWriterId] = useState('')
  const [payoutAmountRs, setPayoutAmountRs] = useState<number>(0)
  const [scheduleNotes, setScheduleNotes] = useState('')

  // Mark Paid Form
  const [payMethod, setPayMethod] = useState('upi')
  const [payRef, setPayRef] = useState('')
  const [payNotes, setPayNotes] = useState('')

  const loadData = async () => {
    setLoading(true)
    setError(null)
    const [mRes, pRes, oRes, wRes] = await Promise.all([
      getFinancialMetrics(),
      getPayouts({ status: payoutFilter }),
      getOrders(),
      getWriters(),
    ])

    if (mRes.success && mRes.data) setMetrics(mRes.data)
    else setError(mRes.error || 'Failed to load financial metrics')

    if (pRes.success && pRes.data) setPayouts(pRes.data)
    if (oRes.success && oRes.data) setOrders(oRes.data)
    if (wRes.success && wRes.data) setWriters(wRes.data)

    setLoading(false)
  }

  useEffect(() => {
    loadData()
  }, [payoutFilter])

  const flashSuccess = (msg: string) => {
    setSuccessMsg(msg)
    setTimeout(() => setSuccessMsg(null), 4000)
  }

  // Handle Order Selection in Schedule Modal to prefill writer and writer_total
  const handleOrderChange = (orderId: string) => {
    setSelectedOrderId(orderId)
    const ord = orders.find((o) => o.id === orderId)
    if (ord && ord.writer_id) {
      setSelectedWriterId(ord.writer_id)
      setPayoutAmountRs((ord.writer_total || 0) / 100)
    }
  }

  // Schedule Payout after Quality Check approval
  const handleSchedulePayout = (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedOrderId || !selectedWriterId) {
      setError('Please select an eligible QC-approved order')
      return
    }

    startTransition(async () => {
      setError(null)
      const res = await createWriterPayout({
        orderId: selectedOrderId,
        writerId: selectedWriterId,
        amountPaise: rupeesToPaise(payoutAmountRs),
        notes: scheduleNotes.trim() || undefined,
      })

      if (res.success) {
        setShowScheduleModal(false)
        setSelectedOrderId('')
        setSelectedWriterId('')
        setPayoutAmountRs(0)
        setScheduleNotes('')
        flashSuccess('Writer payout scheduled successfully after Quality Check verification!')
        loadData()
      } else {
        setError(res.error || 'Failed to schedule payout')
      }
    })
  }

  // Mark Payout Paid
  const handleMarkPaid = (e: React.FormEvent) => {
    e.preventDefault()
    if (!payingPayout) return
    if (!payRef.trim()) {
      setError('Payment reference / transaction ID is required')
      return
    }

    startTransition(async () => {
      setError(null)
      const res = await markPayoutPaid(payingPayout.id, {
        paymentMethod: payMethod,
        paymentReference: payRef.trim(),
        notes: payNotes.trim() || undefined,
      })

      if (res.success) {
        setPayingPayout(null)
        setPayRef('')
        setPayNotes('')
        flashSuccess(
          `Payout of ${formatPaise(payingPayout.amount)} recorded as Paid!`
        )
        loadData()
      } else {
        setError(res.error || 'Failed to record payout')
      }
    })
  }

  // Eligible orders for writer payouts: QC passed or delivered
  const eligibleOrders = orders.filter(
    (o) =>
      ['quality_check', 'ready_for_delivery', 'delivered', 'completed'].includes(o.status) &&
      o.writer_id
  )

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
            <h1 className="text-xl font-bold text-gray-900">Finance & Margins Engine</h1>
            <span className="text-xs bg-gray-900 text-white font-medium px-2.5 py-0.5 rounded-full">
              Pune Business Model
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Realized cash margin vs booked gross commission with append-only ledger verification
          </p>
        </div>
        <button
          onClick={() => {
            setSelectedOrderId('')
            setSelectedWriterId('')
            setPayoutAmountRs(0)
            setScheduleNotes('')
            setShowScheduleModal(true)
          }}
          className="text-xs font-semibold px-4 py-2 bg-gray-900 text-white rounded-lg hover:bg-gray-800 shadow-sm transition-colors flex items-center gap-1.5 self-start sm:self-auto"
        >
          <span>💸</span>
          <span>Schedule Writer Payout</span>
        </button>
      </div>

      {/* Primary KPI Grid (Explicit Distinction: Booked vs Realized) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 1. Booked Gross Commission Card */}
        <div className="bg-white rounded-xl border border-blue-200 p-5 shadow-sm space-y-3 bg-blue-50/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-800">
              1. Booked Gross Commission
            </span>
            <span className="text-[10px] bg-blue-100 text-blue-800 font-bold px-2 py-0.5 rounded-full border border-blue-200">
              Accrual (Contracted)
            </span>
          </div>
          <div className="text-3xl font-bold text-blue-950">
            {formatPaise(metrics.bookedGrossCommission)}
          </div>
          <div className="text-xs text-blue-900/80 space-y-1 pt-1 border-t border-blue-200/60">
            <div className="flex justify-between">
              <span>Customer Revenue Booked:</span>
              <span className="font-semibold">{formatPaise(metrics.bookedCustomerRevenue)}</span>
            </div>
            <div className="flex justify-between">
              <span>Writer Cost Obligation:</span>
              <span className="font-semibold">{formatPaise(metrics.bookedWriterCost)}</span>
            </div>
            <div className="flex justify-between font-bold text-blue-950 pt-1">
              <span>Booked Margin:</span>
              <span>{metrics.bookedMarginPercentage}%</span>
            </div>
          </div>
        </div>

        {/* 2. Realized Cash Margin Card */}
        <div className="bg-white rounded-xl border border-emerald-300 p-5 shadow-sm space-y-3 bg-emerald-50/30">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
              2. Realized Cash Margin
            </span>
            <span className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-full border border-emerald-200">
              Realized (Cash In Hand)
            </span>
          </div>
          <div className="text-3xl font-bold text-emerald-950">
            {formatPaise(metrics.realizedCashMargin)}
          </div>
          <div className="text-xs text-emerald-900/80 space-y-1 pt-1 border-t border-emerald-200/60">
            <div className="flex justify-between">
              <span>Confirmed Customer Receipts:</span>
              <span className="font-semibold">{formatPaise(metrics.confirmedCustomerReceipts)}</span>
            </div>
            <div className="flex justify-between">
              <span>Actual Writer Payouts Made:</span>
              <span className="font-semibold">{formatPaise(metrics.paidWriterPayouts)}</span>
            </div>
            <div className="flex justify-between font-bold text-emerald-950 pt-1">
              <span>Realized Cash Margin:</span>
              <span>{metrics.realizedMarginPercentage}%</span>
            </div>
          </div>
        </div>
      </div>

      {/* Secondary Financial Indicators */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
            Pending Customer Receivables
          </span>
          <p className="text-xl font-bold text-gray-900">
            {formatPaise(metrics.pendingCustomerReceivables)}
          </p>
          <p className="text-[11px] text-gray-500">
            Uncollected balance from booked customer orders
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600">
            Unverified Customer Claims
          </span>
          <p className="text-xl font-bold text-amber-900">
            {formatPaise(metrics.claimedUnverifiedCustomerReceipts)}
          </p>
          <p className="text-[11px] text-gray-500">
            Submitted UTR claims awaiting manager verification
          </p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-orange-600">
            Pending Writer Payouts
          </span>
          <p className="text-xl font-bold text-orange-900">
            {formatPaise(metrics.pendingWriterPayouts)}
          </p>
          <p className="text-[11px] text-gray-500">
            QC-approved payouts scheduled for disbursement
          </p>
        </div>
      </div>

      {/* Writer Payouts Management Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-gray-900">Writer Payouts Ledger</h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Strict Rule: Manager records payouts only after Quality-Check verification is approved
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={payoutFilter}
              onChange={(e) => setPayoutFilter(e.target.value as any)}
              className="px-3 py-1.5 border border-gray-300 rounded-lg text-xs bg-white text-gray-700"
            >
              <option value="all">All Payouts</option>
              <option value="pending">Pending Disbursement</option>
              <option value="paid">Paid & Settled</option>
            </select>
            <button
              onClick={loadData}
              className="px-3 py-1.5 border border-gray-200 rounded-lg text-xs text-gray-600 hover:bg-gray-50"
            >
              🔄
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center text-xs text-gray-500">
            <div className="w-6 h-6 border-2 border-gray-900 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            Loading payouts ledger...
          </div>
        ) : payouts.length === 0 ? (
          <div className="p-12 text-center">
            <span className="text-4xl">💸</span>
            <p className="text-sm font-semibold text-gray-700 mt-3">No writer payouts found</p>
            <p className="text-xs text-gray-400 mt-1">
              Once an order reaches Quality Check, schedule the writer payout here.
            </p>
            {eligibleOrders.length > 0 && (
              <button
                onClick={() => setShowScheduleModal(true)}
                className="mt-4 px-4 py-2 bg-gray-900 text-white rounded-lg text-xs font-semibold hover:bg-gray-800"
              >
                + Schedule Payout ({eligibleOrders.length} QC-approved orders ready)
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-4">Order Code</th>
                  <th className="py-3 px-4">Freelance Writer</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">QC Order Status</th>
                  <th className="py-3 px-4">Payout Status</th>
                  <th className="py-3 px-4">Payment Reference</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {payouts.map((p) => {
                  const isPaid = p.status === 'paid'

                  return (
                    <tr key={p.id} className="hover:bg-gray-50/80 transition-colors">
                      <td className="py-3 px-4 font-mono font-bold text-gray-900">
                        {p.order?.order_code || 'N/A'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-gray-900">{p.writer?.display_name}</div>
                        <div className="text-[11px] text-gray-400">{p.writer?.phone}</div>
                      </td>
                      <td className="py-3 px-4 font-bold text-gray-900 text-sm">
                        {formatPaise(p.amount)}
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-800 border border-blue-200 capitalize">
                          {p.order?.status.replace(/_/g, ' ') || 'Approved'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                            isPaid
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                              : 'bg-amber-100 text-amber-800 border-amber-200'
                          }`}
                        >
                          {isPaid ? '✓ Paid' : '⏳ Pending'}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-gray-600">
                        {p.payment_reference || <span className="text-gray-400 italic">Unpaid</span>}
                        {p.paid_at && (
                          <div className="text-[10px] text-gray-400 font-sans">
                            {new Date(p.paid_at).toLocaleDateString()}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {!isPaid ? (
                          <button
                            onClick={() => {
                              setPayingPayout(p)
                              setPayRef(`PAY-UPI-${Math.floor(1000 + Math.random() * 9000)}`)
                              setPayNotes('')
                            }}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[11px] font-bold shadow-sm"
                          >
                            Mark as Paid
                          </button>
                        ) : (
                          <span className="text-[11px] text-emerald-700 font-medium">Settled</span>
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
      {/* MODAL: Schedule Writer Payout (QC Approval Guard) */}
      {/* ========================================================================= */}
      {showScheduleModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-base font-bold text-gray-900">Schedule Writer Payout</h2>
                <p className="text-xs text-gray-500">
                  Restricted to orders that have passed Quality Check
                </p>
              </div>
              <button
                onClick={() => setShowScheduleModal(false)}
                className="text-gray-400 hover:text-gray-600 text-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSchedulePayout} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Select QC-Approved Order *
                </label>
                <select
                  value={selectedOrderId}
                  onChange={(e) => handleOrderChange(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs bg-white text-gray-900"
                  required
                >
                  <option value="">-- Choose Order with QC Approved --</option>
                  {eligibleOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.order_code} — {o.subject} ({o.status})
                    </option>
                  ))}
                </select>
                {eligibleOrders.length === 0 && (
                  <p className="text-[11px] text-amber-700 mt-1 bg-amber-50 p-2 rounded">
                    ⚠️ No orders currently in Quality Check or Completed status. Move an order to Quality Check or Delivered first before scheduling writer payouts.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Writer</label>
                <select
                  value={selectedWriterId}
                  onChange={(e) => setSelectedWriterId(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs bg-white text-gray-900"
                  required
                  disabled={!selectedOrderId}
                >
                  <option value="">-- Allocated Writer --</option>
                  {writers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.display_name} ({w.phone})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Payout Amount (₹) *
                </label>
                <input
                  type="number"
                  min="1"
                  value={payoutAmountRs}
                  onChange={(e) => setPayoutAmountRs(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Quality Check Approval Notes
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Verified handwriting, 24 pages complete, diagrams verified"
                  value={scheduleNotes}
                  onChange={(e) => setScheduleNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowScheduleModal(false)}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending || eligibleOrders.length === 0}
                  className="px-5 py-2 bg-gray-900 text-white rounded-lg text-xs font-bold hover:bg-gray-800 disabled:opacity-50"
                >
                  {isPending ? 'Scheduling...' : 'Confirm & Schedule Payout'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: Mark Payout Paid */}
      {/* ========================================================================= */}
      {payingPayout && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-base font-bold text-gray-900">Record Writer Disbursement</h2>
                <p className="text-xs text-gray-500 font-mono">
                  Order: {payingPayout.order?.order_code} • {payingPayout.writer?.display_name}
                </p>
              </div>
              <button
                onClick={() => setPayingPayout(null)}
                className="text-gray-400 hover:text-gray-600 text-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleMarkPaid} className="space-y-3">
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-900 flex justify-between items-center">
                <span>Disbursement Amount:</span>
                <span className="text-base font-bold">{formatPaise(payingPayout.amount)}</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs bg-white"
                  >
                    <option value="upi">UPI (GPay / PhonePe)</option>
                    <option value="cash">Cash In Hand</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Transaction / UTR # *
                  </label>
                  <input
                    type="text"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs font-mono"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  placeholder="e.g. Paid via PhonePe to writer UPI"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setPayingPayout(null)}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-5 py-2 bg-emerald-600 text-white rounded-lg text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
                >
                  {isPending ? 'Recording...' : 'Mark Disbursed'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
