export const PAYDAY_MIN = 100
export const PAYDAY_MAX = 500
export const PAYDAY_FEE_PER_100 = 15
export const PAYDAY_TERM_DAYS = 14
export const PAYDAY_TERM_MINUTES = 5
export const PAYDAY_APR = PAYDAY_FEE_PER_100 * 365 / PAYDAY_TERM_DAYS

const FEE_RATE = PAYDAY_FEE_PER_100 / 100
const TERM_MS = PAYDAY_TERM_MINUTES * 60_000
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

export interface PaydayLoan {
  principalCents: number
  unpaidChargeCents: number
  chargedThrough: number
  dueAt: number
}

export function openPaydayLoan(amount: number, now: number): PaydayLoan {
  return { principalCents: Math.round(amount * 100), unpaidChargeCents: 0, chargedThrough: now, dueAt: now + TERM_MS }
}

function accruedCharge(loan: PaydayLoan, now: number): number {
  const elapsed = Math.max(0, Math.min(now, loan.dueAt) - loan.chargedThrough)
  return loan.unpaidChargeCents + loan.principalCents * FEE_RATE * (elapsed / TERM_MS)
}

export function summarizePaydayLoans(loans: readonly PaydayLoan[], now: number) {
  let principalCents = 0
  let chargeCents = 0
  for (const loan of loans) {
    principalCents += loan.principalCents
    chargeCents += Math.floor(accruedCharge(loan, now))
  }
  return {
    principalCents,
    chargeCents,
    payoffCents: principalCents + chargeCents,
    secondsUntilDue: loans.length ? Math.max(0, Math.ceil((loans[0].dueAt - now) / 1000)) : null,
  }
}

export function repayPaydayLoans(loans: readonly PaydayLoan[], availableCents: number, now: number) {
  let remainingCents = availableCents
  let paidChargeCents = 0
  // Loans are in origination order. Pay each one's accrued charge before its principal.
  const remainingLoans = loans.flatMap((loan) => {
    if (remainingCents <= 0) return [loan]
    const charge = accruedCharge(loan, now)
    const chargePayment = Math.min(remainingCents, Math.floor(charge))
    remainingCents -= chargePayment
    paidChargeCents += chargePayment

    const principalPayment = Math.min(remainingCents, loan.principalCents)
    remainingCents -= principalPayment
    const principalCents = loan.principalCents - principalPayment
    if (principalCents === 0) return []

    return [{ ...loan, principalCents, unpaidChargeCents: charge - chargePayment, chargedThrough: now }]
  })
  return { remainingLoans, paidChargeCents, paidCents: availableCents - remainingCents }
}

export function formatLoanAmount(cents: number): string {
  return dollars.format(cents / 100)
}

export function formatLoanCountdown(seconds: number): string {
  if (seconds === 0) return 'Overdue'
  return `Due in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
