import type { Card, GameMode, Rank, SideBetKey, SideBetResult, SideBets } from '../types'
import { isRed } from './deck'
import { FORTUNE_PAYOUTS, POT_OF_GOLD_PAYTABLE, PUSH_22_ODDS, TRILUX_PAYOUTS, type PayoutRow } from './payouts'

export const SIDE_BETS_BY_MODE: Record<GameMode, readonly SideBetKey[]> = {
  classic: ['trilock', 'fortune', 'blazing'],
  freeBet: ['trilock', 'fortune', 'push22', 'potOfGold'],
  doubleDownMadness: ['trilock', 'fortune', 'push22'],
}

export const MADNESS_OPENING_BET_RULE =
  'TriLux and Fortune settle when Hit or Double gives you your second card. Standing on one card loses those wagers. If the dealer has blackjack before you draw, your side bet stakes are returned.'

export const EMPTY_SIDE_BETS: SideBets = { trilock: 0, fortune: 0, blazing: 0, push22: 0, potOfGold: 0 }

export function sideBetTotal(bets: SideBets): number {
  return bets.trilock + bets.fortune + bets.blazing + bets.push22 + bets.potOfGold
}

/**
 * Opening side bets are evaluated on three cards:
 * the player's first two cards plus the dealer's upcard. They are graded
 * independently of the main blackjack hand and of each other.
 */
type ThreeCards = [Card, Card, Card]

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function allSameSuit(cards: Card[]): boolean {
  return cards.every((c) => c.suit === cards[0].suit)
}

function allSameColor(cards: Card[]): boolean {
  const red = isRed(cards[0].suit)
  return cards.every((c) => isRed(c.suit) === red)
}

function allSameRank(cards: Card[]): boolean {
  return cards.every((c) => c.rank === cards[0].rank)
}

/** Numeric rank for straight detection (ace handled separately as high/low). */
function straightRank(rank: Rank, aceHigh: boolean): number {
  if (rank === 'A') return aceHigh ? 14 : 1
  if (rank === 'K') return 13
  if (rank === 'Q') return 12
  if (rank === 'J') return 11
  return parseInt(rank, 10)
}

function isThreeConsecutive(values: number[]): boolean {
  const unique = [...new Set(values)].sort((a, b) => a - b)
  return unique.length === 3 && unique[2] - unique[0] === 2
}

/** A 3-card straight, allowing the ace to be low (A-2-3) or high (Q-K-A). */
function isStraight3(cards: Card[]): boolean {
  const high = cards.map((c) => straightRank(c.rank, true))
  const low = cards.map((c) => straightRank(c.rank, false))
  return isThreeConsecutive(high) || isThreeConsecutive(low)
}

/** All non-busting totals reachable by counting each ace as 1 or 11. */
function reachableTotals(cards: Card[]): Set<number> {
  let totals = [0]
  for (const card of cards) {
    if (card.rank === 'A') {
      totals = totals.flatMap((t) => [t + 1, t + 11])
    } else {
      const v = card.rank === 'K' || card.rank === 'Q' || card.rank === 'J' || card.rank === '10'
        ? 10
        : parseInt(card.rank, 10)
      totals = totals.map((t) => t + v)
    }
  }
  return new Set(totals)
}

function isRankSet(cards: Card[], ranks: Rank[]): boolean {
  const want = [...ranks].sort()
  const got = cards.map((c) => c.rank).sort()
  return want.length === got.length && want.every((r, i) => r === got[i])
}

function countSevens(cards: Card[]): Card[] {
  return cards.filter((c) => c.rank === '7')
}

// ---------------------------------------------------------------------------
// Individual paytables — return [comboName | null, odds]
// ---------------------------------------------------------------------------

export function evaluateTrilock(cards: ThreeCards): [string | null, number] {
  const flush = allSameSuit(cards)
  let payout: PayoutRow | undefined
  if (allSameRank(cards)) payout = TRILUX_PAYOUTS.threeOfAKind
  else if (isStraight3(cards)) payout = flush ? TRILUX_PAYOUTS.straightFlush : TRILUX_PAYOUTS.straight
  else if (flush) payout = TRILUX_PAYOUTS.flush
  return payout ? [payout.combo, payout.odds] : [null, 0]
}

