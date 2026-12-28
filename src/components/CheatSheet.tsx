import { Fragment } from 'react'
import type { Card, Rank } from '../types'
import type { BlackjackApi } from '../hooks/useBlackjack'
import { basicStrategy, type Action, type Advice } from '../game/strategy'
import { MADNESS_STRATEGY_SOURCE, madnessStrategy } from '../game/doubleDownMadness'
import { handValue } from '../game/handValue'
import {
  FORTUNE_PAYTABLE,
  POT_OF_GOLD_PAYTABLE,
  PUSH_22_ODDS,
  TABLE_MIN,
  TRILOCK_PAYTABLE,
} from '../game/payouts'
import { MADNESS_OPENING_BET_RULE, SIDE_BETS_BY_MODE } from '../game/sideBets'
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

type CheatPayout = { combo: string; description?: string } & ({ odds: number } | { payout: string })

const BLAZING_PROGRESSIVE_EXAMPLE: readonly CheatPayout[] = [
  { combo: 'Three 7s of diamonds', payout: '100% of the Mega jackpot' },
  { combo: 'Three suited 7s', description: 'All clubs, hearts, or spades', payout: '10% of the jackpot or the Major jackpot' },
  { combo: 'Three same-color 7s', description: 'All red or all black, across suits', payout: '$2,500 (500 for 1)' },
  { combo: 'Three mixed 7s', description: 'Both red and black', payout: '$1,000 (200 for 1)' },
  { combo: 'Two 7s', description: 'Your first two cards', payout: '$125 (25 for 1)' },
  { combo: 'One 7', description: 'One of your first two cards', payout: '$10 (2 for 1)' },
]

