import { useEffect, useState } from 'react'
import { useBlackjack } from './hooks/useBlackjack'
import { formatLoanAmount, formatLoanCountdown } from './game/paydayLoan'
import { DEFAULT_RULES } from './game/payouts'
import { sideBetTotal } from './game/sideBets'
import { GameMenu } from './components/GameMenu'
import { Table } from './components/Table'
import { Controls } from './components/Controls'
import { Paytable } from './components/Paytable'
import { CheatSheet } from './components/CheatSheet'
import { History } from './components/History'
import { LoanModal } from './components/LoanModal'
import './App.css'

/** Header logo mark — a flaming 7 in Classic, a 2× badge in the other modes. */
function BrandMark({ showDouble }: { showDouble: boolean }) {
  if (showDouble) {
    return (
      <svg className="brand-mark" viewBox="0 0 44 44" aria-hidden>
        <defs>
          <linearGradient id="bmDbl" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffe39c" />
            <stop offset="0.5" stopColor="#ff8a3d" />
            <stop offset="1" stopColor="#ff2f23" />
          </linearGradient>
        </defs>
        <circle cx="22" cy="22" r="18" fill="none" stroke="url(#bmDbl)" strokeWidth="3" />
        <text
          x="22"
          y="30"
          textAnchor="middle"
          fontFamily="'Cinzel', serif"
          fontWeight="900"
          fontSize="20"
          fill="url(#bmDbl)"
        >
          2×
        </text>
      </svg>
    )
  }
  return (
    <svg className="brand-mark" viewBox="0 0 44 44" aria-hidden>
      <defs>
        <linearGradient id="bmFire" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe39c" />
          <stop offset="0.45" stopColor="#ff8a3d" />
          <stop offset="1" stopColor="#ff2f23" />
        </linearGradient>
      </defs>
      <path
        d="M22 2 C28 9 33 13 28 21 C34 19 36 27 30 35 C36 33 31 42 22 42 C13 42 8 33 14 35 C8 27 10 19 16 21 C11 13 16 9 22 2 Z"
        fill="url(#bmFire)"
      />
      <text
        x="22"
        y="31"
        textAnchor="middle"
        fontFamily="'Cinzel', serif"
        fontWeight="900"
        fontSize="20"
        fill="#3a1402"
      >
        7
      </text>
    </svg>
  )
}

