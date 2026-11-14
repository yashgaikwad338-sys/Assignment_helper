/**
// Phase 2 Financial integrity helpers
// All money is stored as INTEGER PAISE in the database (1 INR = 100 Paise).
// Float arithmetic for monetary values is strictly forbidden.
*/

export function rupeesToPaise(rupees: number | string): number {
  const numeric = typeof rupees === 'string' ? parseFloat(rupees) : rupees
  if (isNaN(numeric)) return 0
  return Math.round(numeric * 100)
}

export function paiseToRupees(paise: number): number {
  return (paise || 0) / 100
}

export function formatPaise(paise: number): string {
  const rupees = (paise || 0) / 100
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(rupees)
}

export function formatPaiseExact(paise: number): string {
  const rupees = (paise || 0) / 100
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees)
}

export function calculateCustomerTotal(pageCount: number, customerRatePerPagePaise: number): number {
  if (pageCount <= 0 || customerRatePerPagePaise <= 0) return 0
  return Math.round(pageCount * customerRatePerPagePaise)
}

export function calculateWriterTotal(pageCount: number, writerRatePerPagePaise: number): number {
  if (pageCount <= 0 || writerRatePerPagePaise <= 0) return 0
  return Math.round(pageCount * writerRatePerPagePaise)
}

export function calculateGrossCommission(customerTotalPaise: number, writerTotalPaise: number): number {
  return customerTotalPaise - writerTotalPaise
}

export function calculateAdvanceRequired(customerTotalPaise: number, advancePercentage = 50): number {
  return Math.round((customerTotalPaise * advancePercentage) / 100)
}

export function calculateMarginPercentage(customerTotalPaise: number, grossCommissionPaise: number): number {
  if (customerTotalPaise <= 0) return 0
  return Math.round((grossCommissionPaise / customerTotalPaise) * 100)
}

