import type { Rules } from '../types'

export const DEFAULT_RULES: Rules = {
  mode: 'classic',
  numDecks: 6,
  hitSoft17: false, // dealer stands on all 17s (player-friendly default)
  blackjackPays: 1.5, // 3:2
  maxSplitHands: 4,
  doubleAfterSplit: true,
}

export const MADNESS_SUITED_BLACKJACK_PAYS = 2
export const PUSH_22_ODDS = 11

export const STARTING_BANKROLL = 1000
export const TABLE_MIN = 5
export const TABLE_MAX = 500

export const CHIP_DENOMINATIONS = [1, 5, 25, 50, 100, 500] as const

export interface PayoutRow {
  combo: string
  odds: number
  note?: string
}

/** Swinomish's Pot of Gold schedule, ordered by highest qualifying token count. */
export const POT_OF_GOLD_PAYTABLE = [
  { minTokens: 5, combo: '5–7 tokens', odds: 100 },
  { minTokens: 4, combo: '4 tokens', odds: 50 },
  { minTokens: 3, combo: '3 tokens', odds: 30 },
  { minTokens: 2, combo: '2 tokens', odds: 12 },
  { minTokens: 1, combo: '1 token', odds: 3 },
]

/** Fortune Blackjack, Nevada Paytable 4. */
export const FORTUNE_PAYOUTS = {
  suitedSevens: { combo: 'Suited 7-7-7', odds: 200 },
  suitedSixSevenEight: { combo: 'Suited 6-7-8', odds: 100 },
  sevens: { combo: 'Unsuited 7-7-7', odds: 50 },
  sixSevenEight: { combo: 'Unsuited 6-7-8', odds: 30 },
  suitedTwentyOne: { combo: 'Other suited 21', odds: 10 },
  twentyOne: { combo: 'Other unsuited 21', odds: 3 },
  twenty: { combo: 'Any 20', odds: 2 },
  nineteen: { combo: 'Any 19', odds: 2 },
}
export const FORTUNE_PAYTABLE = Object.values(FORTUNE_PAYOUTS)

/** TriLux, flat TRI-01 schedule. */
export const TRILUX_PAYOUTS = {
  straightFlush: { combo: 'Straight Flush', description: 'Three cards in sequence, all the same suit', odds: 9 },
  threeOfAKind: { combo: 'Three of a Kind', description: 'Three cards of the same rank', odds: 9 },
  straight: { combo: 'Straight', description: 'Three cards in sequence, any suits', odds: 9 },
  flush: { combo: 'Flush', description: 'Three cards of the same suit', odds: 9 },
}
export const TRILOCK_PAYTABLE = Object.values(TRILUX_PAYOUTS)

/** Blazing 7s — count of 7s across player's two cards + dealer upcard. */
export const BLAZING_PAYTABLE: PayoutRow[] = [
  { combo: 'Three Suited 7s', odds: 1000, note: 'JACKPOT' },
  { combo: 'Three Same-Color 7s', odds: 500 },
  { combo: 'Three 7s', odds: 200 },
  { combo: 'Two 7s', odds: 25 },
  { combo: 'One 7', odds: 2 },
]