export default function App() {
  const [settings, setSettings] = useState({
    numDecks: DEFAULT_RULES.numDecks,
    hitSoft17: DEFAULT_RULES.hitSoft17,
  })
  const [madnessDecks, setMadnessDecks] = useState(6)
  const api = useBlackjack(settings, madnessDecks)
  const [selectedChip, setSelectedChip] = useState(25)
  const [coachOn, setCoachOn] = useState(true)
  const [paytableOpen, setPaytableOpen] = useState(false)
  const [cheatOpen, setCheatOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [loanView, setLoanView] = useState<'offer' | 'balance' | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)

  const openPaytable = () => {
    setCheatOpen(false)
    setPaytableOpen(true)
  }
  const openCheat = () => {
    setPaytableOpen(false)
    setCheatOpen(true)
  }
  const openHistory = () => {
    setPaytableOpen(false)
    setCheatOpen(false)
    setHistoryOpen(true)
  }

  const { state, rules, actionPending, penetration, loan } = api
  const madness = rules.mode === 'doubleDownMadness'
  const freeBet = rules.mode === 'freeBet'

  useEffect(() => {
    if (!freeBet) return
    const previousTitle = document.title
    document.title = 'Free Bet Blackjack'
    return () => {
      document.title = previousTitle
    }
  }, [freeBet])

  const penetrationPct = Math.round(penetration * 100)
  const cardsLeft = Math.max(0, Math.round(rules.numDecks * 52 * (1 - penetration)))

  // Table rules can only change between rounds.
  const canEditRules = !actionPending && (state.phase === 'betting' || state.phase === 'roundOver')
  const toggleSoft17 = () =>
    canEditRules && !madness && setSettings((r) => ({ ...r, hitSoft17: !r.hitSoft17 }))
  const toggleDecks = () => {
    if (!canEditRules) return
    if (madness) setMadnessDecks((decks) => decks === 6 ? 8 : 6)
    else setSettings((r) => ({ ...r, numDecks: r.numDecks === 6 ? 4 : 6 }))
  }

  // During betting, chips placed on the felt are committed but not yet deducted
  // from bankroll (that happens at deal) — show what's actually left to wager.
  const committed = state.mainBet + sideBetTotal(state.sideBets)
  const availableChips =
    state.phase === 'betting' ? state.bankroll - committed : state.bankroll

  // Net proceeds = realized gambling P&L minus interest charged on any loans.
  const net = state.sessionNet - (state.paidLoanChargeCents + loan.chargeCents) / 100
  const netRounded = Math.round(net)
  const netTone = netRounded > 0 ? 'up' : netRounded < 0 ? 'down' : 'flat'
  const netStr = `${netRounded > 0 ? '+' : netRounded < 0 ? '−' : ''}$${Math.abs(
    netRounded,
  ).toLocaleString()}`

  const loanDue = loan.secondsUntilDue === null ? null : formatLoanCountdown(loan.secondsUntilDue)

  const bankrollStr =
    availableChips < 0
      ? `−$${Math.abs(availableChips).toLocaleString()}`
      : `$${availableChips.toLocaleString()}`

  return (
    <div className="app">
      <div className="grain" aria-hidden />

      <header className="topbar">
        <div className="topbar-leading">
          <GameMenu mode={rules.mode} canSwitch={canEditRules} onSelect={api.selectMode} />
          <div className={`brand ${madness ? 'brand-madness' : ''}`}>
            <BrandMark showDouble={freeBet || madness} />
            <div className="brand-text">
              <h1>
                <span className="brand-blaze">{madness ? 'Double Down Madness' : freeBet ? 'Free Bet' : 'Blazing'}</span>
                <span className="brand-bj">Blackjack</span>
              </h1>
              <span className="brand-tag">
                {madness
                  ? 'Repeat doubles · Push 22'
                  : freeBet ? 'Free doubles & splits · Dealer 22 pushes' : 'TriLux · Fortune · Blazing 7s'}
              </span>
            </div>
          </div>
        </div>

        <div className="topbar-controls">
          <div
            className="shoe-meter"
            title={`${rules.numDecks}-deck shoe — ${penetrationPct}% dealt, ${cardsLeft} cards left. Reshuffles at the cut card.`}
            role="img"
            aria-label={`Shoe: ${cardsLeft} cards remaining of ${rules.numDecks} decks`}
          >
            <span className="shoe-label">CARDS LEFT</span>
            <span className="shoe-track">
              <span
                className="shoe-fill"
                style={{ width: `${100 - penetrationPct}%` }}
              />
            </span>
          </div>

          <div className="rule-pills">
            <button
              className="opt-pill"
              onClick={toggleDecks}
              disabled={!canEditRules}
              title="Click to change the number of decks in the shoe"
            >
              <span className="opt-cap">Decks</span>
              <span className="opt-val">{rules.numDecks}</span>
            </button>
            {madness ? (
              <div className="opt-pill fixed-rule">
                <span className="opt-cap">Dealer</span>
                <span className="opt-val">Hits soft 17</span>
              </div>
            ) : (
              <button
                className="opt-pill"
                onClick={toggleSoft17}
                disabled={!canEditRules}
                title="Click to switch the dealer's soft-17 rule"
              >
                <span className="opt-cap">Dealer</span>
                <span className="opt-val">{rules.hitSoft17 ? 'Hits soft 17' : 'Stands soft 17'}</span>
              </button>
            )}
          </div>

          <button
            className={`pill-toggle ${coachOn ? 'on' : ''}`}
            onClick={() => setCoachOn((v) => !v)}
            title="Toggle basic-strategy coaching"
            aria-pressed={coachOn}
          >
            Coach {coachOn ? 'On' : 'Off'}
          </button>

          <button className="pill-toggle" onClick={openCheat} aria-haspopup="dialog">
            Cheat Sheet
          </button>

          <button className="pill-toggle" onClick={openPaytable} aria-haspopup="dialog">
            Paytables
          </button>

          <button
            className="pill-toggle"
            type="button"
            onClick={openHistory}
            aria-haspopup="dialog"
            aria-controls="round-history"
          >
            History
          </button>

          {confirmReset ? (
            <span className="reset-confirm">
              <span className="reset-q">Reset game and history?</span>
              <button
                className="pill-toggle danger"
                disabled={actionPending}
                onClick={() => {
                  api.resetGame()
                  setConfirmReset(false)
                }}
              >
                Yes
              </button>
              <button className="pill-toggle" onClick={() => setConfirmReset(false)}>
                No
              </button>
            </span>
          ) : (
            <button
              className="pill-toggle"
              disabled={actionPending}
              onClick={() => setConfirmReset(true)}
              title="Reset balance, debt, net and round history"
            >
              Reset
            </button>
          )}

          {loanDue && (
            <button
              type="button"
              className="stat-readout debt-readout"
              onClick={() => setLoanView('balance')}
              title="View payday loan balance"
              aria-haspopup="dialog"
              aria-label={`View payday loan balance, ${formatLoanAmount(loan.payoffCents)} payoff, ${formatLoanAmount(loan.chargeCents)} interest, ${loanDue}`}
            >
              <span className="stat-label" aria-hidden>
                PAYDAY LOAN
              </span>
              <span className="stat-value debt-value" aria-hidden>
                {formatLoanAmount(loan.payoffCents)}
              </span>
              <span className="debt-detail" aria-hidden>{formatLoanAmount(loan.chargeCents)} interest · {loanDue}</span>
            </button>
          )}

          <div className="stat-readout" aria-label={`Net proceeds ${netStr}`}>
            <span className="stat-label" aria-hidden>NET</span>
            <span className={`stat-value net-${netTone}`} aria-hidden>{netStr}</span>
          </div>

          <div className="stat-readout" aria-label={`Bankroll ${bankrollStr}`}>
            <span className="stat-label" aria-hidden>BANKROLL</span>
            <span
              className={`stat-value bankroll-value ${availableChips < 0 ? 'net-down' : ''}`}
              aria-hidden
            >
              {bankrollStr}
            </span>
          </div>
        </div>
      </header>

      <main className="stage">
        <Table api={api} selectedChip={selectedChip} />
      </main>

      <footer className="dock">
        <Controls
          api={api}
          selectedChip={selectedChip}
          onSelectChip={setSelectedChip}
          coachOn={coachOn}
          onOpenLoan={() => setLoanView('offer')}
        />
      </footer>

      <Paytable open={paytableOpen} onClose={() => setPaytableOpen(false)} rules={rules} />
      <CheatSheet
        open={cheatOpen}
        onClose={() => setCheatOpen(false)}
        api={api}
      />
      <History open={historyOpen} onClose={() => setHistoryOpen(false)} rounds={api.history} />
      <LoanModal
        view={loanView}
        loan={loan}
        canTransact={canEditRules}
        onClose={() => setLoanView(null)}
        onBorrow={api.takeLoan}
        onRepay={api.repayLoan}
      />
    </div>
  )
}
