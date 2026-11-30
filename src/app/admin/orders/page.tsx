'use client'

import { useState, useEffect, useTransition } from 'react'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import {
  getOrders,
  createOrder,
  updateOrderStatus,
  allocateOrder,
  getEnquiries,
  createEnquiry,
  getOrderById,
  regenerateOrderTrackingToken,
  getEnquiryFileSignedUrl,
  updateOrderDeliveryDetails,
} from '@/app/actions/orders'
import { getCustomers } from '@/app/actions/customers'
import { getWriters, WriterWithMetrics } from '@/app/actions/writers'
import {
  recordPaymentClaim,
  verifyPayment,
  rejectPayment,
} from '@/app/actions/payments'
import { getSettings, AppSettings } from '@/app/actions/settings'
import {
  Order,
  OrderStatus,
  Enquiry,
  Customer,
  OrderStatusHistory,
  PaymentMethod,
  OrderFile,
  OrderFileType,
  DeliveryMethod,
} from '@/lib/types'
import { attachOrderFile, deleteOrderFile } from '@/app/actions/order-files'
import { formatPaise, rupeesToPaise, paiseToRupees } from '@/lib/currency'
import { validateOrderDeadlines, computeOrderPaymentBreakdown } from '@/lib/order-validation'

const STATUS_CONFIG: Record<
  OrderStatus,
  { label: string; badge: string; next?: OrderStatus[]; actionLabel?: string }
> = {
  new_enquiry: {
    label: 'New Enquiry',
    badge: 'bg-amber-100 text-amber-900 border-amber-300 font-medium',
    next: ['quoted', 'cancelled'],
    actionLabel: 'Send Quote',
  },
  quoted: {
    label: 'Quoted',
    badge: 'bg-sky-100 text-sky-900 border-sky-300 font-medium',
    next: ['awaiting_advance', 'cancelled'],
    actionLabel: 'Mark Awaiting Advance',
  },
  awaiting_advance: {
    label: 'Awaiting Advance',
    badge: 'bg-amber-100 text-amber-900 border-amber-300 font-semibold',
    next: ['ready_to_allocate', 'cancelled'],
    actionLabel: 'Advance Received',
  },
  ready_to_allocate: {
    label: 'Ready to Allocate',
    badge: 'bg-purple-100 text-purple-950 border-purple-400 font-bold',
    next: ['allocated', 'cancelled'],
    actionLabel: 'Assign Writer',
  },
  allocated: {
    label: 'Allocated',
    badge: 'bg-emerald-100 text-emerald-950 border-emerald-400 font-semibold',
    next: ['in_progress', 'cancelled'],
    actionLabel: 'Start Writing',
  },
  in_progress: {
    label: 'In Progress',
    badge: 'bg-blue-100 text-blue-900 border-blue-300 font-medium',
    next: ['submitted', 'cancelled'],
    actionLabel: 'Mark Submitted',
  },
  submitted: {
    label: 'Submitted (QC)',
    badge: 'bg-teal-100 text-teal-900 border-teal-300 font-medium',
    next: ['quality_check', 'in_progress', 'cancelled'],
    actionLabel: 'Send to QC',
  },
  quality_check: {
    label: 'Quality Check',
    badge: 'bg-orange-100 text-orange-900 border-orange-300 font-semibold',
    next: ['ready_for_delivery', 'in_progress', 'cancelled'],
    actionLabel: 'QC Passed',
  },
  ready_for_delivery: {
    label: 'Ready for Delivery',
    badge: 'bg-cyan-100 text-cyan-900 border-cyan-300 font-semibold',
    next: ['delivered', 'cancelled'],
    actionLabel: 'Mark Delivered',
  },
  delivered: {
    label: 'Delivered',
    badge: 'bg-green-100 text-green-900 border-green-300 font-medium',
    next: ['completed'],
    actionLabel: 'Complete Order',
  },
  completed: {
    label: 'Completed',
    badge: 'bg-gray-100 text-gray-700 border-gray-300 font-medium',
  },
  cancelled: {
    label: 'Cancelled',
    badge: 'bg-red-100 text-red-800 border-red-300 font-medium',
  },
}

