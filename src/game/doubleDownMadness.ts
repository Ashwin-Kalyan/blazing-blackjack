import type { Card, Rules } from '../types'
import { baseValue, handValue } from './handValue'
import { MADNESS_SUITED_BLACKJACK_PAYS } from './payouts'
import type { Advice } from './strategy'

export const MADNESS_STRATEGY_SOURCE = 'https://wizardofodds.com/games/blackjack/double-down-madness/#strategy'

export function blackjackPayout(cards: Card[], rules: Rules): number {
  return rules.mode === 'doubleDownMadness' && cards[0].suit === cards[1].suit
    ? MADNESS_SUITED_BLACKJACK_PAYS
    : rules.blackjackPays
}

export function blackjackOdds(payout: number): string {
  if (payout === 2) return '2:1'
  return payout === 1.2 ? '6:5' : '3:2'
}

// Wizard of Odds Version 1. Unlisted cells hit, except for the standing ranges.
// A lone Ace or ten-value card has its own rule because the next card can make a natural.
const HARD_DOUBLES: Partial<Record<number, [number, number]>> = {
  2: [6, 7],
  3: [6, 6],
  8: [5, 7],
  9: [3, 8],
  10: [2, 9],
  11: [2, 11],
}

const SOFT_DOUBLES: Partial<Record<number, [number, number]>> = {
  12: [3, 8],
  13: [4, 8],
  14: [5, 7],
  15: [6, 6],
  16: [6, 6],
  17: [6, 7],
  18: [5, 6],
}

const HARD_STAND_MIN_UPCARD: Partial<Record<number, number>> = {
  12: 5,
  13: 3,
  14: 2,
  15: 2,
  16: 2,
}

export function madnessStrategy(cards: Card[], dealerUp: Card, canDouble: boolean): Advice {
  const up = baseValue(dealerUp.rank)
  const { total, soft } = handValue(cards)
  const openingPremiumCard = cards.length === 1 && total >= 10
  const range = (soft ? SOFT_DOUBLES : HARD_DOUBLES)[total]
  const shouldDouble = openingPremiumCard || (range !== undefined && up >= range[0] && up <= range[1])

  const shouldStand = !openingPremiumCard && (soft
    ? total >= 19 || (total === 18 && up <= 8)
    : total >= 17 || (up <= 6 && up >= (HARD_STAND_MIN_UPCARD[total] ?? Infinity)))
  const fallback: Advice = shouldStand ? { action: 'S', label: 'Stand' } : { action: 'H', label: 'Hit' }

  return shouldDouble && canDouble
    ? { action: 'D', label: `Double (else ${fallback.label})` }
    : fallback
}
