'use client'

import { useState, useEffect, useTransition } from 'react'
import {
  getSettings,
  updateSettings,
  seedInitialData,
} from '@/app/actions/settings'
import { DeliveryZone } from '@/lib/types'
import { formatPaise, rupeesToPaise } from '@/lib/currency'

export default function SettingsPage() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  // Local form inputs
  const [upiId, setUpiId] = useState('')
  const [payeeName, setPayeeName] = useState('')
  const [advancePercent, setAdvancePercent] = useState(50)
  const [prefix, setPrefix] = useState('AH')
  const [zones, setZones] = useState<DeliveryZone[]>([])
  const [newZoneName, setNewZoneName] = useState('')
  const [newZoneChargeRs, setNewZoneChargeRs] = useState(50)

  const [isPending, startTransition] = useTransition()
  const [isSeeding, startSeedingTransition] = useTransition()

  const loadData = async () => {
    setLoading(true)
    setError(null)
    const res = await getSettings()
    if (res.success && res.data) {
      setUpiId(res.data.managerUpi.upi_id)
      setPayeeName(res.data.managerUpi.payee_name)
      setAdvancePercent(res.data.advancePercentage)
      setPrefix(res.data.orderCodePrefix)
      setZones(res.data.deliveryZones || [])
    } else {
      setError(res.error || 'Failed to load settings')
    }
    setLoading(false)
  }

  useEffect(() => {
    loadData()
  }, [])

  const flashSuccess = (msg: string) => {
    setSuccessMsg(msg)
    setTimeout(() => setSuccessMsg(null), 4000)
  }

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      setError(null)
      const res = await updateSettings({
        managerUpi: {
          upi_id: upiId.trim(),
          payee_name: payeeName.trim(),
        },
        advancePercentage: Number(advancePercent),
        orderCodePrefix: prefix.trim().toUpperCase(),
        deliveryZones: zones,
      })

      if (res.success) {
        flashSuccess('Operations settings saved successfully in Supabase database!')
        loadData()
      } else {
        setError(res.error || 'Failed to update settings')
      }
    })
  }

  const handleAddZone = (e: React.FormEvent) => {
    e.preventDefault()
    if (!newZoneName.trim()) return

    const updated = [
      ...zones,
      {
        name: newZoneName.trim(),
        charge: rupeesToPaise(newZoneChargeRs),
        is_active: true,
      },
    ]
    setZones(updated)
    setNewZoneName('')
    setNewZoneChargeRs(50)
  }

  const handleToggleZone = (index: number) => {
    const updated = [...zones]
    updated[index].is_active = !updated[index].is_active
    setZones(updated)
  }

  const handleRemoveZone = (index: number) => {
    const updated = zones.filter((_, i) => i !== index)
    setZones(updated)
  }

  const handleSeedData = () => {
    if (!confirm('Seed sample Pune business records (orders, writers, customers, payments) into Supabase?')) {
      return
    }

    startSeedingTransition(async () => {
      setError(null)
      const res = await seedInitialData()
      if (res.success && res.data) {
        flashSuccess(
          `Seeded ${res.data.ordersCount} orders, ${res.data.writersCount} writers, ${res.data.customersCount} customers, and payments successfully!`
        )
      } else {
        setError(res.error || 'Failed to seed sample data')
      }
    })
  }

  return (
    <div className="space-y-6 max-w-4xl">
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
            <h1 className="text-xl font-bold text-gray-900">Operations Settings</h1>
            <span className="text-xs bg-gray-900 text-white font-medium px-2.5 py-0.5 rounded-full">
              Configuration
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Manager UPI payee credentials, payment policies, order prefixing and Pune delivery zones
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleSeedData}
            disabled={isSeeding}
            className="text-xs font-semibold px-3 py-2 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-lg shadow-sm transition-colors flex items-center gap-1.5"
            title="Populate initial sample Pune orders, writers & customers into Supabase"
          >
            <span>🌱</span>
            <span>{isSeeding ? 'Seeding Data...' : 'Seed Sample Records'}</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="p-12 text-center text-xs text-gray-500">
          <div className="w-6 h-6 border-2 border-gray-900 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
          Loading settings from Supabase...
        </div>
      ) : (
        <form onSubmit={handleSaveSettings} className="space-y-6">
          {/* 1. UPI & Payment Settings */}
          <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm space-y-4">
            <div className="border-b pb-2 flex items-center justify-between">
              <h2 className="text-sm font-bold text-gray-900">
                1. Manager UPI & Payment Collection
              </h2>
              <span className="text-[10px] text-gray-400">Used in WhatsApp templates</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  UPI ID (Virtual Payment Address) *
                </label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs font-mono"
                  required
                />
                <p className="text-[11px] text-gray-400 mt-1">
                  Shared with students for GPay, PhonePe, Paytm transfers
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Payee Full Name *
                </label>
                <input
                  type="text"
                  value={payeeName}
                  onChange={(e) => setPayeeName(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  required
                />
                <p className="text-[11px] text-gray-400 mt-1">
                  Name as displayed on bank account statement
                </p>
              </div>
            </div>
          </div>

          {/* 2. Business Defaults & Policies */}
          <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-gray-900 border-b pb-2">
              2. Financial Defaults & Order Codes
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Order Code Prefix *
                </label>
                <input
                  type="text"
                  value={prefix}
                  onChange={(e) => setPrefix(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs font-mono font-bold"
                  maxLength={5}
                  required
                />
                <p className="text-[11px] text-gray-400 mt-1">
                  Prefix for generated codes (e.g. {prefix}-1001, {prefix}-1002)
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Default Advance Percentage (%) *
                </label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={advancePercent}
                  onChange={(e) => setAdvancePercent(parseInt(e.target.value) || 0)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  required
                />
                <p className="text-[11px] text-gray-400 mt-1">
                  Required advance before an order moves to &ldquo;Ready to Allocate&rdquo; (default 50%)
                </p>
              </div>
            </div>
          </div>

          {/* 3. Operational Delivery Zones (Pune) */}
          <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm space-y-4">
            <div className="border-b pb-2 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-gray-900">
                  3. Operational Delivery & Pickup Zones (Pune)
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  Local campus zones for physical handwritten assignment delivery
                </p>
              </div>
            </div>

            <div className="space-y-2">
              {zones.map((zone, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-2.5 bg-gray-50 rounded-lg border border-gray-200 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={zone.is_active}
                      onChange={() => handleToggleZone(idx)}
                      className="rounded text-gray-900 focus:ring-gray-900"
                    />
                    <span className={`font-semibold ${zone.is_active ? 'text-gray-900' : 'text-gray-400 line-through'}`}>
                      {zone.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-gray-600">
                      {zone.charge === 0 ? 'Free Delivery' : formatPaise(zone.charge)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveZone(idx)}
                      className="text-gray-400 hover:text-red-600 text-xs"
                      title="Remove zone"
                    >
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Add Zone mini-form */}
            <div className="pt-2 border-t border-gray-100 flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                placeholder="New Pune Zone Name (e.g. Aundh / Baner)"
                value={newZoneName}
                onChange={(e) => setNewZoneName(e.target.value)}
                className="flex-1 px-3 py-1.5 border border-gray-300 rounded text-xs"
              />
              <input
                type="number"
                min="0"
                placeholder="Charge (₹)"
                value={newZoneChargeRs}
                onChange={(e) => setNewZoneChargeRs(parseInt(e.target.value) || 0)}
                className="w-28 px-3 py-1.5 border border-gray-300 rounded text-xs"
              />
              <button
                type="button"
                onClick={handleAddZone}
                className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded text-xs font-semibold"
              >
                + Add Zone
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="submit"
              disabled={isPending}
              className="px-6 py-2.5 bg-gray-900 text-white rounded-xl text-xs font-bold hover:bg-gray-800 shadow transition-colors disabled:opacity-50"
            >
              {isPending ? 'Saving to Database...' : 'Save Settings'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
