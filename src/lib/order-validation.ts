/**
 * Order Validation and Business Workflow Engine
 *
 * Rules:
 * 1. Both Student Delivery Deadline and Internal Writer Buffer are mandatory.
 * 2. Internal Writer Buffer must be strictly earlier than Student Delivery Deadline.
 * 3. Dates must be parseable, valid timestamps.
 * 4. An order in "Awaiting Advance" status cannot be allocated to a writer until
 *    the stipulated advance payment is confirmed.
 */

export interface DateValidationResult {
  isValid: boolean
  errors: {
    customerDeadline?: string
    internalDeadline?: string
    general?: string
  }
}

export function validateOrderDeadlines(
  customerDeadline?: string | null,
  internalDeadline?: string | null
): DateValidationResult {
  const errors: {
    customerDeadline?: string
    internalDeadline?: string
    general?: string
  } = {}

  const hasCust = customerDeadline && customerDeadline.trim().length > 0
  const hasInt = internalDeadline && internalDeadline.trim().length > 0

  if (!hasCust) {
    errors.customerDeadline = 'Student Delivery Deadline is required.'
  }

  if (!hasInt) {
    errors.internalDeadline = 'Internal Writer Buffer deadline is required.'
  }

  if (!hasCust || !hasInt) {
    errors.general = 'Both Student Delivery Deadline and Internal Writer Buffer deadline are required.'
    return { isValid: false, errors }
  }

  const custTime = new Date(customerDeadline!).getTime()
  const intTime = new Date(internalDeadline!).getTime()

  if (isNaN(custTime)) {
    errors.customerDeadline = 'Please enter a valid student delivery date and time.'
  }

  if (isNaN(intTime)) {
    errors.internalDeadline = 'Please enter a valid internal writer buffer date and time.'
  }

  if (isNaN(custTime) || isNaN(intTime)) {
    errors.general = 'Invalid date format provided.'
    return { isValid: false, errors }
  }

  if (intTime >= custTime) {
    const errorMsg = 'Internal writer buffer deadline must be earlier than the student delivery deadline.'
    errors.internalDeadline = errorMsg
    errors.general = errorMsg
    return { isValid: false, errors }
  }

  return { isValid: true, errors: {} }
}

export interface AllocationEligibilityResult {
  canAllocate: boolean
  reason?: string
  requiredAdvancePaise: number
  confirmedPaymentsPaise: number
  pendingAdvancePaise: number
}

export function checkAllocationEligibility(
  orderStatus: string,
  customerTotalPaise: number,
  confirmedPaymentsPaise: number,
  advancePercentage = 50
): AllocationEligibilityResult {
  const requiredAdvancePaise = Math.round((customerTotalPaise * advancePercentage) / 100)
  const pendingAdvancePaise = Math.max(0, requiredAdvancePaise - confirmedPaymentsPaise)

  if (orderStatus === 'cancelled') {
    return {
      canAllocate: false,
      reason: 'Allocation blocked: Order has been cancelled.',
      requiredAdvancePaise,
      confirmedPaymentsPaise,
      pendingAdvancePaise,
    }
  }

  if (orderStatus === 'completed') {
    return {
      canAllocate: false,
      reason: 'Allocation blocked: Order is already completed.',
      requiredAdvancePaise,
      confirmedPaymentsPaise,
      pendingAdvancePaise,
    }
  }

  // Both awaiting_advance and ready_to_allocate require confirmed advance payments!
  if (confirmedPaymentsPaise < requiredAdvancePaise) {
    const requiredRs = (requiredAdvancePaise / 100).toLocaleString('en-IN')
    const confirmedRs = (confirmedPaymentsPaise / 100).toLocaleString('en-IN')
    const pendingRs = (pendingAdvancePaise / 100).toLocaleString('en-IN')

    if (orderStatus === 'awaiting_advance') {
      return {
        canAllocate: false,
        reason: `Allocation blocked: Order is in "Awaiting Advance" status. The stipulated ${advancePercentage}% advance payment of ₹${requiredRs} must be confirmed before writer allocation (Confirmed: ₹${confirmedRs}, Pending: ₹${pendingRs}).`,
        requiredAdvancePaise,
        confirmedPaymentsPaise,
        pendingAdvancePaise,
      }
    }

    return {
      canAllocate: false,
      reason: `Allocation blocked: Order is in "${orderStatus}" status, but confirmed advance payment (₹${confirmedRs}) does not meet the required ${advancePercentage}% advance of ₹${requiredRs} (Pending: ₹${pendingRs}).`,
      requiredAdvancePaise,
      confirmedPaymentsPaise,
      pendingAdvancePaise,
    }
  }

  return {
    canAllocate: true,
    requiredAdvancePaise,
    confirmedPaymentsPaise,
    pendingAdvancePaise: 0,
  }
}

