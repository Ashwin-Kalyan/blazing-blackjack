import type { Card, GameMode, PlayerHand, SideBetResult } from '../types'

export type DrawMove =
  | { type: 'hit' }
  | { type: 'double'; wager: number; free: boolean }
  | { type: 'splitDraw' }

export type RoundMove =
  | { type: 'deal'; cards: Card[]; dealerUp: Card; wager: number }
  | { type: 'insurance'; wager: number }
  | { type: 'stand'; handId: string }
  | { type: 'split'; handId: string; newHandId: string; cards: Card[]; wager: number; free: boolean }
  | (DrawMove & { handId: string; card: Card })

export interface RoundReceipt {
  id: string
  finishedAt: number
  mode: GameMode
  dealerCards: Card[]
  hands: PlayerHand[]
  moves: RoundMove[]
  sideResults: SideBetResult[]
  insuranceBet: number
  net: number
}

export const HISTORY_KEY_PREFIX = 'blazing-blackjack:round:v1:'

export function readRoundReceipt(key: string, value: string | null): RoundReceipt | null {
  try {
    const round: RoundReceipt | null = JSON.parse(value ?? 'null')
    if (round && key === HISTORY_KEY_PREFIX + round.id && Number.isFinite(round.finishedAt)
      && Array.isArray(round.hands) && Array.isArray(round.dealerCards)
      && Array.isArray(round.moves) && Array.isArray(round.sideResults)) {
      return round
    }
  } catch {
    // Skip an unreadable receipt so the rest of the archive stays available.
  }
  return null
}

export function loadRoundHistory(): RoundReceipt[] {
  const rounds: RoundReceipt[] = []
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(HISTORY_KEY_PREFIX)) continue
      const round = readRoundReceipt(key, localStorage.getItem(key))
      if (round) rounds.push(round)
    }
  } catch {
    // Storage can be unavailable in private or restricted browsing contexts.
  }
  return rounds.sort((a, b) => b.finishedAt - a.finishedAt)
}

export function storeRoundReceipt(round: RoundReceipt) {
  try {
    localStorage.setItem(HISTORY_KEY_PREFIX + round.id, JSON.stringify(round))
  } catch {
    // The current tab can still display the receipt when storage is unavailable or full.
  }
}

export function clearRoundHistory() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(HISTORY_KEY_PREFIX)) localStorage.removeItem(key)
    }
  } catch {
    // The current tab still clears its in-memory history.
  }
}
