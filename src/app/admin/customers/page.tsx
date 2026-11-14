'use client'

import { useState, useEffect, useTransition } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  getCustomers,
  getCustomerById,
  createCustomer,
  updateCustomer,
  CustomerWithMetrics,
} from '@/app/actions/customers'
import { Customer, Order } from '@/lib/types'
import { formatPaise } from '@/lib/currency'

export default function CustomersPage() {
  const searchParams = useSearchParams()
  const [customers, setCustomers] = useState<CustomerWithMetrics[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  // Modals & Drawers
  const [showAddModal, setShowAddModal] = useState(false)
  const [editingCustomer, setEditingCustomer] = useState<CustomerWithMetrics | null>(null)
  const [selectedCustomerDetails, setSelectedCustomerDetails] = useState<{
    customer: Customer
    orders: Order[]
    totalSpent: number
  } | null>(null)

  const [isPending, startTransition] = useTransition()

  // Form states
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [college, setCollege] = useState('')
  const [notes, setNotes] = useState('')

  const loadData = async () => {
    setLoading(true)
    setError(null)
    const res = await getCustomers(search)
    if (res.success && res.data) {
      setCustomers(res.data)
    } else {
      setError(res.error || 'Failed to load customers')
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

  const handleAddCustomer = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !phone.trim()) {
      setError('Name and phone are required')
      return
    }

    startTransition(async () => {
      setError(null)
      const res = await createCustomer({
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        college: college.trim() || undefined,
        notes: notes.trim() || undefined,
      })

      if (res.success) {
        setShowAddModal(false)
        setName('')
        setPhone('')
        setEmail('')
        setCollege('')
        setNotes('')
        flashSuccess(`Customer ${res.data?.name} created successfully!`)
        loadData()
      } else {
        setError(res.error || 'Failed to create customer')
      }
    })
  }

  const handleEditCustomer = (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingCustomer) return

    startTransition(async () => {
      setError(null)
      const res = await updateCustomer(editingCustomer.id, {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        college: college.trim() || undefined,
        notes: notes.trim() || undefined,
      })

      if (res.success) {
        setEditingCustomer(null)
        flashSuccess(`Customer ${res.data?.name} updated!`)
        loadData()
        if (selectedCustomerDetails?.customer.id === editingCustomer.id) {
          viewCustomerDetails(editingCustomer.id)
        }
      } else {
        setError(res.error || 'Failed to update customer')
      }
    })
  }

  const openEditModal = (c: CustomerWithMetrics) => {
    setEditingCustomer(c)
    setName(c.name)
    setPhone(c.phone)
    setEmail(c.email || '')
    setCollege(c.college || '')
    setNotes(c.notes || '')
  }

  const viewCustomerDetails = async (customerId: string) => {
    const res = await getCustomerById(customerId)
    if (res.success && res.data) {
      setSelectedCustomerDetails(res.data)
    } else {
      setError(res.error || 'Could not load customer history')
    }
  }

  const filteredCustomers = customers.filter((c) => {
    if (!search.trim()) return true
    const q = search.toLowerCase().trim()
    return (
      c.name.toLowerCase().includes(q) ||
      c.phone.includes(q) ||
      (c.college && c.college.toLowerCase().includes(q)) ||
      (c.email && c.email.toLowerCase().includes(q))
    )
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
            <h1 className="text-xl font-bold text-gray-900">Customers Directory</h1>
            <span className="text-xs bg-gray-900 text-white font-medium px-2.5 py-0.5 rounded-full">
              {customers.length} Student Profiles
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Student contacts, institutional affiliations (COEP, MIT-WPU, PICT, etc.), spending history and WhatsApp shortcuts
          </p>
        </div>
        <button
          onClick={() => {
            setName('')
            setPhone('')
            setEmail('')
            setCollege('')
            setNotes('')
            setShowAddModal(true)
          }}
          className="text-xs font-semibold px-4 py-2 bg-gray-900 text-white rounded-lg hover:bg-gray-800 shadow-sm transition-colors flex items-center gap-1.5 self-start sm:self-auto"
        >
          <span>👤</span>
          <span>Add New Customer</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm flex flex-col sm:flex-row gap-3">
        <input
          type="text"
          placeholder="Search by student name, college, email, or phone number..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-xs"
        />
        <button
          onClick={loadData}
          className="px-3 py-2 border border-gray-200 rounded-lg text-xs text-gray-600 hover:bg-gray-50"
        >
          🔄 Refresh
        </button>
      </div>

      {/* Customers Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-xs text-gray-500">
            <div className="w-6 h-6 border-2 border-gray-900 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            Loading customer records from Supabase...
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="p-12 text-center">
            <span className="text-4xl">👥</span>
            <p className="text-sm font-semibold text-gray-700 mt-3">No customers found</p>
            <p className="text-xs text-gray-400 mt-1">Add student customer records to streamline order bookings.</p>
            <button
              onClick={() => setShowAddModal(true)}
              className="mt-4 px-4 py-2 bg-gray-900 text-white rounded-lg text-xs font-semibold hover:bg-gray-800"
            >
              + Add First Customer
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">College / University</th>
                  <th className="py-3 px-4">Phone Number</th>
                  <th className="py-3 px-4">Total Orders</th>
                  <th className="py-3 px-4">Total Spent</th>
                  <th className="py-3 px-4 text-right">Quick Contact & Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredCustomers.map((cust) => (
                  <tr key={cust.id} className="hover:bg-gray-50/80 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-bold text-gray-900">{cust.name}</div>
                      {cust.email && <div className="text-[11px] text-gray-400">{cust.email}</div>}
                    </td>
                    <td className="py-3 px-4 text-gray-700 font-medium">
                      {cust.college || <span className="text-gray-400 italic">Not specified</span>}
                    </td>
                    <td className="py-3 px-4 font-mono text-gray-600">{cust.phone}</td>
                    <td className="py-3 px-4">
                      <span className="inline-block px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-blue-800 border border-blue-200">
                        {cust.total_orders} orders
                      </span>
                    </td>
                    <td className="py-3 px-4 font-semibold text-gray-900">
                      {formatPaise(cust.total_spent)}
                    </td>
                    <td className="py-3 px-4 text-right space-x-1">
                      <a
                        href={`https://wa.me/${cust.phone.replace(/\D/g, '')}?text=${encodeURIComponent(
                          `Hello ${cust.name}, this is Assignment Helper Pune. How can we help you today?`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-block px-2.5 py-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100"
                        title="Chat on WhatsApp"
                      >
                        💬 WhatsApp
                      </a>
                      <button
                        onClick={() => viewCustomerDetails(cust.id)}
                        className="px-2.5 py-1 text-[11px] font-medium text-gray-700 bg-white border border-gray-200 hover:bg-gray-100 rounded"
                      >
                        History
                      </button>
                      <button
                        onClick={() => openEditModal(cust)}
                        className="px-2.5 py-1 text-[11px] font-medium text-gray-700 bg-white border border-gray-200 hover:bg-gray-100 rounded"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* MODAL: Add / Edit Customer */}
      {/* ========================================================================= */}
      {(showAddModal || editingCustomer) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-base font-bold text-gray-900">
                  {editingCustomer ? 'Edit Customer' : 'Add New Student Customer'}
                </h2>
                <p className="text-xs text-gray-500">Record student contact and Pune campus details</p>
              </div>
              <button
                onClick={() => {
                  setShowAddModal(false)
                  setEditingCustomer(null)
                }}
                className="text-gray-400 hover:text-gray-600 text-lg"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={editingCustomer ? handleEditCustomer : handleAddCustomer}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Rahul Shinde"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  WhatsApp / Phone Number *
                </label>
                <input
                  type="text"
                  placeholder="+91 98XXX XXXXX"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  placeholder="student@college.edu.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  College / Institution (Pune)
                </label>
                <input
                  type="text"
                  placeholder="e.g. COEP Tech, MIT-WPU, PICT, Sinhgad"
                  value={college}
                  onChange={(e) => setCollege(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Notes / Academic Background
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Mechanical final year; prefers spiral bound printed copies"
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
                    setEditingCustomer(null)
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
                  {isPending ? 'Saving...' : editingCustomer ? 'Update Profile' : 'Save Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* DRAWER: Customer Order History */}
      {/* ========================================================================= */}
      {selectedCustomerDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/40">
          <div className="bg-white w-full max-w-lg h-full shadow-2xl flex flex-col overflow-y-auto p-6 space-y-6">
            <div className="flex items-center justify-between border-b pb-4">
              <div>
                <h2 className="text-base font-bold text-gray-900">
                  {selectedCustomerDetails.customer.name}
                </h2>
                <p className="text-xs text-gray-500">
                  {selectedCustomerDetails.customer.college || 'Pune'} • {selectedCustomerDetails.customer.phone}
                </p>
              </div>
              <button
                onClick={() => setSelectedCustomerDetails(null)}
                className="text-gray-400 hover:text-gray-600 text-xl font-bold"
              >
                ✕
              </button>
            </div>

            {/* Spending Summary */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-blue-50 border border-blue-200 p-4 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-blue-700">Total Lifetime Spending</span>
                <p className="text-xl font-bold text-blue-900 mt-1">
                  {formatPaise(selectedCustomerDetails.totalSpent)}
                </p>
              </div>
              <div className="bg-gray-50 border border-gray-200 p-4 rounded-xl">
                <span className="text-[10px] uppercase font-bold text-gray-600">Total Orders Placed</span>
                <p className="text-xl font-bold text-gray-900 mt-1">
                  {selectedCustomerDetails.orders.length}
                </p>
              </div>
            </div>

            {/* WhatsApp Direct Action */}
            <a
              href={`https://wa.me/${selectedCustomerDetails.customer.phone.replace(/\D/g, '')}?text=${encodeURIComponent(
                `Hi ${selectedCustomerDetails.customer.name}, reaching out from Assignment Helper regarding your order history.`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 flex items-center justify-center gap-2 shadow-sm"
            >
              <span>💬</span>
              <span>Open WhatsApp Conversation</span>
            </a>

            {/* Orders History List */}
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-600 mb-3">
                Order History ({selectedCustomerDetails.orders.length})
              </h3>
              {selectedCustomerDetails.orders.length === 0 ? (
                <p className="text-xs text-gray-400 italic">No orders found for this customer.</p>
              ) : (
                <div className="space-y-3">
                  {selectedCustomerDetails.orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="p-3.5 bg-gray-50 border border-gray-200 rounded-xl space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-gray-900">
                          {ord.order_code}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white border text-gray-700 capitalize">
                          {ord.status.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-gray-800">{ord.subject}</p>
                      <div className="flex items-center justify-between text-[11px] text-gray-500 pt-1 border-t border-gray-200/60">
                        <span>{ord.page_count} pages</span>
                        <span className="font-bold text-gray-900">
                          {formatPaise(ord.customer_total)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