export interface OrderPaymentBreakdown {
  customerTotalPaise: number
  advancePercentage: number
  requiredAdvancePaise: number
  confirmedPaidPaise: number
  claimedPendingPaise: number
  outstandingAdvancePaise: number
  outstandingBalancePaise: number
  suggestedPaymentPaise: number
  isAdvanceConfirmed: boolean
  isFullyPaid: boolean
}

export function computeOrderPaymentBreakdown(
  customerTotalPaise: number,
  payments?: { amount: number; status: string }[] | null,
  advancePercentage = 50,
  orderStatus?: string
): OrderPaymentBreakdown {
  const confirmedPaidPaise = (payments || [])
    .filter((p) => p.status === 'confirmed')
    .reduce((sum, p) => sum + (p.amount || 0), 0)

  const claimedPendingPaise = (payments || [])
    .filter((p) => p.status === 'claimed')
    .reduce((sum, p) => sum + (p.amount || 0), 0)

  const requiredAdvancePaise = Math.round((customerTotalPaise * advancePercentage) / 100)
  const outstandingAdvancePaise = Math.max(0, requiredAdvancePaise - confirmedPaidPaise)
  const outstandingBalancePaise = Math.max(0, customerTotalPaise - confirmedPaidPaise)
  const isAdvanceConfirmed = confirmedPaidPaise >= requiredAdvancePaise
  const isFullyPaid = confirmedPaidPaise >= customerTotalPaise

  // If order is awaiting advance and advance has an outstanding balance, suggest the remaining advance
  // Otherwise, suggest the remaining total balance
  let suggestedPaymentPaise = 0
  if (orderStatus === 'awaiting_advance' && outstandingAdvancePaise > 0) {
    suggestedPaymentPaise = outstandingAdvancePaise
  } else {
    suggestedPaymentPaise = outstandingBalancePaise
  }

  return {
    customerTotalPaise,
    advancePercentage,
    requiredAdvancePaise,
    confirmedPaidPaise,
    claimedPendingPaise,
    outstandingAdvancePaise,
    outstandingBalancePaise,
    suggestedPaymentPaise,
    isAdvanceConfirmed,
    isFullyPaid,
  }
}

export interface ConfiguredAdvanceResult {
  success: boolean
  advancePercentage?: number
  error?: string
}

/**
 * Retrieves and validates the business advance percentage setting from the global settings table.
 *
 * Rules:
 * 1. Default to 50% only when the setting record is genuinely missing (null/undefined).
 * 2. Validate strictly using Number.isFinite() and ensure value is within [0, 100].
 * 3. Fail closed on database query errors or invalid/non-numeric configurations.
 */
export async function getConfiguredAdvancePercentage(supabase: any): Promise<ConfiguredAdvanceResult> {
  try {
    const query = supabase
      .from('settings')
      .select('value')
      .eq('key', 'advance_percentage')

    const { data, error } = typeof query.maybeSingle === 'function'
      ? await query.maybeSingle()
      : typeof query.single === 'function'
        ? await query.single()
        : await query

    if (error) {
      return {
        success: false,
        error: `Failed to fetch advance percentage setting: ${error.message || error}`,
      }
    }

    if (!data || data.value === null || data.value === undefined) {
      return {
        success: true,
        advancePercentage: 50,
      }
    }

    if (
      typeof data.value !== 'number' ||
      !Number.isFinite(data.value) ||
      data.value < 0 ||
      data.value > 100
    ) {
      return {
        success: false,
        error: `Invalid advance percentage in settings: expected a number between 0 and 100, found "${data.value}".`,
      }
    }

    return {
      success: true,
      advancePercentage: data.value,
    }
  } catch (err: any) {
    return {
      success: false,
      error: `Unexpected error reading advance percentage setting: ${err.message || err}`,
    }
  }
}


