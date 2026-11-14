'use client'

import { useState, useEffect, useTransition } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  getWriters,
  createWriter,
  updateWriter,
  toggleWriterAvailability,
  WriterWithMetrics,
} from '@/app/actions/writers'
import { formatPaise, rupeesToPaise, paiseToRupees } from '@/lib/currency'

export default function WritersPage() {
  const searchParams = useSearchParams()
  const [writers, setWriters] = useState<WriterWithMetrics[]>([])
  const [loading, setLoading] = useState(true)
  const [filterSubject, setFilterSubject] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  // Modals
  const [showAddModal, setShowAddModal] = useState(false)
  const [editingWriter, setEditingWriter] = useState<WriterWithMetrics | null>(null)

  const [isPending, startTransition] = useTransition()

  // Add form fields
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [rateRs, setRateRs] = useState<number>(35)
  const [maxOrders, setMaxOrders] = useState<number>(5)
  const [subjectsInput, setSubjectsInput] = useState('')
  const [notes, setNotes] = useState('')

  const loadData = async () => {
    setLoading(true)
    setError(null)
    const res = await getWriters()
    if (res.success && res.data) {
      setWriters(res.data)
    } else {
      setError(res.error || 'Failed to load writers')
    }
    setLoading(false)
  }

  useEffect(() => {
    loadData()
  }, [])

  useEffect(() => {
    if (searchParams?.get('new') === 'true') {
      setShowAddModal(true)
    }
  }, [searchParams])

  const flashSuccess = (msg: string) => {
    setSuccessMsg(msg)
    setTimeout(() => setSuccessMsg(null), 4000)
  }

  const handleAddWriter = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setError('Display name is required')
      return
    }

    startTransition(async () => {
      setError(null)
      const subjectsArray = subjectsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)

      const res = await createWriter({
        displayName: name.trim(),
        phone: phone.trim() || undefined,
        defaultRatePerPagePaise: rupeesToPaise(rateRs),
        maxConcurrentOrders: Number(maxOrders),
        subjects: subjectsArray,
        notes: notes.trim() || undefined,
      })

      if (res.success) {
        setShowAddModal(false)
        setName('')
        setPhone('')
        setSubjectsInput('')
        setNotes('')
        flashSuccess(`Writer ${res.data?.display_name} added to directory!`)
        loadData()
      } else {
        setError(res.error || 'Failed to create writer')
      }
    })
  }

  const handleEditWriter = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingWriter) return

    startTransition(async () => {
      setError(null)
      const subjectsArray = subjectsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)

      const res = await updateWriter(editingWriter.id, {
        displayName: name.trim(),
        phone: phone.trim() || undefined,
        defaultRatePerPagePaise: rupeesToPaise(rateRs),
        maxConcurrentOrders: Number(maxOrders),
        subjects: subjectsArray,
        notes: notes.trim() || undefined,
      })

      if (res.success) {
        setEditingWriter(null)
        flashSuccess(`Writer ${res.data?.display_name} updated successfully!`)
        loadData()
      } else {
        setError(res.error || 'Failed to update writer')
      }
    })
  }

  const handleToggleAvailability = (writer: WriterWithMetrics) => {
    startTransition(async () => {
      setError(null)
      const res = await toggleWriterAvailability(writer.id, !writer.is_available)
      if (res.success) {
        flashSuccess(
          `Writer ${writer.display_name} marked as ${!writer.is_available ? 'Available' : 'Unavailable'}`
        )
        loadData()
      } else {
        setError(res.error || 'Failed to update availability')
      }
    })
  }

  const openEditModal = (w: WriterWithMetrics) => {
    setEditingWriter(w)
    setName(w.display_name)
    setPhone(w.phone || '')
    setRateRs(paiseToRupees(w.default_rate_per_page))
    setMaxOrders(w.max_concurrent_orders)
    setSubjectsInput((w.subjects || []).join(', '))
    setNotes(w.notes || '')
  }

  const allSubjects = Array.from(new Set(writers.flatMap((w) => w.subjects || [])))

  const filteredWriters = writers.filter((w) => {
    const matchesSubject =
      filterSubject === 'all' || (w.subjects && w.subjects.includes(filterSubject))
    const matchesSearch =
      !search.trim() ||
      w.display_name.toLowerCase().includes(search.toLowerCase()) ||
      (w.phone && w.phone.includes(search))
    return matchesSubject && matchesSearch
  })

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
            <h1 className="text-xl font-bold text-gray-900">Writers Directory</h1>
            <span className="text-xs bg-gray-900 text-white font-medium px-2.5 py-0.5 rounded-full">
              {writers.length} Registered Writers
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Freelance writer profiles, verified subject competencies, per-page rates and active workload
          </p>
        </div>
        <button
          onClick={() => {
            setName('')
            setPhone('')
            setRateRs(35)
            setMaxOrders(5)
            setSubjectsInput('')
            setNotes('')
            setShowAddModal(true)
          }}
          className="text-xs font-semibold px-4 py-2 bg-gray-900 text-white rounded-lg hover:bg-gray-800 shadow-sm transition-colors flex items-center gap-1.5 self-start sm:self-auto"
        >
          <span>✍️</span>
          <span>Add New Writer</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            placeholder="Search writers by name or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-xs"
          />
          <button
            onClick={loadData}
            className="px-3 py-2 border border-gray-200 rounded-lg text-xs text-gray-600 hover:bg-gray-50 self-end sm:self-auto"
          >
            🔄 Refresh
          </button>
        </div>

        {allSubjects.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider mr-1">
              Filter:
            </span>
            <button
              onClick={() => setFilterSubject('all')}
              className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                filterSubject === 'all'
                  ? 'bg-gray-900 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              All Subjects
            </button>
            {allSubjects.map((sub) => (
              <button
                key={sub}
                onClick={() => setFilterSubject(sub)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${
                  filterSubject === sub
                    ? 'bg-gray-900 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {sub}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Writers Grid */}
      {loading ? (
        <div className="p-12 text-center text-xs text-gray-500">
          <div className="w-6 h-6 border-2 border-gray-900 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          Loading writers from Supabase...
        </div>
      ) : filteredWriters.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-12 text-center shadow-sm">
          <span className="text-4xl">✍️</span>
          <p className="text-sm font-semibold text-gray-700 mt-3">No writers found</p>
          <p className="text-xs text-gray-400 mt-1">Add your team of Pune assignment writers to begin allocation.</p>
          <button
            onClick={() => setShowAddModal(true)}
            className="mt-4 px-4 py-2 bg-gray-900 text-white rounded-lg text-xs font-semibold hover:bg-gray-800"
          >
            + Add First Writer
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredWriters.map((writer) => {
            const isFull = writer.active_orders_count >= writer.max_concurrent_orders
            const capacityPercent = Math.min(
              100,
              Math.round((writer.active_orders_count / writer.max_concurrent_orders) * 100)
            )

            return (
              <div
                key={writer.id}
                className={`bg-white rounded-xl border p-5 shadow-sm space-y-4 flex flex-col justify-between transition-all ${
                  !writer.is_available
                    ? 'border-gray-200 opacity-60 bg-gray-50/50'
                    : isFull
                    ? 'border-amber-300 ring-1 ring-amber-200'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <div className="space-y-3">
                  {/* Top Bar */}
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-bold text-gray-900 text-sm">{writer.display_name}</h3>
                        {!writer.is_available && (
                          <span className="text-[10px] bg-gray-200 text-gray-600 px-1.5 py-0.5 rounded font-semibold">
                            Inactive
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500 mt-0.5">{writer.phone || 'No phone recorded'}</p>
                    </div>
                    <div className="text-right">
                      <span className="text-base font-bold text-gray-900">
                        ₹{writer.default_rate_per_page / 100}
                      </span>
                      <span className="text-[10px] text-gray-400 block">/ page</span>
                    </div>
                  </div>

                  {/* Workload Progress */}
                  <div>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="text-gray-500 font-medium">Workload Capacity:</span>
                      <span
                        className={`font-bold ${
                          isFull
                            ? 'text-red-600'
                            : writer.active_orders_count > 0
                            ? 'text-amber-600'
                            : 'text-emerald-600'
                        }`}
                      >
                        {writer.active_orders_count} / {writer.max_concurrent_orders} Orders
                      </span>
                    </div>
                    <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isFull
                            ? 'bg-red-500'
                            : capacityPercent > 60
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                        }`}
                        style={{ width: `${capacityPercent}%` }}
                      />
                    </div>
                  </div>

                  {/* Subjects / Competencies */}
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-1">
                      Subject Expertise
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {(writer.subjects || []).length > 0 ? (
                        writer.subjects.map((sub) => (
                          <span
                            key={sub}
                            className="text-[10px] bg-gray-100 text-gray-700 px-2 py-0.5 rounded font-medium"
                          >
                            {sub}
                          </span>
                        ))
                      ) : (
                        <span className="text-[11px] text-gray-400 italic">No subjects specified</span>
                      )}
                    </div>
                  </div>

                  {/* Financials & Payout details */}
                  <div className="bg-gray-50 p-2.5 rounded-lg border border-gray-100 text-[11px] grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-gray-500 block">Payouts Paid:</span>
                      <span className="font-bold text-emerald-800">
                        {formatPaise(writer.total_paid_payouts)}
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-500 block">Pending Payouts:</span>
                      <span className="font-bold text-amber-800">
                        {formatPaise(writer.total_pending_payouts)}
                      </span>
                    </div>
                  </div>

                  {writer.notes && (
                    <p className="text-xs text-gray-500 italic bg-white p-2 rounded border border-gray-100">
                      &ldquo;{writer.notes}&rdquo;
                    </p>
                  )}
                </div>

                {/* Card Actions */}
                <div className="flex items-center justify-between pt-3 border-t border-gray-100 gap-2">
                  <button
                    onClick={() => handleToggleAvailability(writer)}
                    disabled={isPending}
                    className={`text-[11px] font-medium px-2.5 py-1 rounded border transition-colors ${
                      writer.is_available
                        ? 'border-gray-200 text-gray-600 hover:bg-gray-100'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    }`}
                  >
                    {writer.is_available ? 'Deactivate' : 'Activate'}
                  </button>

                  <div className="flex items-center gap-1.5">
                    {writer.phone && (
                      <a
                        href={`https://wa.me/${writer.phone.replace(/\D/g, '')}?text=${encodeURIComponent(
                          `Hi ${writer.display_name}, connecting from Assignment Helper Pune regarding pending order allocations.`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded hover:bg-emerald-100"
                      >
                        💬 WhatsApp
                      </a>
                    )}
                    <button
                      onClick={() => openEditModal(writer)}
                      className="text-[11px] font-medium text-gray-700 bg-white border border-gray-200 px-2.5 py-1 rounded hover:bg-gray-50"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: Add / Edit Writer */}
      {/* ========================================================================= */}
      {(showAddModal || editingWriter) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-base font-bold text-gray-900">
                  {editingWriter ? 'Edit Writer Profile' : 'Add New Freelance Writer'}
                </h2>
                <p className="text-xs text-gray-500">Record agreed per-page writing rates and subject skills</p>
              </div>
              <button
                onClick={() => {
                  setShowAddModal(false)
                  setEditingWriter(null)
                }}
                className="text-gray-400 hover:text-gray-600 text-lg"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={editingWriter ? handleEditWriter : handleAddWriter}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Writer Full Name *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Priyanka Sharma"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  WhatsApp / Phone Number
                </label>
                <input
                  type="text"
                  placeholder="+91 98XXX XXXXX"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Rate / Page (₹) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={rateRs}
                    onChange={(e) => setRateRs(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                    required
                  />
                  <span className="text-[10px] text-gray-400">Stored in paise ({rupeesToPaise(rateRs)}p)</span>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Max Concurrent Orders
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={maxOrders}
                    onChange={(e) => setMaxOrders(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Subject Expertise (comma-separated)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Mechanical Engg, Python, MBA Finance"
                  value={subjectsInput}
                  onChange={(e) => setSubjectsInput(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Operational Notes (Handwriting, Speed, Availability)
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Excellent cursive handwriting, available for 24hr rush orders"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false)
                    setEditingWriter(null)
                  }}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-5 py-2 bg-gray-900 text-white rounded-lg text-xs font-bold hover:bg-gray-800 disabled:opacity-50"
                >
                  {isPending ? 'Saving...' : editingWriter ? 'Update Writer' : 'Add Writer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
