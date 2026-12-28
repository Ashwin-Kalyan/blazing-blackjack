import {
  BLAZING_PAYTABLE,
  FORTUNE_PAYTABLE,
  POT_OF_GOLD_PAYTABLE,
  PUSH_22_ODDS,
  TRILOCK_PAYTABLE,
  type PayoutRow,
} from '../game/payouts'
import { MADNESS_OPENING_BET_RULE, SIDE_BETS_BY_MODE } from '../game/sideBets'
import type { Rules } from '../types'
import './Paytable.css'

interface PaytableProps {
  open: boolean
  onClose: () => void
  rules: Rules
}

function Table({ title, blurb, rows, edge }: {
  title: string
  blurb: string
  rows: PayoutRow[]
  edge?: string
}) {
  return (
    <section className="pt-block">
      <header>
        <h3>{title}</h3>
        {edge && <span className="pt-edge">house edge {edge}</span>}
      </header>
      <p className="pt-blurb">{blurb}</p>
      <table>
        <tbody>
          {rows.map((r) => (
            <tr key={r.combo}>
              <td className="pt-combo">
                {r.combo}
                {r.note && <span className="pt-note">{r.note}</span>}
              </td>
              <td className="pt-odds">{r.odds}:1</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

export function Paytable({ open, onClose, rules }: PaytableProps) {
  const madness = rules.mode === 'doubleDownMadness'
  const freeBet = rules.mode === 'freeBet'
  const sideBets = SIDE_BETS_BY_MODE[rules.mode]
  const dealerRule = rules.hitSoft17
    ? 'dealer hits soft 17'
    : 'dealer stands on all 17s'
  return (
    <>
      <div
        className={`pt-scrim ${open ? 'open' : ''}`}
        onClick={onClose}
        aria-hidden
      />
      <aside className={`paytable ${open ? 'open' : ''}`} aria-hidden={!open}>
        <div className="pt-header">
          <h2>Paytables</h2>
          <button className="pt-close" onClick={onClose} aria-label="Close paytables">
            ✕
          </button>
        </div>
        {freeBet && (
          <Table
            title="Pot of Gold"
            blurb="Pays for free splits and free doubles across the round, even if your hands bust. The bet loses with zero tokens or a dealer natural blackjack."
            rows={POT_OF_GOLD_PAYTABLE}
          />
        )}
        {sideBets.includes('push22') && (
          <Table
            title="Push 22"
            blurb="Pays when the dealer finishes on 22, even if you bust or already won with a blackjack."
            rows={[{ combo: 'Dealer 22', odds: PUSH_22_ODDS }]}
            edge={madness && rules.numDecks === 6 ? '11.76%' : undefined}
          />
        )}
        <p className="pt-disclaimer">
          Opening side bets use your first two cards and the dealer’s upcard.{' '}
          {madness ? MADNESS_OPENING_BET_RULE : 'They pay independently of your main hand. Payouts vary by casino.'}
        </p>
        {sideBets.includes('fortune') && (
          <Table
            title="Fortune Blackjack"
            blurb="Pays on a three-card total of 19, 20 or 21, with higher payouts for certain 21s."
            rows={FORTUNE_PAYTABLE}
          />
        )}
        {sideBets.includes('trilock') && (
          <Table
            title="TriLux"
            blurb="The flat TRI-01 schedule pays 9:1 for every qualifying three-card poker hand."
            rows={TRILOCK_PAYTABLE}
          />
        )}
        {sideBets.includes('blazing') && (
          <Table
            title="Blazing 7s"
            blurb="Pays on the number of 7s among the three cards. Three suited 7s is the jackpot."
            rows={BLAZING_PAYTABLE}
            edge="high / progressive"
          />
        )}

        <section className="pt-block">
          <header>
            <h3>{madness ? 'Double Down Madness' : freeBet ? 'Main Game · Free Bet' : 'Main Game'}</h3>
            {!madness && <span className="pt-edge">house edge {freeBet ? '~1%' : '~0.5%'}</span>}
          </header>
          <table>
            <tbody>
              {madness && (
                <tr><td className="pt-combo">Suited blackjack</td><td className="pt-odds">2:1</td></tr>
              )}
              <tr>
                <td className="pt-combo">{madness ? 'Unsuited blackjack' : 'Blackjack (natural)'}</td>
                <td className="pt-odds">3:2</td>
              </tr>
              <tr><td className="pt-combo">Win</td><td className="pt-odds">1:1</td></tr>
              <tr><td className="pt-combo">Insurance</td><td className="pt-odds">2:1</td></tr>
            </tbody>
          </table>
          {madness ? (
            <p className="pt-blurb">
              {rules.numDecks}-deck shoe · {dealerRule}. Blackjack pays on the full
              wager, including a double. Dealer 22 returns every live main and double
              wager. Insurance is offered on a dealer Ace.
            </p>
          ) : (
            <p className="pt-blurb">
              {rules.numDecks}-deck shoe · {dealerRule} · double on any two · split up
              to {rules.maxSplitHands} hands
              {rules.doubleAfterSplit ? ' · double after split' : ''} · insurance
              offered on a dealer Ace.
            </p>
          )}
          {freeBet && (
            <p className="pt-blurb">
              <strong>Free Bet:</strong> the house pays for doubles on hard 9/10/11
              and splits on any non-ten pair — you risk nothing extra and are paid as
              if you'd wagered it. In exchange, a dealer total of <strong>22 pushes</strong>{' '}
              against any hand of 21 or less (a natural blackjack still wins). Free Bet
              uses a different basic strategy than the classic game.
            </p>
          )}
        </section>
      </aside>
    </>
  )
}
