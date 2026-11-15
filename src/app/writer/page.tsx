'use client'

import { useEffect, useState, useTransition, useCallback } from 'react'
import Link from 'next/link'
import {
  getWriterPortalData,
  markOrderInProgress,
  submitOrderDraft,
  toggleWriterAvailability,
  WriterPortalData,
} from '@/app/actions/writer-portal'
import { formatPaise } from '@/lib/currency'
import { OrderStatus } from '@/lib/types'

export default function WriterPortalPage() {
  const [data, setData] = useState<WriterPortalData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<'orders' | 'payouts'>('orders')

  // Submission modal state
  const [submittingOrderId, setSubmittingOrderId] = useState<string | null>(null)
  const [submissionNotes, setSubmissionNotes] = useState('')
  const [isPending, startTransition] = useTransition()
  const [now, setNow] = useState<number>(0)

  useEffect(() => {
    setNow(Date.now())
  }, [])

  const loadData = useCallback(async () => {
    try {
      const res = await getWriterPortalData()
      if (res.success && res.data) {
        setData(res.data)
      } else {
        setError(res.error || 'Failed to load writer portal')
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'An error occurred'
      setError(message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  function handleStartWriting(orderId: string) {
    startTransition(async () => {
      const res = await markOrderInProgress(orderId)
      if (res.success) {
        await loadData()
      } else {
        alert(res.error || 'Failed to start writing')
      }
    })
  }

  function handleConfirmSubmission(e: React.FormEvent) {
    e.preventDefault()
    if (!submittingOrderId) return

    startTransition(async () => {
      const res = await submitOrderDraft(submittingOrderId, submissionNotes)
      if (res.success) {
        setSubmittingOrderId(null)
        setSubmissionNotes('')
        await loadData()
      } else {
        alert(res.error || 'Failed to submit order draft')
      }
    })
  }

  function handleToggleAvailability() {
    if (!data) return
    const newStatus = !data.writer.isAvailable
    startTransition(async () => {
      const res = await toggleWriterAvailability(newStatus)
      if (res.success) {
        setData({
          ...data,
          writer: {
            ...data.writer,
            isAvailable: newStatus,
          },
        })
      }
    })
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="text-center">
          <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-600">Loading Writer Portal...</p>
        </div>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl border border-rose-200 max-w-md w-full text-center">
          <div className="text-3xl mb-3">⚠️</div>
          <h2 className="text-lg font-bold text-slate-900">Access Denied or Error</h2>
          <p className="text-sm text-slate-600 mt-2 mb-6">{error || 'Unable to access writer portal.'}</p>
          <Link
            href="/login"
            className="py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-semibold inline-block"
          >
            Go to Login
          </Link>
        </div>
      </div>
    )
  }

  const { writer, stats, assignedOrders, payouts } = data

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Header */}
      <header className="border-b border-slate-200 bg-white sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-600 flex items-center justify-center text-white font-black text-sm">
              WP
            </div>
            <div>
              <span className="font-bold text-slate-900 text-base leading-tight block">
                {writer.displayName}
              </span>
              <span className="text-xs text-slate-400">Writer Portal • Pune</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handleToggleAvailability}
              disabled={isPending}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                writer.isAvailable
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                  : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  writer.isAvailable ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                }`}
              />
              {writer.isAvailable ? 'Available for Orders' : 'Currently Busy'}
            </button>

            <Link
              href="/"
              className="text-xs font-medium text-slate-500 hover:text-slate-800 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8">
        {/* Metric Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Active Writing</div>
            <div className="text-2xl font-black text-indigo-600 mt-1">{stats.activeOrdersCount}</div>
            <div className="text-[11px] text-slate-500 mt-1">Orders in progress</div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">In Quality Check</div>
            <div className="text-2xl font-black text-amber-600 mt-1">{stats.submittedOrdersCount}</div>
            <div className="text-[11px] text-slate-500 mt-1">Submitted for verification</div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Completed Orders</div>
            <div className="text-2xl font-black text-emerald-600 mt-1">{stats.completedOrdersCount}</div>
            <div className="text-[11px] text-slate-500 mt-1">Approved & delivered</div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-400">Total Earned</div>
            <div className="text-2xl font-black text-slate-900 mt-1">{formatPaise(stats.totalEarnedPaise)}</div>
            <div className="text-[11px] text-emerald-600 font-medium mt-1">
              Pending: {formatPaise(stats.pendingPayoutPaise)}
            </div>
          </div>
        </div>

        {/* Tab Buttons */}
        <div className="flex border-b border-slate-200 mb-6 gap-6">
          <button
            onClick={() => setActiveTab('orders')}
            className={`pb-3 text-sm font-bold border-b-2 transition-colors ${
              activeTab === 'orders'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Assigned Assignments ({assignedOrders.length})
          </button>
          <button
            onClick={() => setActiveTab('payouts')}
            className={`pb-3 text-sm font-bold border-b-2 transition-colors ${
              activeTab === 'payouts'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Payout History ({payouts.length})
          </button>
        </div>

        {/* Orders Tab */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            {assignedOrders.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
                <div className="text-4xl mb-3">✍️</div>
                <h3 className="font-bold text-slate-800 text-base">No Assigned Orders</h3>
                <p className="text-xs text-slate-500 mt-1">
                  You currently have no assignments assigned. When manager allocates an order to you, it will appear here.
                </p>
              </div>
            ) : (
              assignedOrders.map((order) => {
                const isUrgent =
                  now > 0 &&
                  order.internal_deadline &&
                  new Date(order.internal_deadline).getTime() - now < 24 * 3600 * 1000

                return (
                  <div
                    key={order.id}
                    className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 hover:border-slate-300 transition-colors"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-2.5 mb-2">
                          <span className="font-mono font-bold text-indigo-600 text-base">
                            {order.order_code}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                              order.status === 'allocated'
                                ? 'bg-amber-100 text-amber-800'
                                : order.status === 'in_progress'
                                ? 'bg-indigo-100 text-indigo-800'
                                : order.status === 'submitted'
                                ? 'bg-purple-100 text-purple-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {order.status.replace(/_/g, ' ')}
                          </span>

                          {isUrgent && (
                            <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold uppercase">
                              Urgent Deadline
                            </span>
                          )}
                        </div>

                        <h3 className="text-lg font-bold text-slate-900 leading-snug">
                          {order.subject}
                        </h3>

                        <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                          <div>
                            <span className="text-slate-400 block">Total Pages:</span>
                            <span className="font-bold text-slate-700">{order.page_count} Pages</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Your Payout:</span>
                            <span className="font-bold text-emerald-600">
                              {formatPaise(order.writer_total || order.page_count * (order.writer_rate_per_page || 0))}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Writer Deadline:</span>
                            <span className="font-semibold text-rose-600">
                              {order.internal_deadline
                                ? new Date(order.internal_deadline).toLocaleDateString('en-IN', {
                                    month: 'short',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })
                                : 'Not specified'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Customer Delivery:</span>
                            <span className="font-medium text-slate-600">
                              {order.customer_deadline
                                ? new Date(order.customer_deadline).toLocaleDateString('en-IN', {
                                    month: 'short',
                                    day: 'numeric',
                                  })
                                : 'Flexible'}
                            </span>
                          </div>
                        </div>

                        {order.delivery_notes && (
                          <div className="mt-4 p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700">
                            <span className="font-bold text-slate-900 block mb-0.5">Instructions & Rules:</span>
                            {order.delivery_notes}
                          </div>
                        )}
                      </div>

                      {/* Action buttons */}
                      <div className="flex sm:flex-col gap-2 shrink-0 justify-end">
                        {order.status === 'allocated' && (
                          <button
                            onClick={() => handleStartWriting(order.id)}
                            disabled={isPending}
                            className="py-2 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm transition-colors"
                          >
                            Start Writing →
                          </button>
                        )}

                        {order.status === 'in_progress' && (
                          <button
                            onClick={() => setSubmittingOrderId(order.id)}
                            disabled={isPending}
                            className="py-2 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs shadow-sm transition-colors"
                          >
                            Submit Pages for QC ✓
                          </button>
                        )}

                        {['submitted', 'quality_check'].includes(order.status) && (
                          <span className="py-2 px-3 rounded-xl bg-purple-50 text-purple-700 border border-purple-200 font-medium text-xs text-center">
                            Under Manager QC
                          </span>
                        )}

                        {['ready_for_delivery', 'delivered', 'completed'].includes(order.status) && (
                          <span className="py-2 px-3 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium text-xs text-center">
                            QC Approved ✓
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        )}

        {/* Payouts Tab */}
        {activeTab === 'payouts' && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            {payouts.length === 0 ? (
              <div className="p-12 text-center text-xs text-slate-500">
                No payout transactions recorded yet.
              </div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Reference / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {payouts.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 px-4 font-mono">
                        {p.paid_at
                          ? new Date(p.paid_at).toLocaleDateString('en-IN')
                          : new Date(p.created_at).toLocaleDateString('en-IN')}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        {formatPaise(p.amount)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full font-bold uppercase text-[10px] ${
                            p.status === 'paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                        {p.payment_reference || p.notes || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </main>

      {/* Submit Draft Modal */}
      {submittingOrderId && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-6">
            <h3 className="text-lg font-bold text-slate-900 mb-1">Submit Assignment Pages</h3>
            <p className="text-xs text-slate-500 mb-4">
              Confirm that you have completed all pages according to the instructions. The operations manager will perform handwriting & page count verification.
            </p>

            <form onSubmit={handleConfirmSubmission} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1">
                  Submission Notes for Manager <span className="text-slate-400 font-normal">(Optional)</span>
                </label>
                <textarea
                  rows={3}
                  value={submissionNotes}
                  onChange={(e) => setSubmissionNotes(e.target.value)}
                  placeholder="e.g. All 28 pages completed with black/blue pens. Diagrams drawn on right-side pages as requested."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500 resize-none"
                />
              </div>

              <div className="flex gap-3 justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setSubmittingOrderId(null)}
                  disabled={isPending}
                  className="py-2.5 px-4 border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-semibold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-300 text-white rounded-xl text-xs font-bold shadow-sm transition-colors flex items-center gap-1.5"
                >
                  {isPending ? 'Submitting...' : 'Confirm Submission ✓'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
