import type { CSSProperties } from 'react'
import type { PlayerHand } from '../types'
import { handValue } from '../game/handValue'
import { PlayingCard } from './Card'
import { GoldToken } from './Chips'
import './Hand.css'

interface ValueBadgeProps {
  total: number
  soft: boolean
  blackjack?: boolean
  hidden?: boolean
}

function ValueBadge({ total, soft, blackjack, hidden }: ValueBadgeProps) {
  if (hidden) return null
  const label = blackjack
    ? 'BJ'
    : soft && total < 21
      ? `${total - 10}/${total}`
      : `${total}`
  const tone = total > 21 ? 'bust' : blackjack ? 'bj' : 'normal'
  return <span className={`value-badge ${tone}`}>{label}</span>
}

interface DealerHandProps {
  cards: PlayerHand['cards']
  revealed: boolean
}

export function DealerHand({ cards, revealed }: DealerHandProps) {
  const { total, soft, blackjack } = handValue(cards)
  const showValue = cards.length > 0 && (revealed || !cards.some((c) => c.faceDown))
  return (
    <div className="hand dealer-hand" style={{ '--card-spaces': Math.max(0, cards.length - 1) } as CSSProperties}>
      <div className="cards">
        {cards.map((card) => (
          <PlayingCard key={card.id} card={card} />
        ))}
      </div>
      <ValueBadge total={total} soft={soft} blackjack={blackjack} hidden={!showValue} />
    </div>
  )
}

const OUTCOME_LABEL: Record<string, string> = {
  blackjack: 'BLACKJACK',
  win: 'WIN',
  push: 'PUSH',
  lose: 'LOSE',
  bust: 'BUST',
}

interface PlayerHandViewProps {
  hand: PlayerHand
  active: boolean
  showResult: boolean
  showDoubleMarker: boolean
}

export function PlayerHandView({ hand, active, showResult, showDoubleMarker }: PlayerHandViewProps) {
  const { total, soft, blackjack } = handValue(hand.cards)
  return (
    <div
      className={`hand player-hand ${active ? 'is-active' : ''} ${
        hand.outcome ? `outcome-${hand.outcome}` : ''
      }`}
      style={{ '--card-spaces': Math.max(0, hand.cards.length - 1) } as CSSProperties}
    >
      <div className="cards">
        {hand.cards.map((card) => (
          <PlayingCard key={card.id} card={card} />
        ))}
      </div>

      <div className="hand-footer">
        <ValueBadge total={total} soft={soft} blackjack={blackjack && !hand.fromSplit} />
        <span className={`hand-bet ${hand.freeBetTokens > 0 ? 'has-free-bet' : ''}`}>
          ${hand.bet.toLocaleString()}
          {hand.freeBetTokens > 0 && (
            <span className="free-chip">
              {Array.from({ length: hand.freeBetTokens }, (_, index) => <GoldToken key={index} />)}
              <span>+${hand.freeAmount.toLocaleString()} FREE</span>
              <span className="sr-only">
                {hand.freeBetTokens} {hand.freeBetTokens === 1 ? 'gold coin' : 'gold coins'}
              </span>
            </span>
          )}
          {showDoubleMarker && hand.doubled && hand.freeAmount === 0 && <em> ×2</em>}
        </span>
      </div>

      {showResult && hand.outcome && (
        <span className={`outcome-tag outcome-${hand.outcome}`}>
          {OUTCOME_LABEL[hand.outcome]}
        </span>
      )}
    </div>
  )
}
