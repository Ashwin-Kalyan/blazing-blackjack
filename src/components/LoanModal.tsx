import { useState } from 'react'
import type { BlackjackApi } from '../hooks/useBlackjack'
import {
  PAYDAY_APR,
  PAYDAY_FEE_PER_100,
  PAYDAY_MAX,
  PAYDAY_MIN,
  PAYDAY_TERM_DAYS,
  PAYDAY_TERM_MINUTES,
  formatLoanAmount,
  formatLoanCountdown,
} from '../game/paydayLoan'
import './LoanModal.css'

interface LoanModalProps {
  view: 'offer' | 'balance' | null
  loan: BlackjackApi['loan']
  canTransact: boolean
  onClose: () => void
  onBorrow: (amount: number) => void
  onRepay: () => void
}

const PRESETS = [100, 200, 300, 500]

export function LoanModal({ view, loan, canTransact, onClose, onBorrow, onRepay }: LoanModalProps) {
  const [amount, setAmount] = useState(300)
  if (!view) return null

  const balanceView = view === 'balance'
  const amountCents = amount * 100
  const fullChargeCents = amount * PAYDAY_FEE_PER_100

  return (
    <div className="loan-scrim" onClick={onClose}>
      <div
        className="loan-card"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="loan-title"
      >
        <div className="loan-head">
          <h2 className="loan-title" id="loan-title">{balanceView ? 'Payday loan balance' : 'Payday loan'}</h2>
        </div>

        {balanceView ? (
          <>
            <dl className="loan-details">
              <div><dt>Principal remaining</dt><dd>{formatLoanAmount(loan.principalCents)}</dd></div>
              <div><dt>Unpaid interest accrued</dt><dd>{formatLoanAmount(loan.chargeCents)}</dd></div>
              <div className="loan-total"><dt>Payoff now</dt><dd>{formatLoanAmount(loan.payoffCents)}</dd></div>
            </dl>
            {loan.secondsUntilDue !== null && (
              <p className="loan-due">{formatLoanCountdown(loan.secondsUntilDue)}</p>
            )}
            <p className="loan-fine">
              Interest accrues on unpaid principal through the due date. Repayments cover accrued interest first.
            </p>
          </>
        ) : (
          <>
            <div className="loan-rate">
              <span className="loan-rate-num">{Math.round(PAYDAY_APR)}%</span>
              <span className="loan-rate-cap">APR · ${PAYDAY_FEE_PER_100} per $100</span>
            </div>

            <div className="loan-presets">
              {PRESETS.map((preset) => (
                <button
                  key={preset}
                  className={`loan-preset ${amount === preset ? 'active' : ''}`}
                  aria-pressed={amount === preset}
                  onClick={() => setAmount(preset)}
                >
                  ${preset.toLocaleString()}
                </button>
              ))}
            </div>

            <div className="loan-slider">
              <input
                type="range"
                min={PAYDAY_MIN}
                max={PAYDAY_MAX}
                step={50}
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                aria-label="Loan amount"
              />
              <span className="loan-amount">{formatLoanAmount(amountCents)}</span>
            </div>

            <dl className="loan-details">
              <div><dt>Full-term finance charge</dt><dd>{formatLoanAmount(fullChargeCents)}</dd></div>
              <div className="loan-total"><dt>Due at term end</dt><dd>{formatLoanAmount(amountCents + fullChargeCents)}</dd></div>
            </dl>
            <p className="loan-fine">
              {PAYDAY_TERM_DAYS} simulated days pass in {PAYDAY_TERM_MINUTES} real minutes. In this simulation, interest builds during the term, so paying early reduces the charge.{' '}
              <a href="https://www.consumerfinance.gov/ask-cfpb/what-are-the-costs-and-fees-for-a-payday-loan-en-1589/" target="_blank" rel="noreferrer">CFPB loan example</a>
            </p>
          </>
        )}

        <div className="loan-actions">
          <button className="loan-btn cancel" onClick={onClose}>
            {balanceView ? 'Close' : 'Cancel'}
          </button>
          <button
            className="loan-btn borrow"
            disabled={!canTransact || (balanceView && loan.repayableCents <= 0)}
            onClick={() => {
              if (balanceView) onRepay()
              else onBorrow(amount)
              onClose()
            }}
          >
            {balanceView ? `Repay ${formatLoanAmount(loan.repayableCents)}` : `Borrow ${formatLoanAmount(amountCents)}`}
          </button>
        </div>
      </div>
    </div>
  )
}
