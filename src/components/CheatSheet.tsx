import { Fragment } from 'react'
import type { Card, Rank } from '../types'
import type { BlackjackApi } from '../hooks/useBlackjack'
import { basicStrategy, type Action, type Advice } from '../game/strategy'
import { MADNESS_STRATEGY_SOURCE, madnessStrategy } from '../game/doubleDownMadness'
import { handValue } from '../game/handValue'
import { PUSH_22_ODDS } from '../game/payouts'
import './CheatSheet.css'

interface CheatSheetProps {
  open: boolean
  onClose: () => void
  api: BlackjackApi
}

const ACTION_CLASS: Record<Action, string> = {
  H: 'a-hit',
  S: 'a-stand',
  D: 'a-double',
  P: 'a-split',
}

const DEALER_COLS: Rank[] = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'A']

function mk(rank: Rank): Card {
  return { rank, suit: 'spades', id: `cs-${rank}` }
}

/** Two cards summing to a hard total (no ace, not a pair). */
function hardCards(total: number): [Card, Card] {
  const a = Math.min(10, total - 2)
  return [mk(String(a) as Rank), mk(String(total - a) as Rank)]
}

interface StrategySection {
  title: string
  rows: { label: string; cards: Card[] }[]
}

const OPENING_RANKS: Rank[] = ['A', '10', '9', '8', '7', '6', '5', '4', '3', '2']
const CLASSIC_SECTIONS: StrategySection[] = [
  {
    title: 'Hard totals · 17+ always stand',
    rows: [16, 15, 14, 13, 12, 11, 10, 9, 8].map((total) => ({
      label: String(total), cards: hardCards(total),
    })),
  },
  {
    title: 'Soft totals (with an Ace)',
    rows: [9, 8, 7, 6, 5, 4, 3, 2].map((value) => ({
      label: `A,${value}`, cards: [mk('A'), mk(String(value) as Rank)],
    })),
  },
  {
    title: 'Pairs',
    rows: OPENING_RANKS.map((rank) => ({ label: `${rank},${rank}`, cards: [mk(rank), mk(rank)] })),
  },
]

const MADNESS_SECTIONS: StrategySection[] = [
  {
    title: 'Opening card · 10 includes J, Q and K',
    rows: OPENING_RANKS.map((rank) => ({ label: rank, cards: [mk(rank)] })),
  },
  {
    title: 'Hard totals after the opening card',
    rows: [17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4].map((total) => ({
      label: total === 17 ? '17+' : String(total), cards: hardCards(total),
    })),
  },
  {
    title: 'Soft totals after the opening card',
    rows: [19, 18, 17, 16, 15, 14, 13].map((total) => ({
      label: total === 19 ? '19+' : String(total), cards: [mk(String(total - 11) as Rank), mk('A')],
    })),
  },
]

