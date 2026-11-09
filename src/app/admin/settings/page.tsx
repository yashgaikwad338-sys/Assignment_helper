'use client'

import { useState } from 'react'
import Link from 'next/link'

export default function SettingsPage() {
  const [upiId, setUpiId] = useState('manager.assignments@upi')
  const [payeeName, setPayeeName] = useState('Operations Manager (Pune)')
  const [advancePercent, setAdvancePercent] = useState(50)
  const [orderPrefix, setOrderPrefix] = useState('AH')
  const [saved, setSaved] = useState(false)

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    setSaved(true)
    setTimeout(() => setSaved(false), 3000)
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-gray-900">Operations Settings</h1>
            <span className="text-xs bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded border border-amber-300">
              SAMPLE CONFIG
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            Business UPI payee identity, financial defaults, and Pune operational areas
          </p>
        </div>
        <Link
          href="/admin"
          className="text-xs text-gray-600 hover:text-gray-900 px-3 py-1.5 border border-gray-200 rounded-lg bg-white"
        >
          ← Back to Dashboard
        </Link>
      </div>

      <form onSubmit={handleSave} className="space-y-5">
        {/* UPI & Payment Settings */}
        <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-gray-900 border-b pb-2">
            1. Manager UPI & Payment Collection
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                UPI ID (Virtual Payment Address)
              </label>
              <input
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs font-mono"
              />
              <p className="text-[11px] text-gray-400 mt-1">
                Shared with customers in quote & payment WhatsApp shortcuts
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Payee Account Name
              </label>
              <input
                type="text"
                value={payeeName}
                onChange={(e) => setPayeeName(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
              />
              <p className="text-[11px] text-gray-400 mt-1">
                Must match the name shown on your PhonePe/GPay QR code
              </p>
            </div>
          </div>
        </div>

        {/* Business Policy Defaults */}
        <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-gray-900 border-b pb-2">
            2. Financial Defaults & Order Codes
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Default Advance Percentage
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={advancePercent}
                  onChange={(e) => setAdvancePercent(Number(e.target.value))}
                  className="w-24 px-3 py-2 border border-gray-300 rounded-lg text-xs font-bold"
                />
                <span className="text-xs text-gray-600">% required before allocation</span>
              </div>
              <p className="text-[11px] text-gray-400 mt-1">
                Default 50% as specified in Section 3 & 9
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Order Code Prefix
              </label>
              <input
                type="text"
                value={orderPrefix}
                onChange={(e) => setOrderPrefix(e.target.value)}
                className="w-24 px-3 py-2 border border-gray-300 rounded-lg text-xs font-mono font-bold uppercase"
              />
              <p className="text-[11px] text-gray-400 mt-1">
                Generates codes like {orderPrefix}-1001, {orderPrefix}-1002
              </p>
            </div>
          </div>
        </div>

        {/* Pune Service Hubs */}
        <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-bold text-gray-900 border-b pb-2">
            3. Pune Delivery & Pickup Zones
          </h2>
          <p className="text-xs text-gray-600">
            Current student clusters served by local pickup and Dunzo delivery:
          </p>
          <div className="flex flex-wrap gap-2 text-xs">
            {[
              'COEP / Shivajinagar',
              'FC Road / Deccan',
              'Kothrud / MIT WPU',
              'Viman Nagar / Symbiosis',
              'SPPU University Campus',
              'BMCC / Law College Rd',
              'Katraj / Bharati Vidyapeeth',
              'Kondhwa / VIIT',
              'Hinjawadi Phase 1 & 2',
            ].map((zone) => (
              <span
                key={zone}
                className="bg-gray-100 text-gray-800 px-2.5 py-1 rounded-md font-medium border border-gray-200"
              >
                📍 {zone}
              </span>
            ))}
          </div>
        </div>

        {/* WhatsApp Message Templates Preview */}
        <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm space-y-3">
          <h2 className="text-sm font-bold text-gray-900 border-b pb-2">
            4. WhatsApp Shortcut Templates (Preview)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
              <span className="font-semibold text-gray-800 block mb-1">
                💬 1. Quote Confirmation
              </span>
              <p className="text-gray-600 text-[11px] font-mono leading-relaxed">
                &quot;Hi [Name]! Here is your quote for [Subject] ([Pages] pages). Total: ₹[Total]. To confirm and book your writer, please transfer 50% advance (₹[Advance]) to UPI: [UPI_ID]. Thank you!&quot;
              </p>
            </div>

            <div className="bg-gray-50 p-3 rounded-lg border border-gray-200">
              <span className="font-semibold text-gray-800 block mb-1">
                📦 2. Ready for Pickup
              </span>
              <p className="text-gray-600 text-[11px] font-mono leading-relaxed">
                &quot;Hi [Name]! Your assignment [Code] is handwritten and verified. Pickup ready at [Location]. Remaining balance: ₹[Balance]. Please clear before handover!&quot;
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          {saved && (
            <span className="text-xs text-emerald-700 font-semibold bg-emerald-50 border border-emerald-200 px-3 py-1 rounded">
              ✓ Settings saved in local preview memory
            </span>
          )}
          <button
            type="submit"
            className="ml-auto px-5 py-2.5 bg-gray-900 hover:bg-gray-800 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors"
          >
            Save Operations Settings
          </button>
        </div>
      </form>
    </div>
  )
}

