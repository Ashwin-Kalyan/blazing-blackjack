import { useEffect, useRef, useState } from 'react'
import type { Card, GameMode, HandOutcome, PlayerHand } from '../types'
import { handValue, type HandTotal } from '../game/handValue'
import type { RoundMove, RoundReceipt } from '../game/roundHistory'
import { PlayingCard } from './Card'
import './History.css'

const MODE_LABELS: Record<GameMode, string> = {
  classic: 'Blazing Blackjack',
  freeBet: 'Free Bet',
  doubleDownMadness: 'Double Down Madness',
}

const OUTCOME_LABELS: Record<HandOutcome, string> = {
  blackjack: 'Blackjack',
  win: 'Won',
  push: 'Push',
  lose: 'Lost',
  bust: 'Bust',
  surrender: 'Surrendered',
}

const currency = new Intl.NumberFormat(undefined, {
  style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 3,
})
const dateTime = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
})

function netTone(amount: number) {
  if (Math.abs(amount) < 0.0005) return 'net-flat'
  return amount > 0 ? 'net-up' : 'net-down'
}

function signedMoney(amount: number) {
  const tone = netTone(amount)
  const sign = tone === 'net-up' ? '+' : tone === 'net-down' ? '−' : ''
  return `${sign}${currency.format(Math.abs(amount))}`
}

function handName(hands: PlayerHand[], index: number) {
  return hands.length === 1 ? 'Your hand' : `Hand ${index + 1}`
}

function explainHand(hand: PlayerHand, total: number, dealer: HandTotal, mode: GameMode) {
  const stakeReturn = hand.bet > 0 ? ' Your wager was returned.' : ''
  switch (hand.outcome) {
    case 'blackjack': return 'Your first two cards made a natural blackjack.'
    case 'win': return dealer.total > 21
      ? `The dealer went over 21 with ${dealer.total}.`
      : `Your ${total} beat the dealer’s ${dealer.total}.`
    case 'lose': return dealer.blackjack
      ? 'The dealer had a natural blackjack.'
      : `The dealer’s ${dealer.total} beat your ${total}.`
    case 'bust': return `Your hand went over 21 with ${total}.`
    case 'push':
      if (dealer.blackjack) return 'Both you and the dealer had blackjack. Your wager was returned.'
      if (mode !== 'classic' && dealer.total === 22) return `Dealer 22 pushes in this game.${stakeReturn}`
      return `You tied the dealer at ${total}.${stakeReturn}`
    case 'surrender': return 'Surrender returned half of your wager.'
  }
}

function MiniCards({ cards }: { cards: Card[] }) {
  return (
    <div className="history-cards">
      {cards.map((card) => (
        <div key={card.id} role="img" aria-label={card.faceDown ? 'Face-down card' : `${card.rank} of ${card.suit}`}>
          <PlayingCard card={card} />
        </div>
      ))}
    </div>
  )
}

function Move({ move, hands }: { move: RoundMove; hands: PlayerHand[] }) {
  const name = (id: string) => handName(hands, hands.findIndex((hand) => hand.id === id))
  switch (move.type) {
    case 'deal':
      return (
        <>
          <strong>Deal</strong> <span>· {currency.format(move.wager)} main bet</span>
          <div className="history-opening">
            <div>Your cards <MiniCards cards={move.cards} /></div>
            <div>Dealer upcard <MiniCards cards={[move.dealerUp]} /></div>
          </div>
        </>
      )
    case 'insurance':
      return move.wager > 0
        ? <><strong>Took insurance</strong> <span>· {currency.format(move.wager)}</span></>
        : <strong>Declined insurance</strong>
    case 'stand':
      return <><strong>Stand</strong> <span>· {name(move.handId)}</span></>
    case 'split':
      return (
        <>
          <strong>{move.free ? 'Free Split' : 'Split'}</strong>
          <span> · {name(move.handId)} and {name(move.newHandId)} · {currency.format(move.wager)} {move.free ? 'free' : 'added'}</span>
          <MiniCards cards={move.cards} />
        </>
      )
    case 'double':
      return (
        <>
          <strong>{move.free ? 'Free Double' : 'Double'}</strong>
          <span> · {name(move.handId)} · {currency.format(move.wager)} {move.free ? 'free' : 'added'}</span>
          <MiniCards cards={[move.card]} />
        </>
      )
    case 'hit':
    case 'splitDraw':
      return (
        <>
          <strong>{move.type === 'hit' ? 'Hit' : 'Card dealt after split'}</strong> <span>· {name(move.handId)}</span>
          <MiniCards cards={[move.card]} />
        </>
      )
  }
}

