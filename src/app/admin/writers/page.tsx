'use client'

import { useState } from 'react'
import { DEMO_WRITERS, DemoWriter, formatPaise } from '@/lib/demo-data'
import Link from 'next/link'

export default function WritersPage() {
  const [writers, setWriters] = useState<DemoWriter[]>(DEMO_WRITERS)
  const [filterSubject, setFilterSubject] = useState<string>('all')

  const toggleAvailability = (id: string) => {
    setWriters((prev) =>
      prev.map((w) => (w.id === id ? { ...w, isAvailable: !w.isAvailable } : w))
    )
  }

  const allSubjects = Array.from(
    new Set(DEMO_WRITERS.flatMap((w) => w.subjects))
  )

  const filteredWriters = writers.filter((w) => {
    if (filterSubject === 'all') return true
    return w.subjects.includes(filterSubject)
  })

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-gray-900">Writers Directory</h1>
            <span className="text-xs bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded border border-amber-300">
              6 SAMPLE WRITERS
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            Individual per-page rates, subject familiarity, and live workload capacity
          </p>
        </div>
        <Link
          href="/admin"
          className="text-xs text-gray-600 hover:text-gray-900 px-3 py-1.5 border border-gray-200 rounded-lg bg-white"
        >
          ← Back to Dashboard
        </Link>
      </div>

      {/* Filter by subject */}
      <div className="bg-white p-3.5 rounded-xl border border-gray-200 shadow-sm flex flex-wrap items-center gap-2 text-xs">
        <span className="text-gray-500 font-semibold mr-1">Filter by Expertise:</span>
        <button
          onClick={() => setFilterSubject('all')}
          className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
            filterSubject === 'all'
              ? 'bg-gray-900 text-white'
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          }`}
        >
          All Subjects
        </button>
        {allSubjects.slice(0, 6).map((sub) => (
          <button
            key={sub}
            onClick={() => setFilterSubject(sub)}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
              filterSubject === sub
                ? 'bg-gray-900 text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {sub}
          </button>
        ))}
      </div>

      {/* Writers Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredWriters.map((writer) => {
          const isAtCapacity = writer.activeOrdersCount >= writer.maxConcurrentOrders

          return (
            <div
              key={writer.id}
              className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm space-y-4 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-bold text-gray-900 text-sm">
                      {writer.displayName}
                    </h3>
                    <p className="text-xs text-gray-500 mt-0.5">{writer.phone}</p>
                  </div>
                  <button
                    onClick={() => toggleAvailability(writer.id)}
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border transition-colors ${
                      writer.isAvailable
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        : 'bg-gray-100 text-gray-600 border-gray-300'
                    }`}
                    title="Click to toggle availability"
                  >
                    {writer.isAvailable ? '● Available' : '○ Unavailable'}
                  </button>
                </div>

                {/* Per-Page Rate Highlight */}
                <div className="mt-4 p-3 bg-gray-50 rounded-lg flex items-center justify-between text-xs">
                  <span className="text-gray-600 font-medium">Default Page Rate:</span>
                  <span className="font-bold text-gray-900 text-sm">
                    {formatPaise(writer.defaultRatePerPage)} / page
                  </span>
                </div>

                {/* Workload Progress Bar */}
                <div className="mt-3 space-y-1.5">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-gray-500 font-medium">Active Workload:</span>
                    <span
                      className={`font-semibold ${
                        isAtCapacity ? 'text-red-600' : 'text-gray-800'
                      }`}
                    >
                      {writer.activeOrdersCount} / {writer.maxConcurrentOrders} orders
                    </span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-1.5 overflow-hidden">
                    <div
                      className={`h-1.5 rounded-full ${
                        isAtCapacity
                          ? 'bg-red-500'
                          : writer.activeOrdersCount > 0
                          ? 'bg-blue-600'
                          : 'bg-gray-300'
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          (writer.activeOrdersCount / writer.maxConcurrentOrders) * 100
                        )}%`,
                      }}
                    />
                  </div>
                </div>

                {/* Subjects */}
                <div className="mt-3.5 space-y-1.5">
                  <span className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider block">
                    Subject Familiarity
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {writer.subjects.map((sub) => (
                      <span
                        key={sub}
                        className="text-[10px] bg-blue-50 text-blue-700 px-2 py-0.5 rounded-md font-medium border border-blue-100"
                      >
                        {sub}
                      </span>
                    ))}
                  </div>
                </div>

                {writer.notes && (
                  <p className="mt-3 text-[11px] text-gray-500 italic bg-gray-50/70 p-2 rounded">
                    &quot;{writer.notes}&quot;
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-gray-100 flex items-center justify-between text-[11px]">
                <span className="text-gray-400">Privacy: Customer info hidden</span>
                <span className="text-emerald-700 font-semibold cursor-pointer hover:underline">
                  WhatsApp Direct →
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