function StrategyGrid({ h17, madness }: { h17: boolean; madness: boolean }) {
  const recommend = (cards: Card[], up: Rank): Advice =>
    madness
      ? madnessStrategy(cards, mk(up), true)
      : basicStrategy(cards, mk(up), { canDouble: true, canSplit: true, hitSoft17: h17 })
  return (
    <div className="cs-grid-wrap">
      <table className="cs-grid">
        <thead>
          <tr>
            <th className="cs-corner" scope="col">vs →</th>
            {DEALER_COLS.map((rank) => <th key={rank} scope="col">{rank}</th>)}
          </tr>
        </thead>
        <tbody>
          {(madness ? MADNESS_SECTIONS : CLASSIC_SECTIONS).map(({ title, rows }) => (
            <Fragment key={title}>
              <tr className="cs-section-row">
                <td colSpan={11}>{title}</td>
              </tr>
              {rows.map(({ label, cards }) => (
                <tr key={label}>
                  <th scope="row">{label}</th>
                  {DEALER_COLS.map((up) => {
                    const advice = recommend(cards, up)
                    return (
                      <td key={up} className={ACTION_CLASS[advice.action]} title={advice.label}>
                        {advice.action}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>

      <div className="cs-legend">
        <span className="a-hit">H Hit</span>
        <span className="a-stand">S Stand</span>
        <span className="a-double">D Double</span>
        {!madness && <span className="a-split">P Split</span>}
      </div>
    </div>
  )
}

function BestMove({ api }: { api: BlackjackApi }) {
  const { state, rules, advice, doubleIsFree, splitIsFree } = api
  const madness = rules.mode === 'doubleDownMadness'
  let tone = 'neutral'
  let title = ''
  let detail = ''

  if (state.phase === 'insurance') {
    tone = 'warn'
    title = 'Decline insurance'
    detail = "It's a separate −EV bet; skip it without a card count."
  } else if (state.phase === 'playerTurn' && advice) {
    const hand = state.hands[state.activeHandIndex]
    const up = state.dealer.cards[0]
    const { total, soft } = handValue(hand.cards)
    tone = 'go'
    title = advice.label
    const extras: string[] = []
    if (doubleIsFree) extras.push('free double')
    if (splitIsFree) extras.push('free split')
    const playerValue = madness && hand.cards.length === 1
      ? `opening ${hand.cards[0].rank === 'A' ? 'Ace' : hand.cards[0].rank}`
      : `${soft ? 'soft ' : ''}${total}`
    detail =
      `Your ${playerValue} vs dealer ${up?.rank}` +
      (extras.length ? ` · ${extras.join(' & ')} available` : '')
  } else if (state.phase === 'betting') {
    title = 'Place your wager'
    detail = madness
      ? 'Basic strategy favors skipping the optional Push 22 side bet.'
      : 'Stick to basic strategy on the main hand. Side bets carry a higher house edge.'
  } else if (state.phase === 'roundOver') {
    title = 'Round complete'
    detail = 'Deal a new hand to keep playing.'
  } else {
    title = 'Dealer is playing…'
    detail = 'Sit tight.'
  }

  return (
    <div className={`cs-bestmove ${tone}`}>
      <span className="cs-bm-eyebrow">Best move now</span>
      <span className="cs-bm-title">{title}</span>
      {detail && <span className="cs-bm-detail">{detail}</span>}
    </div>
  )
}

export function CheatSheet({ open, onClose, api }: CheatSheetProps) {
  const { rules } = api
  const madness = rules.mode === 'doubleDownMadness'
  return (
    <>
      <div className={`cs-scrim ${open ? 'open' : ''}`} onClick={onClose} aria-hidden />
      <aside className={`cheatsheet ${open ? 'open' : ''}`} aria-hidden={!open}>
        <div className="cs-header">
          <h2>Cheat Sheet</h2>
          <button className="cs-close" onClick={onClose} aria-label="Close cheat sheet">
            ✕
          </button>
        </div>

        <BestMove api={api} />

        <section className="cs-block">
          <h3>{madness ? 'Double Down Madness Strategy' : `Basic Strategy (${rules.hitSoft17 ? 'H17' : 'S17'})`}</h3>
          {madness ? (
            <p className="cs-note">
              Start with the opening-card chart. After that, use the hard or soft
              total, even if you already doubled. A soft total counts an Ace as 11.{' '}
              <a href={MADNESS_STRATEGY_SOURCE} target="_blank" rel="noreferrer">Wizard of Odds strategy</a>
            </p>
          ) : rules.mode === 'freeBet' ? (
            <p className="cs-note ember">
              This chart is the <strong>classic</strong> strategy. In Free Bet, double
              hard 9/10/11 and split almost every eligible pair — they're free, so take
              them far more often than the chart shows.
            </p>
          ) : (
            <p className="cs-note">
              Double/Split assume a fresh two-card hand. If you can't double, hit
              (stand on soft 18+).
            </p>
          )}
          <StrategyGrid h17={rules.hitSoft17} madness={madness} />
        </section>

        <section className="cs-block">
          <h3>Main Game</h3>
          <ul className="cs-rules">
            <li>Beat the dealer by getting closer to 21 without going over.</li>
            <li>Number cards = face value, J/Q/K = 10, Ace = 1 or 11.</li>
            {madness ? (
              <>
                <li>Start with one card. The dealer checks for blackjack with an Ace or ten showing.</li>
                <li>Each double adds up to the amount already on your hand and draws a card. You can hit or double again.</li>
                <li>An opening Ace gets one more card. Splitting and surrender are unavailable.</li>
                <li>A two-card blackjack pays immediately on the full wager. Suited pays <b>2:1</b> and unsuited pays <b>3:2</b>.</li>
                <li>The dealer hits soft 17. Dealer 22 returns all live main and double wagers.</li>
              </>
            ) : (
              <>
                <li>Natural blackjack (Ace + ten on the first two cards) pays <b>3:2</b>.</li>
                <li>The dealer hits 16 or less and {rules.hitSoft17 ? 'hits soft 17' : 'stands on all 17s'}.</li>
                <li>Double your wager for one card. Split equal ranks into two hands.</li>
              </>
            )}
            <li>{rules.numDecks}-deck shoe, reshuffled at the cut card (~75%).</li>
          </ul>
        </section>

        <section className="cs-block">
          <h3>Insurance</h3>
          <ul className="cs-rules">
            <li>Offered only when the dealer shows an Ace.</li>
            <li>A side bet (up to half your wager) that the dealer has blackjack.</li>
            <li>Pays <b>2:1</b> if the dealer does. Basic strategy: <b>always decline</b>.</li>
          </ul>
        </section>

        {madness ? (
          <section className="cs-block">
            <h3>Push 22</h3>
            <ul className="cs-rules">
              <li>The optional side bet pays <b>{PUSH_22_ODDS}:1</b> when the dealer finishes on 22.</li>
              <li>The dealer finishes drawing for this bet even if you bust or already won with blackjack.</li>
            </ul>
          </section>
        ) : (
          <>
            <section className="cs-block">
              <h3>Free Bet (Free Double) Blackjack</h3>
              <ul className="cs-rules">
                <li>The house pays for <b>free doubles</b> on hard <b>9, 10, 11</b> — you win as if doubled but only ever risk your original bet.</li>
                <li><b>Free splits</b> on any pair except tens; the house funds the second hand.</li>
                <li>Dealer <b>22 pushes</b> against any live hand. A natural blackjack still wins.</li>
                <li>Because doubles and splits are free, basic strategy uses them more often.</li>
                <li>House edge is about 1%, compared with about 0.5% in Classic.</li>
              </ul>
            </section>

            <section className="cs-block">
              <h3>Side Bets <span className="cs-sub">(first two cards + dealer upcard)</span></h3>
              <p className="cs-rule-name">TriLux</p>
              <ul className="cs-rules tight">
                <li>Poker on three cards: flush, straight, three of a kind, straight flush, suited trips. Top pays 100:1.</li>
              </ul>
              <p className="cs-rule-name">Fortune</p>
              <ul className="cs-rules tight">
                <li>The Lucky Lucky bet pays on 19, 20, 21, suited 21, 6-7-8 and 7-7-7. Top pays 200:1.</li>
              </ul>
              <p className="cs-rule-name">Blazing 7s</p>
              <ul className="cs-rules tight">
                <li>Pays on one, two, or three 7s. Same-color and suited 7s pay the most, up to 1000:1.</li>
              </ul>
              <p className="cs-note">
                All three bets settle independently of the main hand. See <b>Paytables</b> for exact odds.
              </p>
            </section>
          </>
        )}
      </aside>
    </>
  )
}