function Receipt({ round }: { round: RoundReceipt }) {
  const dealer = handValue(round.dealerCards)
  const handRows = round.hands.map((hand, index) => ({
    key: hand.id,
    label: handName(round.hands, index),
    detail: hand.freeAmount > 0 ? `Plus ${currency.format(hand.freeAmount)} free stake` : null,
    wager: hand.bet,
    net: hand.net ?? 0,
  }))
  const sideRows = round.sideResults.map((bet) => ({
    key: bet.key,
    label: bet.label,
    detail: bet.won ? `${bet.combo} · ${bet.odds}:1` : bet.net === 0 ? 'Stake returned' : 'No win',
    wager: bet.bet,
    net: bet.net,
  }))
  const insuranceRows = round.insuranceBet > 0 ? [{
    key: 'insurance',
    label: 'Insurance',
    detail: dealer.blackjack ? 'Dealer blackjack · 2:1' : 'Insurance lost',
    wager: round.insuranceBet,
    net: dealer.blackjack ? round.insuranceBet * 2 : -round.insuranceBet,
  }] : []
  const rows = [...handRows, ...sideRows, ...insuranceRows]
  const wagered = rows.reduce((total, row) => total + row.wager, 0)

  return (
    <div className="history-detail">
      <section className="history-felt" aria-label="Final hands">
        <div className="history-hand">
          <div className="history-hand-heading"><strong>Dealer</strong><span>{dealer.blackjack ? 'Blackjack' : dealer.total}</span></div>
          <MiniCards cards={round.dealerCards} />
        </div>
        {round.hands.map((hand, index) => {
          const { total } = handValue(hand.cards)
          return (
            <div key={hand.id} className="history-hand">
              <div className="history-hand-heading">
                <strong>{handName(round.hands, index)}</strong>
                <span>{total}{hand.outcome && ` · ${OUTCOME_LABELS[hand.outcome]}`}</span>
              </div>
              <MiniCards cards={hand.cards} />
              <p>{explainHand(hand, total, dealer, round.mode)}</p>
            </div>
          )
        })}
      </section>

      <section className="history-receipt">
        <h3>Round receipt</h3>
        <table>
          <thead><tr><th scope="col">Bet</th><th scope="col">Wager</th><th scope="col">Net</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.label}{row.detail && <small>{row.detail}</small>}</th>
                <td>{currency.format(row.wager)}</td>
                <td className={netTone(row.net)}>{signedMoney(row.net)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr><th scope="row">Round total</th><td>{currency.format(wagered)}</td><td className={netTone(round.net)}>{signedMoney(round.net)}</td></tr>
            <tr><th scope="row" colSpan={2}>Returned to bankroll</th><td>{currency.format(Math.max(0, wagered + round.net))}</td></tr>
          </tfoot>
        </table>
      </section>

      <section>
        <h3>Moves</h3>
        <ol className="history-moves">
          {round.moves.map((move, index) => <li key={index}><Move move={move} hands={round.hands} /></li>)}
        </ol>
      </section>
    </div>
  )
}

function HistoryList({ rounds }: { rounds: RoundReceipt[] }) {
  const [selection, setSelection] = useState<string | null>()
  const expandedId = selection === undefined ? rounds[0]?.id : selection

  if (rounds.length === 0) {
    return <p className="history-empty">No completed rounds yet. Play a round to see its moves, cards and receipt here.</p>
  }

  return (
    <ol className="history-rounds">
      {rounds.map((round, index) => {
        const expanded = expandedId === round.id
        const date = new Date(round.finishedAt)
        const outcome = round.hands[0]?.outcome
        const result = round.hands.some((hand) => hand.outcome !== outcome)
          ? 'Mixed hands'
          : outcome && OUTCOME_LABELS[outcome]
        return (
          <li key={round.id} className="history-round">
            <button
              type="button"
              className="history-round-toggle"
              aria-expanded={expanded}
              aria-controls={`history-round-${round.id}`}
              onClick={() => setSelection(expanded ? null : round.id)}
            >
              <span className="history-round-copy">
                <strong>Round {rounds.length - index}{result && ` · ${result}`}</strong>
                <span>{MODE_LABELS[round.mode]} · <time dateTime={date.toISOString()}>{dateTime.format(date)}</time></span>
              </span>
              <strong className={netTone(round.net)}>{signedMoney(round.net)}</strong>
              <span className="history-chevron" aria-hidden />
            </button>
            <div id={`history-round-${round.id}`} hidden={!expanded}>
              {expanded && <Receipt round={round} />}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

export function History({ open, onClose, rounds }: {
  open: boolean
  onClose: () => void
  rounds: RoundReceipt[]
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || dialog.open === open) return
    if (open) dialog.showModal()
    else dialog.close()
  }, [open])

  return (
    <dialog
      className="history-drawer"
      id="round-history"
      ref={dialogRef}
      aria-labelledby="history-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="history-shell">
        <header className="history-header">
          <div>
            <h2 id="history-title">History</h2>
            <p>{rounds.length} completed {rounds.length === 1 ? 'round' : 'rounds'}</p>
          </div>
          <button className="history-close" onClick={onClose} type="button" aria-label="Close history">✕</button>
        </header>
        <div className="history-scroll">
          {open && <HistoryList rounds={rounds} />}
        </div>
      </div>
    </dialog>
  )
}