function CheatPaytable({ label, rows, payoutHeading = 'Payout' }: {
  label: string
  rows: readonly CheatPayout[]
  payoutHeading?: string
}) {
  return (
    <table className="cs-paytable" aria-label={label}>
      <thead><tr><th scope="col">Hand</th><th scope="col">{payoutHeading}</th></tr></thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.combo}>
            <th scope="row">
              {row.combo}
              {row.description && <small>{row.description}</small>}
            </th>
            <td>{'odds' in row ? `${row.odds}:1` : row.payout}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function CheatSheet({ open, onClose, api }: CheatSheetProps) {
  const { rules } = api
  const madness = rules.mode === 'doubleDownMadness'
  const sideBets = SIDE_BETS_BY_MODE[rules.mode]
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

        {rules.mode === 'freeBet' && (
          <section className="cs-block">
            <h3>Pot of Gold</h3>
            <ul className="cs-rules">
              <li>Place this optional side bet before the deal, alongside your main bet.</li>
              <li>Each free split or free double adds one gold coin beside the funded hand. Coins from all split hands count, even if you bust or lose the main hand.</li>
              <li>The side bet loses if you earn zero tokens or the dealer has a natural blackjack.</li>
            </ul>
            <p className="cs-note">
              {POT_OF_GOLD_PAYTABLE.map(({ combo, odds }) => `${combo} (${odds}:1)`).join(' · ')}
              {' · '}<a href="https://swinomishcasinoandlodge.com/games/table-games/free-bet-blackjack/" target="_blank" rel="noreferrer">Swinomish paytable</a>
            </p>
          </section>
        )}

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
            <li>Insurance is an optional side bet offered only when the dealer shows an Ace on the opening deal, before checking the face-down card.</li>
            <li>
              You can bet up to half your original main wager, limited by your available bankroll.{' '}
              {madness
                ? 'The maximum is rounded down to the nearest cent.'
                : 'The half-wager limit is rounded down to the nearest whole dollar.'}
            </li>
            <li>If the face-down card is a 10, Jack, Queen, or King, the dealer has blackjack. Insurance pays <b>2:1</b> profit and returns your insurance stake.</li>
            <li>You lose the insurance wager if the face-down card has any other rank. The main hand settles separately under its usual rules.</li>
          </ul>
          <p className="cs-note">
            A $10 insurance win returns $30 total, including $20 in profit. Basic strategy recommends declining insurance.
          </p>
        </section>

        {sideBets.includes('push22') && (
          <section className="cs-block">
            <h3>Push 22</h3>
            <ul className="cs-rules">
              <li>The optional side bet pays <b>{PUSH_22_ODDS}:1</b> when the dealer finishes on 22.</li>
              <li>The dealer finishes drawing for this bet even if you bust or already won with blackjack.</li>
            </ul>
          </section>
        )}
        {!madness && (
          <section className="cs-block">
            <h3>Free Bet Blackjack</h3>
            <ul className="cs-rules">
              <li>The house pays for <b>free doubles</b> on hard <b>9, 10, 11</b> — you win as if doubled but only ever risk your original bet.</li>
              <li><b>Free splits</b> on any pair except tens; the house funds the second hand.</li>
              <li>Dealer <b>22 pushes</b> against any live hand. A natural blackjack still wins.</li>
              <li>Because doubles and splits are free, basic strategy uses them more often.</li>
              <li>House edge is about 1%, compared with about 0.5% in Classic.</li>
            </ul>
          </section>
        )}

        <section className="cs-block">
          <h3>Side Bets <span className="cs-sub">(first two cards + dealer upcard)</span></h3>
          {madness && <p className="cs-note">{MADNESS_OPENING_BET_RULE}</p>}
          {sideBets.includes('trilock') && (
            <>
              <h4 className="cs-rule-name">TriLux</h4>
              <ul className="cs-rules tight">
                <li>Place your TriLux wager before the deal. You need a main blackjack wager of at least ${TABLE_MIN} to deal.</li>
                <li>Your first two cards and the dealer’s face-up card form a three-card poker hand.</li>
                {!madness && <li>TriLux settles immediately after the opening deal. Play out your main hand as usual.</li>}
              </ul>
              <CheatPaytable label="TriLux payouts" rows={TRILOCK_PAYTABLE} />
              <p className="cs-note">
                The flat TRI-01 schedule applies to 4-, 6-, and 8-deck shoes. All other hands lose.{' '}
                <a href="https://dor.sd.gov/media/idggoqug/rule-book-dec-8-2021.pdf#page=80" target="_blank" rel="noreferrer">TRI-01 rules</a>
              </p>
            </>
          )}
          {sideBets.includes('fortune') && (
            <>
              <h4 className="cs-rule-name">Fortune Blackjack</h4>
              <ul className="cs-rules tight">
                <li>Bet on the Fortune circle alongside your main blackjack wager before the deal.</li>
                <li>Add your first two cards and the dealer’s face-up card. Aces count as 1 or 11, face cards count as 10, and number cards count at face value.</li>
                <li>Totals of 19, 20, or 21 win. Every other total loses.</li>
                {!madness && <li>Fortune settles immediately after the opening deal. Play out your main hand as usual.</li>}
              </ul>
              <CheatPaytable label="Fortune Blackjack standard payouts" rows={FORTUNE_PAYTABLE} />
              <p className="cs-note">
                The standard payouts above follow Nevada Paytable 4.{' '}
                <a href="https://www.gaming.nv.gov/siteassets/content/divisions/enforcement/rules-of-play/Fortune_Blackjack_-_V2.pdf#page=2" target="_blank" rel="noreferrer">Nevada paytables</a>
              </p>
              <p className="cs-note">
                Example variant odds include 20:1 for unsuited 6-7-8, 15:1 for other suited 21, and 1:1 for 19.
              </p>
            </>
          )}
          {sideBets.includes('blazing') && (
            <>
              <h4 className="cs-rule-name">Blazing 7s</h4>
              <p className="cs-note">
                In this game, count the 7s in your first two cards and the dealer’s upcard. See <b>Paytables</b> for the fixed payouts.
              </p>
              <h5 className="cs-rule-name">Casino progressive rules</h5>
              <ul className="cs-rules tight">
                <li>Place your main blackjack bet first, then put the table’s fixed progressive wager on the marked sensor before the deal.</li>
                <li>At least one of your first two cards must be a 7. If both are 7s, a dealer upcard of 7 moves the wager to a three-7 tier.</li>
                <li>The dealer pays the highest qualifying tier right after the opening deal, before any hits or splits.</li>
              </ul>
              <CheatPaytable
                label="Blazing 7s progressive example for a $5 wager"
                payoutHeading="Example payout on $5"
                rows={BLAZING_PROGRESSIVE_EXAMPLE}
              />
              <p className="cs-note">
                “For 1” gives the total paid, so 2 for 1 pays $10 total on a $5 bet. Stakes and jackpot tiers vary by table.{' '}
                <a href="https://casinos.lotoquebec.com/dam/jcr:93dbfe79-f908-4258-b6a3-bbfc04f1a101/Regles_Blackjack_mise_add_Blazing7s_e.pdf" target="_blank" rel="noreferrer">Loto-Québec rules</a>
                {' · '}<a href="https://www.caesars.com/content/dam/cac/Gaming/Table%20Games/blazing7sprogressive.pdf" target="_blank" rel="noreferrer">Caesars rules</a>
              </p>
            </>
          )}
        </section>
      </aside>
    </>
  )
}