export default function OrdersPage() {
  const searchParams = useSearchParams()
  const [activeTab, setActiveTab] = useState<'orders' | 'enquiries'>('orders')
  const [orders, setOrders] = useState<Order[]>([])
  const [enquiries, setEnquiries] = useState<Enquiry[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [writers, setWriters] = useState<WriterWithMetrics[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [error, setError] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  // Modals state
  const [showNewOrderModal, setShowNewOrderModal] = useState(false)
  const [showNewEnquiryModal, setShowNewEnquiryModal] = useState(false)
  const [allocateModalOrder, setAllocateModalOrder] = useState<Order | null>(null)
  const [selectedOrderDetails, setSelectedOrderDetails] = useState<{
    order: Order
    history: OrderStatusHistory[]
    payments: any[]
    files?: OrderFile[]
  } | null>(null)
  const [loadingDetails, setLoadingDetails] = useState(false)
  const [settings, setSettings] = useState<AppSettings | null>(null)
  const [copiedOrderId, setCopiedOrderId] = useState<string | null>(null)
  const [isRegeneratingToken, setIsRegeneratingToken] = useState(false)

  // Attach File Modal state
  const [showAttachFileModal, setShowAttachFileModal] = useState(false)
  const [newFileType, setNewFileType] = useState<OrderFileType>('instruction')
  const [newFileName, setNewFileName] = useState('')
  const [newStoragePath, setNewStoragePath] = useState('')

  // Order Creation Confirmation & Payment Step Modal state
  const [createdOrderSummary, setCreatedOrderSummary] = useState<Order | null>(null)
  const [createdOrderStep, setCreatedOrderStep] = useState<'confirm' | 'payment'>('confirm')
  const [copiedUpi, setCopiedUpi] = useState(false)

  // Direct Payment Claim Modal state
  const [recordPaymentOrder, setRecordPaymentOrder] = useState<Order | null>(null)
  const [payAmountRs, setPayAmountRs] = useState<number>(500)
  const [payMethod, setPayMethod] = useState<PaymentMethod>('upi')
  const [payUtr, setPayUtr] = useState('')
  const [payNotes, setPayNotes] = useState('')

  const [isPending, startTransition] = useTransition()

  // Form states for New Order
  const [orderEnquiryId, setOrderEnquiryId] = useState<string | null>(null)
  const [orderCustomerType, setOrderCustomerType] = useState<'existing' | 'new'>('existing')
  const [selectedCustomerId, setSelectedCustomerId] = useState('')
  const [newCustName, setNewCustName] = useState('')
  const [newCustPhone, setNewCustPhone] = useState('')
  const [newCustCollege, setNewCustCollege] = useState('')
  const [newCustEmail, setNewCustEmail] = useState('')
  const [orderSubject, setOrderSubject] = useState('')
  const [orderPageCount, setOrderPageCount] = useState<number>(20)
  const [orderCustomerRate, setOrderCustomerRate] = useState<number>(60) // in Rs
  const [orderCustomerDeadline, setOrderCustomerDeadline] = useState('')
  const [orderInternalDeadline, setOrderInternalDeadline] = useState('')
  const [orderDeliveryMethod, setOrderDeliveryMethod] = useState('digital_only')
  const [orderDeliveryAddress, setOrderDeliveryAddress] = useState('')
  const [orderDeliveryNotes, setOrderDeliveryNotes] = useState('')
  const [dateErrors, setDateErrors] = useState<{
    customerDeadline?: string
    internalDeadline?: string
    general?: string
  }>({})

  // Delivery Management States
  const [isEditingDelivery, setIsEditingDelivery] = useState(false)
  const [deliveryMethodInput, setDeliveryMethodInput] = useState<DeliveryMethod>('digital_only')
  const [deliveryAddressInput, setDeliveryAddressInput] = useState('')
  const [deliveryNotesInput, setDeliveryNotesInput] = useState('')
  const [deliveryActionNote, setDeliveryActionNote] = useState('')
  const [showDeliveryActionModal, setShowDeliveryActionModal] = useState<'deliver' | 'reschedule' | null>(null)

  const getOrderAdvanceInfo = (order: Order) => {
    const confirmed = (order.customer_payments || [])
      .filter((p: any) => p.status === 'confirmed')
      .reduce((sum: number, p: any) => sum + (p.amount || 0), 0)
    const advanceRequired = Math.round((order.customer_total * (settings?.advancePercentage || 50)) / 100)
    return {
      confirmed,
      advanceRequired,
      isConfirmed: confirmed >= advanceRequired,
    }
  }

  // Open the record payment claim modal with prefilled outstanding amount
  const openRecordPaymentModal = (order: Order) => {
    const breakdown = computeOrderPaymentBreakdown(
      order.customer_total,
      order.customer_payments,
      settings?.advancePercentage || 50,
      order.status
    )
    setRecordPaymentOrder(order)
    setPayAmountRs(
      breakdown.suggestedPaymentPaise > 0
        ? Math.round(breakdown.suggestedPaymentPaise / 100)
        : Math.round(order.customer_total / 200)
    )
    setPayMethod('upi')
    setPayUtr('')
    setPayNotes('')
  }

  // Copy UPI ID helper with temporary feedback
  const handleCopyUpiId = (upiId: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(upiId)
      setCopiedUpi(true)
      setTimeout(() => setCopiedUpi(false), 2500)
    }
  }

  // Handle direct payment claim submission
  const handleRecordPaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!recordPaymentOrder) return
    if (payAmountRs <= 0) {
      setError('Payment amount must be greater than zero')
      return
    }

    startTransition(async () => {
      setError(null)
      const res = await recordPaymentClaim({
        orderId: recordPaymentOrder.id,
        amountPaise: rupeesToPaise(payAmountRs),
        method: payMethod,
        transactionReference: payUtr.trim() || undefined,
        notes: payNotes.trim() || undefined,
      })

      if (res.success) {
        const ordCode = recordPaymentOrder.order_code
        setRecordPaymentOrder(null)
        if (createdOrderSummary?.id === recordPaymentOrder.id) {
          setCreatedOrderSummary(null)
        }
        flashSuccess(
          `Payment claim of ₹${payAmountRs.toLocaleString('en-IN')} recorded for ${ordCode}. ⚠️ Unverified: Requires manager verification in Payments Ledger before counting as received cash.`
        )
        loadData()
        if (selectedOrderDetails?.order.id === recordPaymentOrder.id) {
          viewOrderDetails(recordPaymentOrder.id)
        }
      } else {
        setError(res.error || 'Failed to record payment claim')
      }
    })
  }

  // Inline verify payment from Order Details Drawer
  const handleVerifyDrawerPayment = (paymentId: string) => {
    startTransition(async () => {
      setError(null)
      const res = await verifyPayment(paymentId)
      if (res.success) {
        flashSuccess('Payment verified and confirmed! Allocation unlocked if advance requirement met.')
        loadData()
        if (selectedOrderDetails) {
          viewOrderDetails(selectedOrderDetails.order.id)
        }
      } else {
        setError(res.error || 'Failed to verify payment')
      }
    })
  }

  // Inline reject payment from Order Details Drawer
  const handleRejectDrawerPayment = (paymentId: string) => {
    const reason =
      (typeof window !== 'undefined' && window.prompt('Enter rejection reason (optional):')) ||
      'Rejected by manager'
    startTransition(async () => {
      setError(null)
      const res = await rejectPayment(paymentId, reason)
      if (res.success) {
        flashSuccess('Payment claim rejected.')
        loadData()
        if (selectedOrderDetails) {
          viewOrderDetails(selectedOrderDetails.order.id)
        }
      } else {
        setError(res.error || 'Failed to reject payment')
      }
    })
  }

  // Allocation form state
  const [selectedWriterId, setSelectedWriterId] = useState('')
  const [writerRatePerPageRs, setWriterRatePerPageRs] = useState<number>(35)
  const [allocationNote, setAllocationNote] = useState('')

  // Form states for New Enquiry
  const [enqName, setEnqName] = useState('')
  const [enqPhone, setEnqPhone] = useState('')
  const [enqEmail, setEnqEmail] = useState('')
  const [enqSubject, setEnqSubject] = useState('')
  const [enqPages, setEnqPages] = useState<number>(25)
  const [enqDeadline, setEnqDeadline] = useState('')
  const [enqDesc, setEnqDesc] = useState('')

  // Fetch all initial data
  const loadData = async () => {
    setLoading(true)
    setError(null)
    try {
      const [ordersRes, enqRes, custRes, writersRes, settingsRes] = await Promise.all([
        getOrders({ status: statusFilter, search }),
        getEnquiries(),
        getCustomers(),
        getWriters(),
        getSettings(),
      ])

      if (ordersRes.success) setOrders(ordersRes.data || [])
      else setError(ordersRes.error || 'Failed to load orders')

      if (enqRes.success) setEnquiries(enqRes.data || [])
      if (custRes.success) setCustomers(custRes.data || [])
      if (writersRes.success) setWriters(writersRes.data || [])
      if (settingsRes.success && settingsRes.data) setSettings(settingsRes.data)
    } catch (err: any) {
      setError(err.message || 'Error connecting to database')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [statusFilter])

  // Check URL query param ?new=true to auto-open creation modal
  useEffect(() => {
    if (searchParams?.get('new') === 'true') {
      setShowNewOrderModal(true)
    }
    const statusParam = searchParams?.get('status')
    if (statusParam) {
      setStatusFilter(statusParam)
    }
  }, [searchParams])

  const flashSuccess = (msg: string) => {
    setSuccessMsg(msg)
    setTimeout(() => setSuccessMsg(null), 4000)
  }

  // Create Order Handler
  const handleCreateOrder = (e: React.FormEvent) => {
    e.preventDefault()
    if (!orderSubject.trim()) {
      setError('Subject is required')
      return
    }
    if (orderCustomerType === 'existing' && !selectedCustomerId) {
      setError('Please select an existing customer or choose Add New')
      return
    }
    if (orderCustomerType === 'new' && (!newCustName.trim() || !newCustPhone.trim())) {
      setError('Customer name and phone number are required')
      return
    }

    // Validate dates before submission
    const dateVal = validateOrderDeadlines(orderCustomerDeadline, orderInternalDeadline)
    if (!dateVal.isValid) {
      setDateErrors(dateVal.errors)
      return
    }
    setDateErrors({})

    startTransition(async () => {
      setError(null)
      const res = await createOrder({
        customerId: orderCustomerType === 'existing' ? selectedCustomerId : undefined,
        newCustomer:
          orderCustomerType === 'new'
            ? {
                name: newCustName,
                phone: newCustPhone,
                college: newCustCollege,
                email: newCustEmail,
              }
            : undefined,
        subject: orderSubject,
        pageCount: Number(orderPageCount),
        customerRatePerPagePaise: rupeesToPaise(orderCustomerRate),
        customerDeadline: orderCustomerDeadline ? new Date(orderCustomerDeadline).toISOString() : undefined,
        internalDeadline: orderInternalDeadline ? new Date(orderInternalDeadline).toISOString() : undefined,
        deliveryMethod: orderDeliveryMethod,
        deliveryAddress: orderDeliveryAddress,
        deliveryNotes: orderDeliveryNotes,
        initialStatus: 'awaiting_advance',
        enquiryId: orderEnquiryId || undefined,
      })

      if (res.success && res.data) {
        setShowNewOrderModal(false)
        // Reset form
        setOrderEnquiryId(null)
        setOrderSubject('')
        setNewCustName('')
        setNewCustPhone('')
        setNewCustCollege('')
        setOrderCustomerDeadline('')
        setOrderInternalDeadline('')
        setDateErrors({})
        // Trigger post-creation confirmation and payment step dialog!
        setCreatedOrderSummary(res.data)
        setCreatedOrderStep('confirm')
        loadData()
      } else {
        setError(res.error || 'Failed to create order')
      }
    })
  }

  // Create Enquiry Handler
  const handleCreateEnquiry = (e: React.FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      setError(null)
      const res = await createEnquiry({
        customerName: enqName,
        customerPhone: enqPhone,
        customerEmail: enqEmail,
        subject: enqSubject,
        estimatedPages: Number(enqPages),
        requestedDeadline: enqDeadline ? new Date(enqDeadline).toISOString() : undefined,
        description: enqDesc,
      })

      if (res.success) {
        setShowNewEnquiryModal(false)
        flashSuccess('New enquiry recorded!')
        setEnqName('')
        setEnqPhone('')
        setEnqSubject('')
        loadData()
      } else {
        setError(res.error || 'Failed to record enquiry')
      }
    })
  }

  // Allocate Writer Handler
  const handleAllocateWriter = (e: React.FormEvent) => {
    e.preventDefault()
    if (!allocateModalOrder || !selectedWriterId) return

    const advInfo = getOrderAdvanceInfo(allocateModalOrder)
    if (allocateModalOrder.status === 'awaiting_advance' && !advInfo.isConfirmed) {
      setError(
        `Allocation blocked: Order ${allocateModalOrder.order_code} is in "Awaiting Advance" status. The stipulated 50% advance payment of ₹${(
          advInfo.advanceRequired / 100
        ).toLocaleString('en-IN')} must be confirmed in Payments before writer allocation.`
      )
      return
    }

    startTransition(async () => {
      setError(null)
      const res = await allocateOrder(
        allocateModalOrder.id,
        selectedWriterId,
        rupeesToPaise(writerRatePerPageRs),
        allocationNote
      )

      if (res.success) {
        setAllocateModalOrder(null)
        setSelectedWriterId('')
        setAllocationNote('')
        flashSuccess(`Order allocated to writer successfully!`)
        loadData()
      } else {
        setError(res.error || 'Failed to allocate order')
      }
    })
  }

  // Status Change Handler
  const handleStatusChange = (orderId: string, newStatus: OrderStatus) => {
    startTransition(async () => {
      setError(null)
      const res = await updateOrderStatus(orderId, newStatus)
      if (res.success) {
        flashSuccess(`Status updated to ${STATUS_CONFIG[newStatus]?.label || newStatus}`)
        loadData()
        if (selectedOrderDetails?.order.id === orderId) {
          viewOrderDetails(orderId)
        }
      } else {
        setError(res.error || 'Failed to update status')
      }
    })
  }

  // View Order Details
  const viewOrderDetails = async (orderId: string) => {
    setLoadingDetails(true)
    const res = await getOrderById(orderId)
    setLoadingDetails(false)
    if (res.success && res.data) {
      setSelectedOrderDetails(res.data)
      setDeliveryMethodInput((res.data.order.delivery_method as DeliveryMethod) || 'digital_only')
      setDeliveryAddressInput(res.data.order.delivery_address || '')
      setDeliveryNotesInput(res.data.order.delivery_notes || '')
      setIsEditingDelivery(false)
    } else {
      setError(res.error || 'Could not load order details')
    }
  }

  // Save Delivery Details
  const handleSaveDeliveryDetails = () => {
    if (!selectedOrderDetails) return
    startTransition(async () => {
      setError(null)
      const res = await updateOrderDeliveryDetails({
        orderId: selectedOrderDetails.order.id,
        deliveryMethod: deliveryMethodInput,
        deliveryAddress: deliveryAddressInput,
        deliveryNotes: deliveryNotesInput,
      })
      if (res.success) {
        flashSuccess('Delivery details updated successfully!')
        setIsEditingDelivery(false)
        loadData()
        viewOrderDetails(selectedOrderDetails.order.id)
      } else {
        setError(res.error || 'Failed to update delivery details')
      }
    })
  }

  // Submit Delivery Action (Delivered or Reschedule)
  const handleDeliveryActionSubmit = (action: 'deliver' | 'reschedule') => {
    if (!selectedOrderDetails) return
    startTransition(async () => {
      setError(null)
      const newStatus = action === 'deliver' ? 'delivered' : 'ready_for_delivery'
      const auditNote =
        action === 'deliver'
          ? `Delivered to student. Proof/Notes: ${deliveryActionNote.trim() || 'Handed over successfully.'}`
          : `Delivery attempt rescheduled. Reason: ${deliveryActionNote.trim() || 'Student unavailable, rescheduled.'}`

      const res = await updateOrderDeliveryDetails({
        orderId: selectedOrderDetails.order.id,
        deliveryMethod: (selectedOrderDetails.order.delivery_method as DeliveryMethod) || 'digital_only',
        newStatus,
        note: auditNote,
      })
      if (res.success) {
        flashSuccess(
          action === 'deliver'
            ? 'Order marked as Delivered successfully!'
            : 'Delivery rescheduled. Order kept in Ready for Delivery.'
        )
        setShowDeliveryActionModal(null)
        setDeliveryActionNote('')
        loadData()
        viewOrderDetails(selectedOrderDetails.order.id)
      } else {
        setError(res.error || 'Failed to update delivery status')
      }
    })
  }

  // Tracking Token Revocation & Regeneration
  const handleRegenerateToken = async (orderId: string) => {
    if (
      !window.confirm(
        'Are you sure you want to revoke the existing tracking link? The customer will immediately lose access through the old link.'
      )
    ) {
      return
    }
    setIsRegeneratingToken(true)
    const res = await regenerateOrderTrackingToken(orderId)
    setIsRegeneratingToken(false)
    if (res.success && res.data) {
      flashSuccess('Tracking link revoked and regenerated! New link is active.')
      await viewOrderDetails(orderId)
      loadData()
    } else {
      setError(res.error || 'Failed to regenerate tracking link.')
    }
  }

  // File Attachment Handlers
  const handleAttachFile = (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedOrderDetails?.order.id || !newFileName.trim()) return

    startTransition(async () => {
      const res = await attachOrderFile({
        orderId: selectedOrderDetails.order.id,
        fileType: newFileType,
        fileName: newFileName.trim(),
        storagePath: newStoragePath.trim() || `/uploads/${selectedOrderDetails.order.order_code}/${newFileName.trim()}`,
      })

      if (res.success) {
        setShowAttachFileModal(false)
        setNewFileName('')
        setNewStoragePath('')
        flashSuccess(`Attached ${newFileType} file successfully!`)
        await viewOrderDetails(selectedOrderDetails.order.id)
      } else {
        setError(res.error || 'Failed to attach file')
      }
    })
  }

  const handleDeleteFile = (fileId: string) => {
    if (!selectedOrderDetails?.order.id) return
    startTransition(async () => {
      const res = await deleteOrderFile(fileId)
      if (res.success) {
        flashSuccess('File deleted successfully')
        await viewOrderDetails(selectedOrderDetails.order.id)
      } else {
        setError(res.error || 'Failed to delete file')
      }
    })
  }

  // Open Allocation Modal
  const openAllocationModal = (order: Order) => {
    setAllocateModalOrder(order)
    if (writers.length > 0) {
      setSelectedWriterId(writers[0].id)
      setWriterRatePerPageRs(paiseToRupees(writers[0].default_rate_per_page || 3500))
    }
  }

  // Update writer rate input when writer selection changes
  const handleWriterSelectionChange = (writerId: string) => {
    setSelectedWriterId(writerId)
    const writer = writers.find((w) => w.id === writerId)
    if (writer) {
      setWriterRatePerPageRs(paiseToRupees(writer.default_rate_per_page || 3500))
    }
  }

  // Auto calculate customer total preview
  const calculatedCustomerTotal = orderPageCount * orderCustomerRate

  // Filtered orders client side
  const filteredOrders = orders.filter((ord) => {
    if (!search.trim()) return true
    const q = search.toLowerCase().trim()
    return (
      ord.order_code?.toLowerCase().includes(q) ||
      ord.subject?.toLowerCase().includes(q) ||
      ord.customer?.name?.toLowerCase().includes(q) ||
      ord.customer?.phone?.includes(q) ||
      ord.writer?.display_name?.toLowerCase().includes(q)
    )
  })

  return (
    <div className="space-y-6">
      {/* Toast Alert Messages */}
      {successMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl flex items-center justify-between text-sm shadow-sm animate-fade-in">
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
            <h1 className="text-xl font-bold text-gray-900">Orders & Enquiries</h1>
            <span className="text-xs bg-gray-900 text-white font-medium px-2.5 py-0.5 rounded-full">
              {orders.length} Active in System
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Complete assignment workflow from enquiry to QC verification and doorstep delivery
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setShowNewEnquiryModal(true)}
            className="text-xs font-semibold px-3 py-2 bg-white border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 shadow-sm transition-colors"
          >
            + Record Enquiry
          </button>
          <button
            onClick={() => {
              setOrderEnquiryId(null)
              setShowNewOrderModal(true)
            }}
            className="text-xs font-semibold px-4 py-2 bg-gray-900 text-white rounded-lg hover:bg-gray-800 shadow-sm transition-colors flex items-center gap-1.5"
          >
            <span>➕</span>
            <span>New Order</span>
          </button>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="flex items-center gap-2 border-b border-gray-200">
        <button
          onClick={() => setActiveTab('orders')}
          className={`pb-3 text-xs font-bold transition-colors border-b-2 px-2 flex items-center gap-2 ${
            activeTab === 'orders'
              ? 'border-gray-900 text-gray-900'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <span>All Orders</span>
          <span className="bg-gray-100 text-gray-700 text-[10px] px-1.5 py-0.5 rounded-full">
            {orders.length}
          </span>
        </button>
        <button
          onClick={() => setActiveTab('enquiries')}
          className={`pb-3 text-xs font-bold transition-colors border-b-2 px-2 flex items-center gap-2 ${
            activeTab === 'enquiries'
              ? 'border-gray-900 text-gray-900'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <span>Customer Enquiries</span>
          <span className="bg-amber-100 text-amber-800 text-[10px] px-1.5 py-0.5 rounded-full">
            {enquiries.length}
          </span>
        </button>
      </div>

      {activeTab === 'orders' ? (
        <>
          {/* Filters & Search */}
          <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1">
                <input
                  type="text"
                  placeholder="Search by code (AH-1001), subject, student name, phone, or writer..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-gray-900"
                />
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="px-3 py-2 border border-gray-300 rounded-lg text-xs bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-gray-900"
                >
                  <option value="all">All Statuses</option>
                  <option value="active">Active (In Flight)</option>
                  <option value="awaiting_advance">Awaiting Advance</option>
                  <option value="ready_to_allocate">Ready to Allocate</option>
                  <option value="allocated">Allocated</option>
                  <option value="in_progress">In Progress</option>
                  <option value="qc">Quality Check / Submitted</option>
                  <option value="ready_for_delivery">Ready for Delivery</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
                <button
                  onClick={loadData}
                  className="px-3 py-2 border border-gray-200 rounded-lg text-xs text-gray-600 hover:bg-gray-50"
                  title="Refresh list"
                >
                  🔄
                </button>
              </div>
            </div>
          </div>

          {/* Orders Table */}
          <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-xs text-gray-500">
                <div className="w-6 h-6 border-2 border-gray-900 border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                Loading orders from Supabase...
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="p-12 text-center">
                <span className="text-4xl">📋</span>
                <p className="text-sm font-semibold text-gray-700 mt-3">No orders found</p>
                <p className="text-xs text-gray-400 mt-1 max-w-sm mx-auto">
                  {search
                    ? 'No orders match your search query.'
                    : 'Get started by creating your first order or converting an enquiry.'}
                </p>
                <button
                  onClick={() => {
                    setOrderEnquiryId(null)
                    setShowNewOrderModal(true)
                  }}
                  className="mt-4 px-4 py-2 bg-gray-900 text-white rounded-lg text-xs font-semibold hover:bg-gray-800"
                >
                  + Create New Order
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider text-[11px]">
                    <tr>
                      <th className="py-3 px-4">Code</th>
                      <th className="py-3 px-4">Subject & Customer</th>
                      <th className="py-3 px-4">Pages</th>
                      <th className="py-3 px-4">Pricing</th>
                      <th className="py-3 px-4">Allocated Writer</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredOrders.map((ord) => {
                      const cfg = STATUS_CONFIG[ord.status] || {
                        label: ord.status,
                        badge: 'bg-gray-100 text-gray-800 border-gray-200',
                      }

                      return (
                        <tr key={ord.id} className="hover:bg-gray-50/80 transition-colors">
                          <td className="py-3 px-4 font-mono font-bold text-gray-900">
                            {ord.order_code}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-gray-900 max-w-xs truncate" title={ord.subject}>
                              {ord.subject}
                            </p>
                            <p className="text-[11px] text-gray-500 mt-0.5">
                              {ord.customer?.name} • {ord.customer?.college || ord.customer?.phone}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-gray-700 font-medium">
                            {ord.page_count} pgs
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-gray-900">
                              {formatPaise(ord.customer_total)}
                            </div>
                            <div className="text-[10px] text-gray-400">
                              @ ₹{ord.customer_rate_per_page / 100}/pg
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            {ord.writer ? (
                              <div>
                                <span className="font-semibold text-gray-900 block">
                                  {ord.writer.display_name}
                                </span>
                                <span className="text-[10px] text-gray-500">
                                  Cost: {formatPaise(ord.writer_total)}
                                </span>
                              </div>
                            ) : (
                              <span className="text-xs text-gray-400 italic font-normal">
                                Not Assigned
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-semibold border shadow-2xs ${cfg.badge}`}
                            >
                              {cfg.label}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {/* Exactly ONE primary action button based on the persisted ord.status */}
                              {ord.status === 'awaiting_advance' && (
                                <button
                                  onClick={() => openRecordPaymentModal(ord)}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded shadow-xs"
                                  title="Record customer payment claim"
                                >
                                  💳 Record Payment
                                </button>
                              )}

                              {ord.status === 'ready_to_allocate' && (
                                <button
                                  onClick={() => openAllocationModal(ord)}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded shadow-xs"
                                  title="Assign order to writer"
                                >
                                  ⚡ Assign Writer
                                </button>
                              )}

                              {ord.status === 'allocated' && (
                                <button
                                  onClick={() => viewOrderDetails(ord.id)}
                                  className="px-2.5 py-1 text-[11px] font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded"
                                  title="View assigned writer"
                                >
                                  👤 View Writer
                                </button>
                              )}

                              {ord.status === 'in_progress' && (
                                <button
                                  onClick={() => viewOrderDetails(ord.id)}
                                  className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded"
                                  title="View work in progress and order details"
                                >
                                  📄 View Work
                                </button>
                              )}

                              {ord.status === 'submitted' && (
                                <button
                                  onClick={() => handleStatusChange(ord.id, 'quality_check')}
                                  disabled={isPending}
                                  className="px-2.5 py-1 text-[11px] font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-300 rounded disabled:opacity-50"
                                  title="Send to Quality Check"
                                >
                                  🔍 Review QC
                                </button>
                              )}

                              {ord.status === 'quality_check' && (
                                <button
                                  onClick={() => handleStatusChange(ord.id, 'ready_for_delivery')}
                                  disabled={isPending}
                                  className="px-2.5 py-1 text-[11px] font-medium text-orange-800 bg-orange-50 hover:bg-orange-100 border border-orange-300 rounded disabled:opacity-50"
                                  title="Approve QC and mark ready for delivery"
                                >
                                  ✅ Approve QC
                                </button>
                              )}

                              {ord.status === 'ready_for_delivery' && (
                                <button
                                  onClick={() => handleStatusChange(ord.id, 'delivered')}
                                  disabled={isPending}
                                  className="px-2.5 py-1 text-[11px] font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded disabled:opacity-50"
                                  title="Mark order as delivered"
                                >
                                  📦 Mark Delivered
                                </button>
                              )}

                              {ord.status === 'delivered' && (
                                <button
                                  onClick={() => handleStatusChange(ord.id, 'completed')}
                                  disabled={isPending}
                                  className="px-2.5 py-1 text-[11px] font-medium text-white bg-green-700 hover:bg-green-800 rounded disabled:opacity-50"
                                  title="Complete order"
                                >
                                  🎉 Complete Order
                                </button>
                              )}

                              {ord.status === 'new_enquiry' && (
                                <button
                                  onClick={() => handleStatusChange(ord.id, 'quoted')}
                                  disabled={isPending}
                                  className="px-2.5 py-1 text-[11px] font-medium text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded disabled:opacity-50"
                                >
                                  💬 Send Quote
                                </button>
                              )}

                              {ord.status === 'quoted' && (
                                <button
                                  onClick={() => handleStatusChange(ord.id, 'awaiting_advance')}
                                  disabled={isPending}
                                  className="px-2.5 py-1 text-[11px] font-medium text-sky-900 bg-sky-50 hover:bg-sky-100 border border-sky-300 rounded disabled:opacity-50"
                                >
                                  ⏳ Mark Awaiting Advance
                                </button>
                              )}

                              {/* Secondary Details Button */}
                              <button
                                onClick={() => viewOrderDetails(ord.id)}
                                className="px-2.5 py-1 text-[11px] font-medium text-gray-700 bg-white border border-gray-200 hover:bg-gray-100 rounded"
                              >
                                Details
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Enquiries View */
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
          <div className="p-4 border-b border-gray-100 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-gray-900">Inbound Enquiries</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Quotes requested by students prior to advance payment
              </p>
            </div>
            <button
              onClick={() => setShowNewEnquiryModal(true)}
              className="text-xs font-semibold px-3 py-1.5 bg-gray-900 text-white rounded-lg hover:bg-gray-800"
            >
              + New Enquiry
            </button>
          </div>

          {enquiries.length === 0 ? (
            <div className="p-8 text-center text-xs text-gray-500">
              No inbound enquiries found.
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {enquiries.map((enq) => (
                <div key={enq.id} className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-gray-50">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-gray-900">{enq.customer_name}</span>
                      <span className="text-xs text-gray-500">({enq.customer_phone})</span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded uppercase ${
                          enq.status === 'converted'
                            ? 'bg-emerald-100 text-emerald-800'
                            : enq.status === 'quoted'
                            ? 'bg-sky-100 text-sky-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {enq.status}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-gray-800 mt-1">{enq.subject}</p>
                    {enq.description && (
                      <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{enq.description}</p>
                    )}
                    <div className="flex items-center gap-3 text-[11px] text-gray-400 mt-1.5">
                      <span>Est. Pages: {enq.estimated_pages || 'N/A'}</span>
                      {enq.requested_deadline && (
                        <span>Deadline: {new Date(enq.requested_deadline).toLocaleDateString()}</span>
                      )}
                    </div>
                    {/* Enquiry Attachments Badges with Direct Signed Preview */}
                    {enq.attachments && Array.isArray(enq.attachments) && enq.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {enq.attachments.map((att: any, idx: number) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={async () => {
                              const urlRes = await getEnquiryFileSignedUrl(att.storage_path)
                              if (urlRes.success && urlRes.data?.signedUrl) {
                                window.open(urlRes.data.signedUrl, '_blank')
                              } else {
                                setError(urlRes.error || 'Failed to open file preview')
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-[11px] font-medium transition-colors"
                            title="Click to preview/download customer file"
                          >
                            <span>📎</span>
                            <span className="truncate max-w-[140px]">{att.file_name}</span>
                            <span className="text-[10px] text-indigo-400">({(att.file_size / 1024).toFixed(0)} KB)</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`https://wa.me/${enq.customer_phone.replace(/\D/g, '')}?text=${encodeURIComponent(
                        `Hi ${enq.customer_name}, thank you for contacting Assignment Helper Pune regarding your enquiry for "${enq.subject}".`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-semibold hover:bg-emerald-100"
                    >
                      💬 WhatsApp
                    </a>
                    {enq.status !== 'converted' && (
                      <button
                        onClick={() => {
                          setOrderEnquiryId(enq.id)
                          setOrderCustomerType('new')
                          setNewCustName(enq.customer_name)
                          setNewCustPhone(enq.customer_phone)
                          setNewCustEmail(enq.customer_email || '')
                          setOrderSubject(enq.subject)
                          setOrderPageCount(enq.estimated_pages || 20)
                          setShowNewOrderModal(true)
                        }}
                        className="px-3 py-1.5 bg-gray-900 text-white rounded-lg text-xs font-semibold hover:bg-gray-800"
                      >
                        Convert to Order →
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: New Order */}
      {/* ========================================================================= */}
      {showNewOrderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl my-8 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-base font-bold text-gray-900">Create New Order</h2>
                <p className="text-xs text-gray-500">Record assignment details and auto-calculate customer invoice</p>
              </div>
              <button
                onClick={() => setShowNewOrderModal(false)}
                className="text-gray-400 hover:text-gray-600 text-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateOrder} className="space-y-4">
              {/* Customer selection tab */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">Customer</label>
                <div className="flex rounded-lg border border-gray-200 p-0.5 mb-2 bg-gray-50 text-xs">
                  <button
                    type="button"
                    onClick={() => setOrderCustomerType('existing')}
                    className={`flex-1 py-1 rounded font-medium transition-colors ${
                      orderCustomerType === 'existing'
                        ? 'bg-white shadow text-gray-900'
                        : 'text-gray-500 hover:text-gray-800'
                    }`}
                  >
                    Select Existing Student
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderCustomerType('new')}
                    className={`flex-1 py-1 rounded font-medium transition-colors ${
                      orderCustomerType === 'new'
                        ? 'bg-white shadow text-gray-900'
                        : 'text-gray-500 hover:text-gray-800'
                    }`}
                  >
                    + Add New Student
                  </button>
                </div>

                {orderCustomerType === 'existing' ? (
                  <select
                    value={selectedCustomerId}
                    onChange={(e) => setSelectedCustomerId(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs bg-white text-gray-900"
                    required
                  >
                    <option value="">-- Choose registered customer --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone}) - {c.college || 'Pune'}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="grid grid-cols-2 gap-2 bg-gray-50 p-2.5 rounded-lg border border-gray-200">
                    <input
                      type="text"
                      placeholder="Student Full Name *"
                      value={newCustName}
                      onChange={(e) => setNewCustName(e.target.value)}
                      className="px-2.5 py-1.5 border border-gray-300 rounded text-xs bg-white"
                      required
                    />
                    <input
                      type="text"
                      placeholder="Phone (+91 98XXX XXXXX) *"
                      value={newCustPhone}
                      onChange={(e) => setNewCustPhone(e.target.value)}
                      className="px-2.5 py-1.5 border border-gray-300 rounded text-xs bg-white"
                      required
                    />
                    <input
                      type="text"
                      placeholder="College / Institution"
                      value={newCustCollege}
                      onChange={(e) => setNewCustCollege(e.target.value)}
                      className="px-2.5 py-1.5 border border-gray-300 rounded text-xs bg-white col-span-2"
                    />
                  </div>
                )}
              </div>

              {/* Assignment Subject */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  Assignment Subject & Topic *
                </label>
                <input
                  type="text"
                  placeholder="e.g. Mechanical Thermodynamics Lab Manual (3 Units)"
                  value={orderSubject}
                  onChange={(e) => setOrderSubject(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  required
                />
              </div>

              {/* Page Count & Customer Rate per page */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Page Count *
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={orderPageCount}
                    onChange={(e) => setOrderPageCount(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Customer Rate / Page (₹) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={orderCustomerRate}
                    onChange={(e) => setOrderCustomerRate(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                    required
                  />
                </div>
              </div>

              {/* Calculated Customer Total Banner */}
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 flex items-center justify-between">
                <div>
                  <span className="text-[10px] uppercase font-bold text-blue-700">Calculated Invoice Total</span>
                  <p className="text-xs text-blue-900 mt-0.5">
                    {orderPageCount} pages × ₹{orderCustomerRate}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-lg font-bold text-blue-900">
                    ₹{calculatedCustomerTotal.toLocaleString('en-IN')}
                  </span>
                  <p className="text-[10px] text-blue-600">
                    50% Advance: ₹{Math.round(calculatedCustomerTotal * 0.5).toLocaleString('en-IN')}
                  </p>
                </div>
              </div>

              {/* Deadlines */}
              <div className="space-y-1.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Student Delivery Deadline <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="datetime-local"
                      value={orderCustomerDeadline}
                      onChange={(e) => {
                        setOrderCustomerDeadline(e.target.value)
                        setDateErrors((prev) => ({ ...prev, customerDeadline: undefined, general: undefined }))
                      }}
                      className={`w-full px-3 py-1.5 border rounded-lg text-xs ${
                        dateErrors.customerDeadline ? 'border-red-500 bg-red-50/40 text-red-900' : 'border-gray-300'
                      }`}
                      required
                    />
                    {dateErrors.customerDeadline && (
                      <p className="text-[11px] text-red-600 font-semibold mt-1">
                        ⚠️ {dateErrors.customerDeadline}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Internal Writer Buffer <span className="text-red-600">*</span>
                    </label>
                    <input
                      type="datetime-local"
                      value={orderInternalDeadline}
                      onChange={(e) => {
                        setOrderInternalDeadline(e.target.value)
                        setDateErrors((prev) => ({ ...prev, internalDeadline: undefined, general: undefined }))
                      }}
                      className={`w-full px-3 py-1.5 border rounded-lg text-xs ${
                        dateErrors.internalDeadline ? 'border-red-500 bg-red-50/40 text-red-900' : 'border-gray-300'
                      }`}
                      required
                    />
                    {dateErrors.internalDeadline && (
                      <p className="text-[11px] text-red-600 font-semibold mt-1">
                        ⚠️ {dateErrors.internalDeadline}
                      </p>
                    )}
                  </div>
                </div>
                {dateErrors.general && (
                  <p className="text-[11px] text-red-700 bg-red-50 border border-red-200 p-2 rounded-lg font-medium">
                    ⚠️ {dateErrors.general}
                  </p>
                )}
                <p className="text-[11px] text-gray-400">
                  Note: The internal writer buffer deadline must be earlier than the student delivery deadline.
                </p>
              </div>

              {/* Delivery method */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Delivery Method</label>
                <select
                  value={orderDeliveryMethod}
                  onChange={(e) => setOrderDeliveryMethod(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs bg-white"
                >
                  <option value="digital_only">Digital Delivery (PDF / Scan)</option>
                  <option value="hand_delivery">Hand Delivery / Campus Meetup (Pune)</option>
                  <option value="courier">Courier / Speed Post</option>
                  <option value="pickup">Self Pickup</option>
                </select>
              </div>

              {orderDeliveryMethod !== 'digital_only' && (
                <div>
                  <input
                    type="text"
                    placeholder="Delivery address / campus gate location..."
                    value={orderDeliveryAddress}
                    onChange={(e) => setOrderDeliveryAddress(e.target.value)}
                    className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-xs"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowNewOrderModal(false)}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-5 py-2 bg-gray-900 text-white rounded-lg text-xs font-bold hover:bg-gray-800 disabled:opacity-50"
                >
                  {isPending ? 'Creating...' : 'Create Order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: Allocate Writer */}
      {/* ========================================================================= */}
      {allocateModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-base font-bold text-gray-900">Allocate Order to Writer</h2>
                <p className="text-xs text-gray-500 font-mono">
                  {allocateModalOrder.order_code} • {allocateModalOrder.page_count} pages
                </p>
              </div>
              <button
                onClick={() => setAllocateModalOrder(null)}
                className="text-gray-400 hover:text-gray-600 text-lg"
              >
                ✕
              </button>
            </div>

            {(() => {
              const adv = getOrderAdvanceInfo(allocateModalOrder)
              const isBlocked = allocateModalOrder.status === 'awaiting_advance' && !adv.isConfirmed

              return (
                <div className="space-y-4">
                  {isBlocked && (
                    <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 space-y-2 text-xs">
                      <div className="flex items-center gap-2 text-amber-900 font-bold">
                        <span>🔒</span>
                        <span>Allocation Blocked: Advance Payment Required</span>
                      </div>
                      <p className="text-amber-800 leading-relaxed">
                        Order <strong>{allocateModalOrder.order_code}</strong> is currently in{' '}
                        <strong>&ldquo;Awaiting Advance&rdquo;</strong> status.
                        The customer must submit the 50% advance payment ({formatPaise(adv.advanceRequired)}), and the manager must verify and confirm it in Payments before this order can be allocated to a writer.
                      </p>
                      <div className="flex items-center justify-between text-[11px] bg-white/80 p-2 rounded border border-amber-200 text-amber-900">
                        <span>Confirmed: <strong>{formatPaise(adv.confirmed)}</strong></span>
                        <span>Pending Advance: <strong>{formatPaise(Math.max(0, adv.advanceRequired - adv.confirmed))}</strong></span>
                      </div>
                      <div className="pt-1">
                        <Link
                          href="/admin/payments"
                          className="inline-block text-xs font-bold text-amber-900 underline hover:text-amber-950"
                        >
                          Go to Customer Payments Ledger to verify claim →
                        </Link>
                      </div>
                    </div>
                  )}

                  <form onSubmit={handleAllocateWriter} className="space-y-4">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Select Freelance Writer *
                      </label>
                      <select
                        value={selectedWriterId}
                        onChange={(e) => handleWriterSelectionChange(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs bg-white text-gray-900"
                        required
                        disabled={isBlocked}
                      >
                        {writers.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.display_name} — ₹{w.default_rate_per_page / 100}/pg ({w.active_orders_count}/{w.max_concurrent_orders} active)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Agreed Writer Rate / Page (₹) *
                      </label>
                      <input
                        type="number"
                        min="1"
                        value={writerRatePerPageRs}
                        onChange={(e) => setWriterRatePerPageRs(Math.max(1, parseInt(e.target.value) || 1))}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                        required
                        disabled={isBlocked}
                      />
                    </div>

                    {/* Financial Consistency Preview */}
                    <div className="bg-purple-50 border border-purple-200 rounded-xl p-3 text-xs space-y-1">
                      <div className="flex justify-between font-semibold text-purple-950">
                        <span>Customer Total:</span>
                        <span>{formatPaise(allocateModalOrder.customer_total)}</span>
                      </div>
                      <div className="flex justify-between text-purple-800">
                        <span>Writer Total ({allocateModalOrder.page_count} pgs × ₹{writerRatePerPageRs}):</span>
                        <span>₹{(allocateModalOrder.page_count * writerRatePerPageRs).toLocaleString('en-IN')}</span>
                      </div>
                      <div className="flex justify-between font-bold text-purple-900 border-t border-purple-200 pt-1 mt-1">
                        <span>Booked Gross Commission:</span>
                        <span>
                          ₹{(
                            allocateModalOrder.customer_total / 100 -
                            allocateModalOrder.page_count * writerRatePerPageRs
                          ).toLocaleString('en-IN')}
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Instructions / Notes to Writer
                      </label>
                      <textarea
                        rows={2}
                        placeholder="e.g. Ensure strict adherence to standard format and neat diagrams"
                        value={allocationNote}
                        onChange={(e) => setAllocationNote(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                        disabled={isBlocked}
                      />
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-2 border-t">
                      <button
                        type="button"
                        onClick={() => setAllocateModalOrder(null)}
                        className="px-4 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50"
                      >
                        Cancel
                      </button>
                      {isBlocked ? (
                        <button
                          type="button"
                          disabled
                          className="px-5 py-2 bg-gray-200 text-gray-500 rounded-lg text-xs font-bold cursor-not-allowed border border-gray-300"
                          title="Advance payment must be confirmed before writer allocation"
                        >
                          🔒 Allocation Blocked (Advance Pending)
                        </button>
                      ) : (
                        <button
                          type="submit"
                          disabled={isPending}
                          className="px-5 py-2 bg-purple-700 text-white rounded-lg text-xs font-bold hover:bg-purple-800 disabled:opacity-50"
                        >
                          {isPending ? 'Allocating...' : 'Confirm Allocation'}
                        </button>
                      )}
                    </div>
                  </form>
                </div>
              )
            })()}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: New Enquiry */}
      {/* ========================================================================= */}
      {showNewEnquiryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h2 className="text-base font-bold text-gray-900">Record Inbound Enquiry</h2>
                <p className="text-xs text-gray-500">Capture initial student interest from WhatsApp/call</p>
              </div>
              <button
                onClick={() => setShowNewEnquiryModal(false)}
                className="text-gray-400 hover:text-gray-600 text-lg"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateEnquiry} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Customer Name *</label>
                <input
                  type="text"
                  value={enqName}
                  onChange={(e) => setEnqName(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Phone Number *</label>
                <input
                  type="text"
                  placeholder="+91 98XXX XXXXX"
                  value={enqPhone}
                  onChange={(e) => setEnqPhone(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Subject / Assignment *</label>
                <input
                  type="text"
                  value={enqSubject}
                  onChange={(e) => setEnqSubject(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Estimated Pages</label>
                  <input
                    type="number"
                    value={enqPages}
                    onChange={(e) => setEnqPages(parseInt(e.target.value) || 0)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Requested Deadline</label>
                  <input
                    type="date"
                    value={enqDeadline}
                    onChange={(e) => setEnqDeadline(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Description / Notes</label>
                <textarea
                  rows={2}
                  value={enqDesc}
                  onChange={(e) => setEnqDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowNewEnquiryModal(false)}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="px-5 py-2 bg-gray-900 text-white rounded-lg text-xs font-bold hover:bg-gray-800 disabled:opacity-50"
                >
                  Save Enquiry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* DRAWER: Order Details & Status History */}
      {/* ========================================================================= */}
      {selectedOrderDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/40">
          <div className="bg-white w-full max-w-xl h-full shadow-2xl flex flex-col overflow-y-auto p-6 space-y-6 animate-slide-left">
            <div className="flex items-center justify-between border-b pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-lg font-bold text-gray-900">
                    {selectedOrderDetails.order.order_code}
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                      STATUS_CONFIG[selectedOrderDetails.order.status]?.badge
                    }`}
                  >
                    {STATUS_CONFIG[selectedOrderDetails.order.status]?.label}
                  </span>
                </div>
                <h3 className="text-sm font-semibold text-gray-700 mt-1">
                  {selectedOrderDetails.order.subject}
                </h3>
              </div>
              <button
                onClick={() => setSelectedOrderDetails(null)}
                className="text-gray-400 hover:text-gray-600 text-xl font-bold"
              >
                ✕
              </button>
            </div>

            {/* Quick Transition Buttons */}
            <div className="bg-gray-50 p-3 rounded-xl border border-gray-200">
              <label className="block text-[11px] font-bold text-gray-500 uppercase tracking-wider mb-2">
                Move Order Status
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    'awaiting_advance',
                    'ready_to_allocate',
                    'allocated',
                    'in_progress',
                    'submitted',
                    'quality_check',
                    'ready_for_delivery',
                    'delivered',
                    'completed',
                    'cancelled',
                  ] as OrderStatus[]
                ).map((st) => {
                  const drawerAdv = getOrderAdvanceInfo(selectedOrderDetails.order)
                  const isBlockedTransition =
                    selectedOrderDetails.order.status === 'awaiting_advance' &&
                    (st === 'ready_to_allocate' || st === 'allocated') &&
                    !drawerAdv.isConfirmed

                  return (
                    <button
                      key={st}
                      onClick={() => handleStatusChange(selectedOrderDetails.order.id, st)}
                      disabled={isPending || selectedOrderDetails.order.status === st || isBlockedTransition}
                      title={
                        isBlockedTransition
                          ? `Advance payment confirmation required (${formatPaise(drawerAdv.advanceRequired)}) before allocation.`
                          : undefined
                      }
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                        selectedOrderDetails.order.status === st
                          ? 'bg-gray-900 text-white cursor-default'
                          : isBlockedTransition
                          ? 'bg-gray-100 border border-gray-200 text-gray-400 cursor-not-allowed'
                          : 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-100 disabled:opacity-40'
                      }`}
                    >
                      {isBlockedTransition && <span className="mr-1">🔒</span>}
                      {STATUS_CONFIG[st]?.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Customer & Writer Details */}
            <div className="grid grid-cols-2 gap-4">
              <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  Student Customer
                </span>
                <p className="font-bold text-sm text-gray-900 mt-1">
                  {selectedOrderDetails.order.customer?.name}
                </p>
                <p className="text-xs text-gray-600 mt-0.5">
                  {selectedOrderDetails.order.customer?.phone}
                </p>
                <p className="text-xs text-gray-500 mt-0.5">
                  {selectedOrderDetails.order.customer?.college || 'Pune'}
                </p>
                {selectedOrderDetails.order.customer?.phone && (
                  <a
                    href={`https://wa.me/${selectedOrderDetails.order.customer.phone.replace(/\D/g, '')}?text=${encodeURIComponent(
                      `Hello ${selectedOrderDetails.order.customer.name}, updates regarding your assignment ${selectedOrderDetails.order.order_code}: status is now ${selectedOrderDetails.order.status.replace(/_/g, ' ')}.`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block mt-2 text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-1 rounded hover:bg-emerald-100"
                  >
                    💬 WhatsApp Student
                  </a>
                )}
              </div>

              <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
                <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  Allocated Writer
                </span>
                {selectedOrderDetails.order.writer ? (
                  <>
                    <p className="font-bold text-sm text-gray-900 mt-1">
                      {selectedOrderDetails.order.writer.display_name}
                    </p>
                    <p className="text-xs text-gray-600 mt-0.5">
                      {selectedOrderDetails.order.writer.phone || 'No phone'}
                    </p>
                    <p className="text-xs text-purple-700 font-semibold mt-1">
                      Rate: ₹{(selectedOrderDetails.order.writer_rate_per_page || 0) / 100}/pg
                    </p>
                  </>
                ) : (() => {
                  const adv = getOrderAdvanceInfo(selectedOrderDetails.order)
                  const isBlocked = selectedOrderDetails.order.status === 'awaiting_advance' && !adv.isConfirmed

                  return (
                    <div className="mt-2">
                      <p className="text-xs text-amber-700 italic">No writer assigned yet</p>
                      {isBlocked ? (
                        <div className="mt-2 p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900 space-y-1">
                          <p className="font-bold flex items-center gap-1">
                            <span>🔒</span>
                            <span>Allocation Blocked</span>
                          </p>
                          <p className="text-amber-800">
                            Advance confirmation required ({formatPaise(adv.advanceRequired)}).
                          </p>
                          <Link
                            href="/admin/payments"
                            className="inline-block text-amber-900 font-bold underline hover:text-amber-950 pt-0.5"
                          >
                            Verify payment claim →
                          </Link>
                        </div>
                      ) : (
                        <button
                          onClick={() => openAllocationModal(selectedOrderDetails.order)}
                          className="mt-2 text-xs font-bold text-purple-700 bg-purple-50 border border-purple-200 px-3 py-1 rounded hover:bg-purple-100"
                        >
                          Allocate Now
                        </button>
                      )}
                    </div>
                  )
                })()}
              </div>
            </div>

            {/* Doorstep Delivery & Fulfillment Card */}
            <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between border-b pb-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-base">
                    {selectedOrderDetails.order.delivery_method === 'digital_only'
                      ? '💻'
                      : selectedOrderDetails.order.delivery_method === 'hand_delivery'
                      ? '🛵'
                      : selectedOrderDetails.order.delivery_method === 'courier'
                      ? '📦'
                      : '🏪'}
                  </span>
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-gray-800">
                      Doorstep Delivery & Fulfillment
                    </h4>
                    <p className="text-[11px] text-gray-500">
                      Method: <span className="font-semibold text-gray-700 capitalize">
                        {(selectedOrderDetails.order.delivery_method || 'digital_only').replace(/_/g, ' ')}
                      </span>
                      {selectedOrderDetails.order.delivered_at && (
                        <span> • Delivered on {new Date(selectedOrderDetails.order.delivered_at).toLocaleString('en-IN')}</span>
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                      selectedOrderDetails.order.delivered_at ||
                      selectedOrderDetails.order.status === 'delivered' ||
                      selectedOrderDetails.order.status === 'completed'
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : selectedOrderDetails.order.status === 'ready_for_delivery'
                        ? 'bg-cyan-100 text-cyan-800 border-cyan-300'
                        : 'bg-gray-100 text-gray-600 border-gray-200'
                    }`}
                  >
                    {selectedOrderDetails.order.delivered_at ||
                    selectedOrderDetails.order.status === 'delivered' ||
                    selectedOrderDetails.order.status === 'completed'
                      ? 'Delivered ✓'
                      : selectedOrderDetails.order.status === 'ready_for_delivery'
                      ? 'Ready for Dispatch'
                      : 'Scheduled'}
                  </span>

                  <button
                    type="button"
                    onClick={() => setIsEditingDelivery(!isEditingDelivery)}
                    className="text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded hover:bg-indigo-100"
                  >
                    {isEditingDelivery ? 'Cancel' : 'Edit'}
                  </button>
                </div>
              </div>

              {/* Delivery Details Editor or Display */}
              {isEditingDelivery ? (
                <div className="bg-gray-50 p-3 rounded-lg border border-gray-200 space-y-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Fulfillment Method
                    </label>
                    <select
                      value={deliveryMethodInput}
                      onChange={(e) => setDeliveryMethodInput(e.target.value as DeliveryMethod)}
                      className="w-full px-2.5 py-1.5 border border-gray-300 rounded bg-white text-xs"
                    >
                      <option value="digital_only">Digital Only (Scan & PDF Download)</option>
                      <option value="hand_delivery">Hand Delivery (Pune Doorstep / Campus)</option>
                      <option value="courier">Speed Courier (Tracked Dispatch)</option>
                      <option value="pickup">Self-Pickup (Pune Center)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Delivery Address / Location
                    </label>
                    <textarea
                      rows={2}
                      value={deliveryAddressInput}
                      onChange={(e) => setDeliveryAddressInput(e.target.value)}
                      placeholder="Hostel, apartment, college gate or landmark in Pune..."
                      className="w-full px-2.5 py-1.5 border border-gray-300 rounded bg-white text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Delivery Instructions & Courier / Handover Notes
                    </label>
                    <textarea
                      rows={2}
                      value={deliveryNotesInput}
                      onChange={(e) => setDeliveryNotesInput(e.target.value)}
                      placeholder="Contact person, phone on arrival, gate number, or courier tracking #..."
                      className="w-full px-2.5 py-1.5 border border-gray-300 rounded bg-white text-xs"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-1 border-t">
                    <button
                      type="button"
                      onClick={() => setIsEditingDelivery(false)}
                      className="px-3 py-1 text-xs border border-gray-300 rounded text-gray-600 hover:bg-gray-100"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={handleSaveDeliveryDetails}
                      className="px-4 py-1 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded disabled:opacity-50"
                    >
                      Save Delivery Info
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2 text-xs">
                  {selectedOrderDetails.order.delivery_address ? (
                    <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block mb-0.5">
                        Delivery Address
                      </span>
                      <p className="font-medium text-slate-800 whitespace-pre-wrap">
                        {selectedOrderDetails.order.delivery_address}
                      </p>
                    </div>
                  ) : (
                    <p className="text-gray-400 italic text-[11px]">No delivery address specified.</p>
                  )}

                  {selectedOrderDetails.order.delivery_notes && (
                    <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block mb-0.5">
                        Instructions / Tracking Notes
                      </span>
                      <p className="font-medium text-slate-800 whitespace-pre-wrap">
                        {selectedOrderDetails.order.delivery_notes}
                      </p>
                    </div>
                  )}

                  {/* Delivery Workflow Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100">
                    {selectedOrderDetails.order.status === 'ready_for_delivery' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setDeliveryActionNote('')
                            setShowDeliveryActionModal('deliver')
                          }}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg shadow-sm flex items-center gap-1"
                        >
                          <span>✓</span>
                          <span>Record Successful Delivery</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setDeliveryActionNote('')
                            setShowDeliveryActionModal('reschedule')
                          }}
                          className="px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-300 font-semibold text-xs rounded-lg flex items-center gap-1"
                        >
                          <span>⚠️</span>
                          <span>Reschedule Delivery Attempt</span>
                        </button>
                      </>
                    )}

                    {selectedOrderDetails.order.status === 'delivered' && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(selectedOrderDetails.order.id, 'completed')}
                        className="px-3.5 py-1.5 bg-gray-900 hover:bg-gray-800 text-white font-bold text-xs rounded-lg shadow-sm flex items-center gap-1"
                      >
                        <span>🎉</span>
                        <span>Complete Order</span>
                      </button>
                    )}

                    {selectedOrderDetails.order.customer?.phone && (
                      <a
                        href={`https://wa.me/${selectedOrderDetails.order.customer.phone.replace(/\D/g, '')}?text=${encodeURIComponent(
                          `Hello ${selectedOrderDetails.order.customer.name}, update regarding your delivery for ${selectedOrderDetails.order.order_code}: Method is ${selectedOrderDetails.order.delivery_method?.replace(/_/g, ' ') || 'Digital'}. Status: ${selectedOrderDetails.order.status.replace(/_/g, ' ')}.`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 font-bold text-xs rounded-lg flex items-center gap-1 ml-auto"
                      >
                        <span>💬</span>
                        <span>Delivery WhatsApp</span>
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Customer Tracking Link & Communication */}
            <div className="bg-blue-50/70 p-4 rounded-xl border border-blue-200 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="text-blue-700 text-sm">🔗</span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-900">
                    Customer Tracking Link
                  </span>
                </div>
                {selectedOrderDetails.order.tracking_token && (
                  <span className="text-[10px] bg-blue-100 text-blue-800 font-mono px-2 py-0.5 rounded border border-blue-200">
                    256-bit CSPRNG Active
                  </span>
                )}
              </div>

              {selectedOrderDetails.order.tracking_token ? (
                <>
                  <div className="bg-white p-2.5 rounded-lg border border-blue-200 flex items-center justify-between gap-2">
                    <span className="text-xs font-mono text-gray-600 truncate select-all">
                      {typeof window !== 'undefined'
                        ? `${window.location.origin}/track?token=${selectedOrderDetails.order.tracking_token}`
                        : `/track?token=${selectedOrderDetails.order.tracking_token}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const url = `${window.location.origin}/track?token=${selectedOrderDetails.order.tracking_token}`
                        navigator.clipboard.writeText(url)
                        setCopiedOrderId(selectedOrderDetails.order.id)
                        setTimeout(() => setCopiedOrderId(null), 2500)
                      }}
                      className="px-2.5 py-1 text-xs font-bold rounded bg-blue-600 text-white hover:bg-blue-700 transition shrink-0"
                    >
                      {copiedOrderId === selectedOrderDetails.order.id ? '✓ Copied' : 'Copy Link'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href={`/track?token=${selectedOrderDetails.order.tracking_token}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white border border-gray-300 text-gray-700 hover:bg-gray-50 flex items-center gap-1 transition"
                    >
                      <span>↗</span> Open Tracking Page
                    </a>

                    {selectedOrderDetails.order.customer?.phone && (
                      <a
                        href={`https://wa.me/${selectedOrderDetails.order.customer.phone.replace(/\D/g, '')}?text=${encodeURIComponent(
                          `Hello ${selectedOrderDetails.order.customer.name}, your assignment order ${selectedOrderDetails.order.order_code} (${selectedOrderDetails.order.subject}) is currently ${STATUS_CONFIG[selectedOrderDetails.order.status]?.label || selectedOrderDetails.order.status}. You can track live progress and submit payment updates here: ${typeof window !== 'undefined' ? window.location.origin : ''}/track?token=${selectedOrderDetails.order.tracking_token}`
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-1.5 text-xs font-bold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 flex items-center gap-1 transition"
                      >
                        <span>💬</span> WhatsApp Tracking Link
                      </a>
                    )}

                    <button
                      type="button"
                      disabled={isRegeneratingToken}
                      onClick={() => handleRegenerateToken(selectedOrderDetails.order.id)}
                      className="px-2.5 py-1.5 text-xs font-medium rounded-lg text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 ml-auto transition disabled:opacity-50"
                      title="Revoke the existing token and generate a new 256-bit link"
                    >
                      {isRegeneratingToken ? 'Regenerating...' : '🔄 Revoke & Regenerate'}
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex items-center justify-between">
                  <p className="text-xs text-amber-700 italic">No tracking token assigned to this order.</p>
                  <button
                    type="button"
                    disabled={isRegeneratingToken}
                    onClick={() => handleRegenerateToken(selectedOrderDetails.order.id)}
                    className="px-3 py-1 text-xs font-bold rounded bg-blue-600 text-white hover:bg-blue-700 transition"
                  >
                    Generate Tracking Link
                  </button>
                </div>
              )}
            </div>

            {/* Financial Ledger Details */}
            <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm space-y-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                Financial Breakdown
              </span>
              <div className="grid grid-cols-3 gap-2 text-xs pt-1">
                <div>
                  <span className="text-gray-500">Customer Total:</span>
                  <p className="font-bold text-gray-900 text-sm">
                    {formatPaise(selectedOrderDetails.order.customer_total)}
                  </p>
                </div>
                <div>
                  <span className="text-gray-500">Writer Total:</span>
                  <p className="font-bold text-purple-900 text-sm">
                    {formatPaise(selectedOrderDetails.order.writer_total)}
                  </p>
                </div>
                <div>
                  <span className="text-gray-500">Gross Margin:</span>
                  <p className="font-bold text-emerald-900 text-sm">
                    {formatPaise(selectedOrderDetails.order.gross_commission)}
                  </p>
                </div>
              </div>
            </div>

            {/* Customer Payments & Claim History */}
            {(() => {
              const breakdown = computeOrderPaymentBreakdown(
                selectedOrderDetails.order.customer_total,
                selectedOrderDetails.payments,
                settings?.advancePercentage || 50,
                selectedOrderDetails.order.status
              )

              return (
                <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm space-y-3">
                  <div className="flex items-center justify-between border-b pb-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-gray-500">
                        Customer Payments & Advance Gating
                      </span>
                      <p className="text-xs font-semibold text-gray-900 mt-0.5">
                        {breakdown.isAdvanceConfirmed ? (
                          <span className="text-emerald-700 flex items-center gap-1 font-bold">
                            <span>✓</span> Advance Requirement Satisfied ({formatPaise(breakdown.requiredAdvancePaise)})
                          </span>
                        ) : (
                          <span className="text-amber-800 flex items-center gap-1 font-bold">
                            <span>🔒</span> Advance Required: {formatPaise(breakdown.outstandingAdvancePaise)} outstanding
                          </span>
                        )}
                      </p>
                    </div>
                    <button
                      onClick={() => openRecordPaymentModal(selectedOrderDetails.order)}
                      className="px-2.5 py-1 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg flex items-center gap-1 transition-colors"
                    >
                      <span>+</span>
                      <span>Record Payment</span>
                    </button>
                  </div>

                  {/* Payment Metrics Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-gray-50 p-2.5 rounded-lg border border-gray-100">
                    <div>
                      <span className="text-[10px] text-gray-500">Invoice Total</span>
                      <p className="font-bold text-gray-900">{formatPaise(breakdown.customerTotalPaise)}</p>
                    </div>
                    <div>
                      <span className="text-[10px] text-emerald-700">Confirmed Paid</span>
                      <p className="font-bold text-emerald-700">{formatPaise(breakdown.confirmedPaidPaise)}</p>
                    </div>
                    <div>
                      <span className="text-[10px] text-amber-700">Unverified Claims</span>
                      <p className="font-bold text-amber-700">{formatPaise(breakdown.claimedPendingPaise)}</p>
                    </div>
                    <div>
                      <span className="text-[10px] text-gray-600">Remaining Balance</span>
                      <p className="font-bold text-gray-900">{formatPaise(breakdown.outstandingBalancePaise)}</p>
                    </div>
                  </div>

                  {/* Payment Claims List */}
                  <div>
                    <h5 className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-2">
                      Payment Claims ({selectedOrderDetails.payments.length})
                    </h5>
                    {selectedOrderDetails.payments.length === 0 ? (
                      <div className="text-center py-4 bg-gray-50 rounded-lg border border-dashed border-gray-200">
                        <p className="text-xs text-gray-500">No payment claims recorded yet.</p>
                        <button
                          onClick={() => openRecordPaymentModal(selectedOrderDetails.order)}
                          className="mt-1.5 text-xs text-emerald-700 font-bold underline hover:text-emerald-800"
                        >
                          Record customer advance payment claim →
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {selectedOrderDetails.payments.map((p) => {
                          const isConfirmed = p.status === 'confirmed'
                          const isClaimed = p.status === 'claimed'
                          const isRejected = p.status === 'rejected'

                          return (
                            <div
                              key={p.id}
                              className={`p-2.5 rounded-lg border text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
                                isConfirmed
                                  ? 'bg-emerald-50/50 border-emerald-200'
                                  : isClaimed
                                  ? 'bg-amber-50/60 border-amber-200'
                                  : 'bg-red-50/50 border-red-200'
                              }`}
                            >
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-sm text-gray-900">
                                    {formatPaise(p.amount)}
                                  </span>
                                  <span className="uppercase text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-gray-200 text-gray-700">
                                    {p.method}
                                  </span>
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                      isConfirmed
                                        ? 'bg-emerald-100 text-emerald-800'
                                        : isClaimed
                                        ? 'bg-amber-100 text-amber-900'
                                        : 'bg-red-100 text-red-800'
                                    }`}
                                  >
                                    {isConfirmed
                                      ? '✓ Verified'
                                      : isClaimed
                                      ? '⏳ Unverified Claim'
                                      : '✕ Rejected'}
                                  </span>
                                </div>
                                <div className="text-[11px] text-gray-500 mt-1 flex flex-wrap gap-x-3">
                                  <span>
                                    Ref: <strong>{p.transaction_reference || 'N/A'}</strong>
                                  </span>
                                  <span>
                                    {new Date(p.created_at).toLocaleString('en-IN', {
                                      day: 'numeric',
                                      month: 'short',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                  </span>
                                </div>
                                {p.notes && (
                                  <p className="text-[11px] text-gray-600 mt-0.5 italic">
                                    &ldquo;{p.notes}&rdquo;
                                  </p>
                                )}
                              </div>

                              {isClaimed && (
                                <div className="flex items-center gap-1.5 self-end sm:self-center">
                                  <button
                                    onClick={() => handleVerifyDrawerPayment(p.id)}
                                    disabled={isPending}
                                    className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] rounded shadow-sm disabled:opacity-50"
                                  >
                                    Verify
                                  </button>
                                  <button
                                    onClick={() => handleRejectDrawerPayment(p.id)}
                                    disabled={isPending}
                                    className="px-2 py-1 bg-white hover:bg-red-50 text-red-700 border border-red-300 font-medium text-[11px] rounded disabled:opacity-50"
                                  >
                                    Reject
                                  </button>
                                </div>
                              )}
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )
            })()}

            {/* Attached Files & Submissions */}
            <div className="border border-gray-200 rounded-xl p-4 bg-white">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700">
                    Attached Files & Submissions
                  </h4>
                  <p className="text-[11px] text-gray-500">
                    Instructions, guidelines, student reference scans, writer drafts & QC submissions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAttachFileModal(true)}
                  className="px-2.5 py-1 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg flex items-center gap-1 transition-colors"
                >
                  <span>+</span>
                  <span>Attach File</span>
                </button>
              </div>

              {(!selectedOrderDetails.files || selectedOrderDetails.files.length === 0) ? (
                <div className="text-center py-4 bg-gray-50 rounded-lg border border-dashed border-gray-200">
                  <p className="text-xs text-gray-500">No files attached to this order yet.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedOrderDetails.files.map((file) => (
                    <div
                      key={file.id}
                      className="p-2.5 rounded-lg border border-gray-100 bg-gray-50/70 flex items-center justify-between text-xs hover:border-gray-200 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-lg">📄</span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-gray-900 truncate">
                              {file.file_name}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                                file.file_type === 'submission'
                                  ? 'bg-purple-100 text-purple-800'
                                  : file.file_type === 'instruction'
                                  ? 'bg-blue-100 text-blue-800'
                                  : file.file_type === 'quality_check'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-gray-200 text-gray-800'
                              }`}
                            >
                              {file.file_type}
                            </span>
                          </div>
                          <div className="text-[11px] text-gray-400 mt-0.5">
                            Uploaded by {file.uploader?.full_name || 'Staff'} •{' '}
                            {new Date(file.created_at).toLocaleDateString('en-IN')}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDeleteFile(file.id)}
                          disabled={isPending}
                          className="text-[11px] text-red-600 hover:text-red-800 p-1"
                          title="Delete file"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Status History Timeline */}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-gray-600 mb-3">
                Lifecycle & Status History
              </h4>
              <div className="space-y-3 relative pl-4 border-l-2 border-gray-200">
                {selectedOrderDetails.history.length === 0 ? (
                  <p className="text-xs text-gray-400">No status changes logged yet.</p>
                ) : (
                  selectedOrderDetails.history.map((h) => (
                    <div key={h.id} className="relative">
                      <div className="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-gray-900" />
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-gray-900 capitalize">
                          {h.new_status.replace(/_/g, ' ')}
                        </span>
                        <span className="text-[10px] text-gray-400">
                          {new Date(h.created_at).toLocaleString('en-IN')}
                        </span>
                      </div>
                      {h.note && (
                        <p className="text-xs text-gray-600 mt-0.5 bg-gray-50 p-2 rounded border border-gray-100">
                          {h.note}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: Post-Creation Confirmation & External Payment Step */}
      {/* ========================================================================= */}
      {createdOrderSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <span className="text-xl">
                  {createdOrderStep === 'confirm' ? '🎉' : '💳'}
                </span>
                <div>
                  <h2 className="text-base font-bold text-gray-900">
                    {createdOrderStep === 'confirm'
                      ? 'Order Created Successfully'
                      : 'Advance Payment & Instructions'}
                  </h2>
                  <p className="text-xs text-gray-500 font-mono">
                    {createdOrderSummary.order_code} • {createdOrderSummary.subject}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setCreatedOrderSummary(null)}
                className="text-gray-400 hover:text-gray-600 text-lg"
              >
                ✕
              </button>
            </div>

            {createdOrderStep === 'confirm' ? (
              <div className="space-y-4">
                {/* Confirmation Details Box */}
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-emerald-900 font-bold uppercase tracking-wider text-[11px]">
                      Order Details Confirmed
                    </span>
                    <span className="bg-yellow-100 text-yellow-900 font-bold px-2 py-0.5 rounded-full border border-yellow-300 text-[10px]">
                      Awaiting Advance
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs pt-1 text-emerald-950">
                    <div>
                      <span className="text-emerald-700">Customer:</span>
                      <p className="font-semibold">{createdOrderSummary.customer?.name}</p>
                      <p className="text-[11px] text-emerald-800">{createdOrderSummary.customer?.phone}</p>
                    </div>
                    <div>
                      <span className="text-emerald-700">Scope:</span>
                      <p className="font-semibold">{createdOrderSummary.page_count} Pages</p>
                      <p className="text-[11px] text-emerald-800">
                        @ ₹{createdOrderSummary.customer_rate_per_page / 100}/pg
                      </p>
                    </div>
                  </div>

                  <div className="border-t border-emerald-200 pt-2 grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-emerald-700">Total Invoice Amount:</span>
                      <p className="text-base font-extrabold text-emerald-950">
                        {formatPaise(createdOrderSummary.customer_total)}
                      </p>
                    </div>
                    <div>
                      <span className="text-emerald-700">
                        Required Advance ({settings?.advancePercentage || 50}%):
                      </span>
                      <p className="text-base font-extrabold text-amber-900">
                        {formatPaise(
                          Math.round(
                            createdOrderSummary.customer_total *
                              ((settings?.advancePercentage || 50) / 100)
                          )
                        )}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 space-y-1">
                  <p className="font-bold flex items-center gap-1">
                    <span>🔒</span>
                    <span>Allocation Gating Active</span>
                  </p>
                  <p className="text-amber-800 leading-relaxed text-[11px]">
                    This order is placed in <strong>&ldquo;Awaiting Advance&rdquo;</strong> status.
                    Freelance writer allocation remains locked until the advance payment is received and confirmed by a manager.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t">
                  <button
                    type="button"
                    onClick={() => setCreatedOrderSummary(null)}
                    className="px-4 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50"
                  >
                    Close & Do Later
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreatedOrderStep('payment')}
                    className="px-5 py-2 bg-gray-900 text-white rounded-lg text-xs font-bold hover:bg-gray-800 flex items-center gap-1.5"
                  >
                    <span>Proceed to Payment</span>
                    <span>→</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Payment Step */}
                {(() => {
                  const advancePercent = settings?.advancePercentage || 50
                  const advancePaise = Math.round(
                    (createdOrderSummary.customer_total * advancePercent) / 100
                  )
                  const advanceRs = (advancePaise / 100).toLocaleString('en-IN')
                  const totalRs = (createdOrderSummary.customer_total / 100).toLocaleString('en-IN')
                  const hasUpi = Boolean(settings?.managerUpi?.upi_id?.trim())

                  const waText = encodeURIComponent(
                    `Hello ${createdOrderSummary.customer?.name || 'Student'},\n\nYour assignment order ${createdOrderSummary.order_code} (${createdOrderSummary.subject}) has been registered!\n\nInvoice Total: ₹${totalRs}\nAdvance Due (${advancePercent}%): ₹${advanceRs}\n\n${
                      hasUpi
                        ? `Please transfer the ₹${advanceRs} advance via UPI to:\nUPI ID: ${settings?.managerUpi.upi_id}\nPayee Name: ${settings?.managerUpi.payee_name || 'Operations Manager'}\n\n`
                        : 'Please contact the manager for payment instructions.\n\n'
                    }Once transferred, kindly reply with your UTR / transaction reference number so we can verify and begin writing immediately.`
                  )

                  return (
                    <div className="space-y-3">
                      {/* Amounts Display */}
                      <div className="grid grid-cols-3 gap-2 bg-gray-50 p-3 rounded-xl border border-gray-200 text-xs">
                        <div>
                          <span className="text-[10px] text-gray-500">Invoice Total</span>
                          <p className="font-bold text-gray-900 text-sm">
                            {formatPaise(createdOrderSummary.customer_total)}
                          </p>
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-500">Advance Rate</span>
                          <p className="font-bold text-blue-700 text-sm">{advancePercent}%</p>
                        </div>
                        <div>
                          <span className="text-[10px] text-amber-800">Advance Due</span>
                          <p className="font-extrabold text-amber-900 text-sm">
                            {formatPaise(advancePaise)}
                          </p>
                        </div>
                      </div>

                      {/* External UPI Disclaimer */}
                      <div className="text-[11px] text-gray-500 bg-blue-50/60 border border-blue-200 p-2.5 rounded-lg">
                        ℹ️ <strong>External Payment:</strong> The student pays externally to the manager&apos;s UPI account. Assignment Helper OS does not process online payments directly.
                      </div>

                      {/* UPI Configuration Box */}
                      {hasUpi ? (
                        <div className="bg-purple-50/70 border border-purple-200 rounded-xl p-3.5 space-y-2 text-xs">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-purple-900">
                            Manager UPI Payment Details
                          </span>
                          <div className="flex items-center justify-between bg-white p-2.5 rounded-lg border border-purple-200">
                            <div>
                              <p className="font-mono font-bold text-sm text-purple-950">
                                {settings?.managerUpi.upi_id}
                              </p>
                              <p className="text-[11px] text-purple-800">
                                Payee: {settings?.managerUpi.payee_name || 'Operations Manager'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopyUpiId(settings!.managerUpi.upi_id)}
                              className="px-3 py-1.5 bg-purple-100 hover:bg-purple-200 text-purple-900 font-bold text-xs rounded-lg transition-colors"
                            >
                              {copiedUpi ? '✓ Copied!' : 'Copy UPI ID'}
                            </button>
                          </div>
                          {settings?.managerUpi.qr_code_url && (
                            <div className="text-center pt-1">
                              <img
                                src={settings.managerUpi.qr_code_url}
                                alt="UPI QR Code"
                                className="w-28 h-28 mx-auto rounded-lg border border-purple-200 shadow-sm"
                              />
                              <p className="text-[10px] text-purple-700 mt-1">Scan to pay with any UPI app</p>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900 space-y-1">
                          <p className="font-bold flex items-center gap-1">
                            <span>⚠️</span>
                            <span>UPI Details Not Configured</span>
                          </p>
                          <p className="text-[11px] text-amber-800">
                            No manager UPI ID is configured in Settings. Please configure it in{' '}
                            <Link href="/admin/settings" className="font-bold underline">
                              Settings
                            </Link>{' '}
                            or provide direct bank/cash instructions to the customer.
                          </p>
                        </div>
                      )}

                      {/* WhatsApp Shortcut */}
                      {createdOrderSummary.customer?.phone && (
                        <a
                          href={`https://wa.me/${createdOrderSummary.customer.phone.replace(/\D/g, '')}?text=${waText}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-sm transition-colors"
                        >
                          <span>💬</span>
                          <span>Send Payment Request via WhatsApp</span>
                        </a>
                      )}

                      <div className="flex items-center justify-between pt-2 border-t">
                        <button
                          type="button"
                          onClick={() => setCreatedOrderStep('confirm')}
                          className="text-xs text-gray-500 hover:text-gray-700 font-medium"
                        >
                          ← Back
                        </button>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setCreatedOrderSummary(null)}
                            className="px-3.5 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50"
                          >
                            Done
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const ord = createdOrderSummary
                              setCreatedOrderSummary(null)
                              openRecordPaymentModal(ord)
                            }}
                            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold shadow-sm flex items-center gap-1"
                          >
                            <span>💳</span>
                            <span>Record Payment</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })()}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: Record Payment Claim directly for Order */}
      {/* ========================================================================= */}
      {recordPaymentOrder && (() => {
        const breakdown = computeOrderPaymentBreakdown(
          recordPaymentOrder.customer_total,
          recordPaymentOrder.customer_payments,
          settings?.advancePercentage || 50,
          recordPaymentOrder.status
        )

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b pb-3">
                <div>
                  <h2 className="text-base font-bold text-gray-900">Record Payment Claim</h2>
                  <p className="text-xs text-gray-500 font-mono">
                    {recordPaymentOrder.order_code} • {recordPaymentOrder.customer?.name}
                  </p>
                </div>
                <button
                  onClick={() => setRecordPaymentOrder(null)}
                  className="text-gray-400 hover:text-gray-600 text-lg"
                >
                  ✕
                </button>
              </div>

              {/* Financial Status Context */}
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-950 space-y-1">
                <div className="flex justify-between font-bold">
                  <span>Order Total:</span>
                  <span>{formatPaise(recordPaymentOrder.customer_total)}</span>
                </div>
                <div className="flex justify-between text-blue-700">
                  <span>Confirmed Paid:</span>
                  <span className="font-bold text-emerald-700">{formatPaise(breakdown.confirmedPaidPaise)}</span>
                </div>
                {breakdown.claimedPendingPaise > 0 && (
                  <div className="flex justify-between text-amber-700">
                    <span>Unverified Claims:</span>
                    <span className="font-semibold">{formatPaise(breakdown.claimedPendingPaise)}</span>
                  </div>
                )}
                <div className="flex justify-between text-blue-900 border-t border-blue-200 pt-1 font-semibold">
                  <span>Outstanding Advance (50%):</span>
                  <span className="text-amber-900 font-bold">{formatPaise(breakdown.outstandingAdvancePaise)}</span>
                </div>
                <div className="flex justify-between text-blue-950 font-bold">
                  <span>Remaining Balance:</span>
                  <span>{formatPaise(breakdown.outstandingBalancePaise)}</span>
                </div>
              </div>

              <form onSubmit={handleRecordPaymentSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Payment Amount (₹) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={payAmountRs}
                    onChange={(e) => setPayAmountRs(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                    required
                  />
                  <p className="text-[10px] text-gray-500 mt-1">
                    Prefilled with outstanding amount (₹{payAmountRs}). You may enter any partial amount (e.g. ₹200, ₹400).
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Payment Method *
                  </label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs bg-white text-gray-900"
                    required
                  >
                    <option value="upi">UPI (GPay / PhonePe / Paytm / BHIM)</option>
                    <option value="cash">Cash / In-Person</option>
                    <option value="bank_transfer">Bank Transfer (IMPS / NEFT)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Transaction Reference / UTR Number
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 423984729384"
                    value={payUtr}
                    onChange={(e) => setPayUtr(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs font-mono"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">
                    Notes / Remarks
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 1st instalment paid via PhonePe"
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs"
                  />
                </div>

                {/* Important Disclaimer */}
                <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-lg text-[11px] text-amber-900 leading-relaxed">
                  ⚠️ <strong>Unverified Claim:</strong> Submitting this creates an unverified claim. The money is <strong>not</strong> treated as received cash, and writer allocation remains locked until verified by the manager in the Payments Ledger.
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t">
                  <button
                    type="button"
                    onClick={() => setRecordPaymentOrder(null)}
                    className="px-4 py-2 border border-gray-300 rounded-lg text-xs text-gray-700 hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-xs font-bold disabled:opacity-50"
                  >
                    {isPending ? 'Recording...' : 'Submit Payment Claim'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )
      })()}

      {/* Attach File Modal */}
      {showAttachFileModal && selectedOrderDetails && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl border border-gray-200 shadow-xl max-w-md w-full p-6">
            <h3 className="text-base font-bold text-gray-900 mb-1">
              Attach File to {selectedOrderDetails.order.order_code}
            </h3>
            <p className="text-xs text-gray-500 mb-4">
              Add reference materials, handwritten scans, or instructions.
            </p>

            <form onSubmit={handleAttachFile} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-1">
                  File Category / Stage
                </label>
                <select
                  value={newFileType}
                  onChange={(e) => setNewFileType(e.target.value as OrderFileType)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500"
                >
                  <option value="instruction">Instruction (Guidelines & Prompts)</option>
                  <option value="reference">Reference (Question Paper / Syllabus)</option>
                  <option value="submission">Submission (Writer Draft Pages)</option>
                  <option value="quality_check">Quality Check (Manager Verified Scan)</option>
                  <option value="delivery">Delivery (Final Handover Receipt / Package)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-1">
                  File Name
                </label>
                <input
                  type="text"
                  required
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  placeholder="e.g. thermodynamics_manual_pg1_20.pdf"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-700 mb-1">
                  Storage Path / URL <span className="text-gray-400 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={newStoragePath}
                  onChange={(e) => setNewStoragePath(e.target.value)}
                  placeholder="Leave blank for automatic storage location"
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex gap-2 justify-end pt-3">
                <button
                  type="button"
                  onClick={() => setShowAttachFileModal(false)}
                  disabled={isPending}
                  className="py-2 px-3 border border-gray-300 text-gray-700 hover:bg-gray-50 rounded-lg text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="py-2 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold shadow-sm"
                >
                  {isPending ? 'Attaching...' : 'Attach File'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: Delivery Action (Delivered or Reschedule) */}
      {/* ========================================================================= */}
      {showDeliveryActionModal && selectedOrderDetails && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div className="flex items-center gap-2">
                <span className="text-xl">
                  {showDeliveryActionModal === 'deliver' ? '🛵' : '⚠️'}
                </span>
                <div>
                  <h3 className="text-base font-bold text-gray-900">
                    {showDeliveryActionModal === 'deliver'
                      ? 'Confirm Delivery Handover'
                      : 'Reschedule Delivery Attempt'}
                  </h3>
                  <p className="text-xs text-gray-500 font-mono">
                    {selectedOrderDetails.order.order_code} • {selectedOrderDetails.order.customer?.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDeliveryActionModal(null)}
                className="text-gray-400 hover:text-gray-600 text-lg"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
                <span className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                  Destination & Method
                </span>
                <p className="font-semibold text-slate-900 capitalize">
                  {(selectedOrderDetails.order.delivery_method || 'digital_only').replace(/_/g, ' ')}
                </p>
                {selectedOrderDetails.order.delivery_address && (
                  <p className="text-slate-700 mt-1 whitespace-pre-wrap">
                    {selectedOrderDetails.order.delivery_address}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  {showDeliveryActionModal === 'deliver'
                    ? 'Delivery Notes & Proof (e.g. Handed to student, recipient name, signature reference)'
                    : 'Rescheduling Reason (e.g. Student phone unreachable, room locked, requested postponement)'}
                </label>
                <textarea
                  rows={3}
                  required
                  value={deliveryActionNote}
                  onChange={(e) => setDeliveryActionNote(e.target.value)}
                  placeholder={
                    showDeliveryActionModal === 'deliver'
                      ? 'Handed to student personally at Pune campus; verified physical handwriting.'
                      : 'Student was writing an exam; called back and requested delivery at 5:00 PM.'
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex gap-2 justify-end pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setShowDeliveryActionModal(null)}
                  disabled={isPending}
                  className="px-3 py-2 border border-gray-300 text-gray-700 rounded-lg text-xs font-semibold hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isPending || !deliveryActionNote.trim()}
                  onClick={() => handleDeliveryActionSubmit(showDeliveryActionModal)}
                  className={`px-4 py-2 text-white font-bold text-xs rounded-lg shadow-sm disabled:opacity-50 ${
                    showDeliveryActionModal === 'deliver'
                      ? 'bg-emerald-600 hover:bg-emerald-700'
                      : 'bg-amber-600 hover:bg-amber-700'
                  }`}
                >
                  {isPending
                    ? 'Updating...'
                    : showDeliveryActionModal === 'deliver'
                    ? 'Confirm Delivered'
                    : 'Record Reschedule'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