export function evaluateFortune(cards: ThreeCards): [string | null, number] {
  const flush = allSameSuit(cards)
  const sevens = isRankSet(cards, ['7', '7', '7'])
  const six78 = isRankSet(cards, ['6', '7', '8'])
  const totals = reachableTotals(cards)

  let payout: PayoutRow | undefined
  if (sevens) payout = flush ? FORTUNE_PAYOUTS.suitedSevens : FORTUNE_PAYOUTS.sevens
  else if (six78) payout = flush ? FORTUNE_PAYOUTS.suitedSixSevenEight : FORTUNE_PAYOUTS.sixSevenEight
  else if (totals.has(21)) payout = flush ? FORTUNE_PAYOUTS.suitedTwentyOne : FORTUNE_PAYOUTS.twentyOne
  else if (totals.has(20)) payout = FORTUNE_PAYOUTS.twenty
  else if (totals.has(19)) payout = FORTUNE_PAYOUTS.nineteen
  return payout ? [payout.combo, payout.odds] : [null, 0]
}

export function evaluateBlazing(cards: ThreeCards): [string | null, number] {
  const sevens = countSevens(cards)
  if (sevens.length === 3) {
    if (allSameSuit(sevens)) return ['Three Suited 7s', 1000]
    if (allSameColor(sevens)) return ['Three Same-Color 7s', 500]
    return ['Three 7s', 200]
  }
  if (sevens.length === 2) return ['Two 7s', 25]
  if (sevens.length === 1) return ['One 7', 2]
  return [null, 0]
}

// ---------------------------------------------------------------------------
// Orchestration
// ---------------------------------------------------------------------------

const LABELS: Record<SideBetKey, string> = {
  trilock: 'TriLux',
  fortune: 'Fortune',
  blazing: 'Blazing 7s',
  push22: 'Push 22',
  potOfGold: 'Pot of Gold',
}

type OpeningBetKey = Exclude<SideBetKey, 'push22' | 'potOfGold'>

const EVALUATORS: Record<OpeningBetKey, (c: ThreeCards) => [string | null, number]> = {
  trilock: evaluateTrilock,
  fortune: evaluateFortune,
  blazing: evaluateBlazing,
}

function sideBetResult(key: SideBetKey, bet: number, combo: string | null, odds: number): SideBetResult {
  const won = combo !== null
  return { key, label: LABELS[key], combo, odds, bet, net: won ? bet * odds : -bet, won }
}

export function evaluatePush22(dealerTotal: number, bet: number): SideBetResult[] {
  if (bet <= 0) return []
  return dealerTotal === 22
    ? [sideBetResult('push22', bet, 'Dealer 22', PUSH_22_ODDS)]
    : [sideBetResult('push22', bet, null, 0)]
}

export function evaluatePotOfGold(tokens: number, dealerBlackjack: boolean, bet: number): SideBetResult[] {
  if (bet <= 0) return []
  const payout = dealerBlackjack ? undefined : POT_OF_GOLD_PAYTABLE.find((row) => tokens >= row.minTokens)
  return payout
    ? [sideBetResult('potOfGold', bet, `${tokens} ${tokens === 1 ? 'token' : 'tokens'}`, payout.odds)]
    : [sideBetResult('potOfGold', bet, null, 0)]
}

/**
 * Grade funded opening side bets against the player's first two cards and the
 * dealer's upcard.
 */
export function evaluateSideBets(
  playerCards: Card[],
  dealerUpcard: Card,
  sideBets: SideBets,
  incompleteHand: 'loss' | 'refund' = 'loss',
): SideBetResult[] {
  const three: ThreeCards | null = playerCards.length >= 2
    ? [playerCards[0], playerCards[1], dealerUpcard]
    : null
  const results: SideBetResult[] = []

  for (const key of Object.keys(EVALUATORS) as OpeningBetKey[]) {
    const bet = sideBets[key]
    if (bet <= 0) continue
    if (three) {
      const [combo, odds] = EVALUATORS[key](three)
      results.push(sideBetResult(key, bet, combo, odds))
    } else {
      const result = sideBetResult(key, bet, null, 0)
      results.push(incompleteHand === 'refund' ? { ...result, net: 0 } : result)
    }
  }

  return results
}
