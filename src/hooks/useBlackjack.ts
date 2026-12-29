import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type {
  Card,
  GameMode,
  Phase,
  PlayerHand,
  Rules,
  SideBetKey,
  SideBetResult,
  SideBets,
} from '../types'
import { Shoe } from '../game/deck'
import { handValue, isBust, isNaturalBlackjack } from '../game/handValue'
import {
  EMPTY_SIDE_BETS,
  SIDE_BETS_BY_MODE,
  evaluatePotOfGold,
  evaluatePush22,
  evaluateSideBets,
  sideBetTotal,
} from '../game/sideBets'
import { blackjackOdds, blackjackPayout, madnessStrategy } from '../game/doubleDownMadness'
import { countFreeBetTokens, isFreeDoubleEligible, isFreeSplitEligible } from '../game/freeBet'
import {
  PAYDAY_MAX,
  PAYDAY_MIN,
  formatLoanAmount,
  openPaydayLoan,
  repayPaydayLoans,
  summarizePaydayLoans,
  type PaydayLoan,
} from '../game/paydayLoan'
import { basicStrategy, type Advice } from '../game/strategy'
import {
  clearRoundHistory,
  HISTORY_KEY_PREFIX,
  loadRoundHistory,
  readRoundReceipt,
  storeRoundReceipt,
  type DrawMove,
  type RoundMove,
  type RoundReceipt,
} from '../game/roundHistory'
import {
  DEFAULT_RULES,
  STARTING_BANKROLL,
  TABLE_MIN,
} from '../game/payouts'

// Animation cadence (ms).
const DEAL_GAP = 360
const DEALER_GAP = 620
const REVEAL_GAP = 480

export interface GameState {
  mode: GameMode
  phase: Phase
  bankroll: number
  mainBet: number
  sideBets: SideBets
  dealer: { cards: Card[] }
  hands: PlayerHand[]
  activeHandIndex: number
  insuranceBet: number
  insuranceOffered: boolean
  sideResults: SideBetResult[]
  roundMoves: RoundMove[]
  message: string
  /** Net bankroll change accumulated across the current round (for the result banner). */
  roundNet: number
  /** Realized session profit/loss, updated once per round at settlement. */
  sessionNet: number
  loans: PaydayLoan[]
  /** Finance charges already paid, tracked separately from outstanding charges. */
  paidLoanChargeCents: number
  showResult: boolean
  penetration: number
  shuffling: boolean
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

function makeInitialState(mode: GameMode = 'classic'): GameState {
  return {
    mode,
    phase: 'betting',
    bankroll: STARTING_BANKROLL,
    mainBet: 0,
    sideBets: { ...EMPTY_SIDE_BETS },
    dealer: { cards: [] },
    hands: [],
    activeHandIndex: 0,
    insuranceBet: 0,
    insuranceOffered: false,
    sideResults: [],
    roundMoves: [],
    message: 'Place your bets',
    roundNet: 0,
    sessionNet: 0,
    loans: [],
    paidLoanChargeCents: 0,
    showResult: false,
    penetration: 0,
    shuffling: false,
  }
}

function startBetting(s: GameState, mode = s.mode, penetration = s.penetration): GameState {
  return {
    ...makeInitialState(mode),
    bankroll: s.bankroll,
    sessionNet: s.sessionNet,
    loans: s.loans,
    paidLoanChargeCents: s.paidLoanChargeCents,
    penetration,
  }
}

function loanRepaymentCapacity(s: GameState): number {
  const committed = s.phase === 'betting' ? s.mainBet + sideBetTotal(s.sideBets) : 0
  return Math.max(0, Math.floor((s.bankroll - committed) * 100 + 1e-8))
}

function maxMadnessDouble(hand: PlayerHand, bankroll: number): number {
  return Math.max(0, Math.floor(Math.min(hand.bet, bankroll) * 100 + 1e-8) / 100)
}

function insuranceLimit(state: GameState): number {
  const halfBet = state.mainBet / 2
  if (state.mode === 'doubleDownMadness') {
    return Math.floor(Math.min(halfBet, state.bankroll) * 100 + 1e-8) / 100
  }
  return Math.min(Math.floor(halfBet), state.bankroll)
}

function dealerNatural(cards: Card[]): boolean {
  if (cards.length < 2) return false
  const faceUp = cards.map((c) => ({ ...c, faceDown: false }))
  return handValue(faceUp).blackjack
}

function dealerShouldHit(cards: Card[], rules: Rules): boolean {
  const faceUp = cards.map((c) => ({ ...c, faceDown: false }))
  const { total, soft } = handValue(faceUp)
  if (total < 17) return true
  if (total === 17 && soft && rules.hitSoft17) return true
  return false
}

export function useBlackjack(
  settings: Pick<Rules, 'numDecks' | 'hitSoft17'> = DEFAULT_RULES,
  madnessDecks = 6,
) {
  const [state, setStateRaw] = useState<GameState>(makeInitialState)
  const [history, setHistory] = useState(loadRoundHistory)
  const [actionPending, setActionPending] = useState(false)
  const [loanClock, setLoanClock] = useState(() => performance.now())
  const stateRef = useRef<GameState>(state)
  const shoeRef = useRef<Shoe | undefined>(undefined)
  const handIdRef = useRef(0)
  const busyRef = useRef(false)
  const lastBetsRef = useRef<Partial<Record<GameMode, { main: number; side: SideBets }>>>({})

  useEffect(() => {
    function syncHistory({ key, newValue, storageArea }: StorageEvent) {
      if (storageArea !== localStorage) return
      if (key === null) {
        setHistory([])
        return
      }
      if (!key.startsWith(HISTORY_KEY_PREFIX)) return
      const id = key.slice(HISTORY_KEY_PREFIX.length)
      const round = readRoundReceipt(key, newValue)
      setHistory((rounds) => {
        const rest = rounds.filter((entry) => entry.id !== id)
        return round ? [round, ...rest].sort((a, b) => b.finishedAt - a.finishedAt) : rest
      })
    }
    window.addEventListener('storage', syncHistory)
    return () => window.removeEventListener('storage', syncHistory)
  }, [])

  const madness = state.mode === 'doubleDownMadness'
  const freeBet = state.mode === 'freeBet'
  const rules: Rules = useMemo(() => ({
    ...DEFAULT_RULES,
    ...settings,
    mode: state.mode,
    numDecks: madness ? madnessDecks : settings.numDecks,
    hitSoft17: madness || settings.hitSoft17,
    maxSplitHands: madness ? 1 : DEFAULT_RULES.maxSplitHands,
    doubleAfterSplit: !madness && DEFAULT_RULES.doubleAfterSplit,
  }), [madness, madnessDecks, settings, state.mode])

  if (!shoeRef.current) shoeRef.current = new Shoe(rules.numDecks)

  const commit = useCallback((next: GameState) => {
    stateRef.current = next
    setStateRaw(next)
  }, [])

  const update = useCallback(
    (fn: (s: GameState) => GameState) => {
      commit(fn(stateRef.current))
    },
    [commit],
  )

  const newHand = useCallback((bet: number, fromSplit = false): PlayerHand => {
    return {
      id: `h${handIdRef.current++}`,
      cards: [],
      bet,
      freeAmount: 0,
      freeBetTokens: 0,
      done: false,
      doubled: false,
      splitAces: false,
      fromSplit,
    }
  }, [])

  // ---- Card drawing helpers ----------------------------------------------

  const drawToPlayer = useCallback(
    (handIndex: number, move?: DrawMove) => {
      const card = shoeRef.current!.draw()
      update((s) => {
        const hands = s.hands.map((h, i) =>
          i === handIndex ? { ...h, cards: [...h.cards, card] } : h,
        )
        const roundMoves = move
          ? [...s.roundMoves, { ...move, handId: hands[handIndex].id, card }]
          : s.roundMoves
        return { ...s, hands, roundMoves, penetration: shoeRef.current!.penetration }
      })
      return card
    },
    [update],
  )

  const drawToDealer = useCallback(
    (faceDown = false) => {
      const card = shoeRef.current!.draw(faceDown)
      update((s) => ({
        ...s,
        dealer: { cards: [...s.dealer.cards, card] },
        penetration: shoeRef.current!.penetration,
      }))
      return card
    },
    [update],
  )

  const revealHole = useCallback(() => {
    update((s) => ({
      ...s,
      dealer: { cards: s.dealer.cards.map((c) => ({ ...c, faceDown: false })) },
    }))
  }, [update])

  // ---- Settlement ---------------------------------------------------------

  const settleOpeningSideBets = useCallback(() => {
    const s = stateRef.current
    const results = evaluateSideBets(s.hands[0].cards, s.dealer.cards[0], s.sideBets)
    if (results.length === 0) return false
    update((st) => ({
      ...st,
      sideResults: [...st.sideResults, ...results],
      bankroll: st.bankroll + results.reduce((sum, result) => sum + result.bet + result.net, 0),
      roundNet: st.roundNet + results.reduce((sum, result) => sum + result.net, 0),
    }))
    return true
  }, [update])

  const finishRound = useCallback((hands: PlayerHand[], payouts: number, net: number, message: string) => {
    const s = stateRef.current
    const { total, blackjack } = handValue(s.dealer.cards)
    // Madness can end before the player gets a second card.
    const incompleteOpeningResults = s.mode === 'doubleDownMadness' && hands[0].cards.length < 2
      ? evaluateSideBets(hands[0].cards, s.dealer.cards[0], s.sideBets, blackjack ? 'refund' : 'loss')
      : []
    const closingSideResults = [
      ...incompleteOpeningResults,
      ...evaluatePush22(total, s.sideBets.push22),
      ...evaluatePotOfGold(countFreeBetTokens(hands), blackjack, s.sideBets.potOfGold),
    ]
    const sideResults = [...s.sideResults, ...closingSideResults]
    const roundNet = s.roundNet + net + closingSideResults.reduce((sum, result) => sum + result.net, 0)
    const sideReturn = closingSideResults.reduce((sum, result) => sum + result.bet + result.net, 0)
    commit({
      ...s,
      hands,
      sideResults,
      bankroll: s.bankroll + payouts + sideReturn,
      roundNet,
      sessionNet: s.sessionNet + roundNet,
      phase: 'roundOver',
      showResult: true,
      shuffling: false,
      message,
    })

    const finishedAt = Date.now()
    const receipt: RoundReceipt = {
      id: `${finishedAt}-${Math.random().toString(36).slice(2)}`,
      finishedAt,
      mode: s.mode,
      dealerCards: s.dealer.cards,
      hands,
      moves: s.roundMoves,
      sideResults,
      insuranceBet: s.insuranceBet,
      net: roundNet,
    }
    storeRoundReceipt(receipt)
    setHistory((rounds) => [receipt, ...rounds])
  }, [commit])

  const settle = useCallback(() => {
    const s = stateRef.current
    const dealerTotal = handValue(s.dealer.cards).total
    const dealerBust = dealerTotal > 21
    const dealer22Push = (freeBet || madness) && dealerTotal === 22

    let payouts = 0
    let net = 0
    const hands = s.hands.map((h) => {
      if (h.outcome === 'blackjack') return h // Already paid before dealer play.
      const playerTotal = handValue(h.cards).total
      // A winning hand returns the player's stake plus even money on the full
      // wager (player stake + casino free amount).
      const winReturn = 2 * h.bet + h.freeAmount
      const winNet = h.bet + h.freeAmount
      if (playerTotal > 21) {
        net -= h.bet // free amount costs nothing when it loses
        return { ...h, outcome: 'bust' as const, net: -h.bet, done: true }
      }
      if (dealer22Push) {
        payouts += h.bet // push: return the player's stake only
        return { ...h, outcome: 'push' as const, net: 0, done: true }
      }
      if (dealerBust || playerTotal > dealerTotal) {
        payouts += winReturn
        net += winNet
        return { ...h, outcome: 'win' as const, net: winNet, done: true }
      }
      if (playerTotal < dealerTotal) {
        net -= h.bet
        return { ...h, outcome: 'lose' as const, net: -h.bet, done: true }
      }
      payouts += h.bet // push: return stake
      return { ...h, outcome: 'push' as const, net: 0, done: true }
    })

    const blackjack = hands.find((h) => h.outcome === 'blackjack')
    const message = blackjack
      ? `Blackjack! Pays ${blackjackOdds(blackjackPayout(blackjack.cards, rules))}`
      : net > 0 ? 'You win!' : net < 0 ? 'Dealer wins' : dealer22Push ? 'Dealer 22 pushes' : 'Push'
    finishRound(hands, payouts, net, message)
  }, [finishRound, freeBet, madness, rules])

  // ---- Dealer turn --------------------------------------------------------

  const dealerTurn = useCallback(async () => {
    update((s) => ({ ...s, phase: 'dealerTurn', message: "Dealer's turn" }))
    revealHole()
    await sleep(REVEAL_GAP)

    const { hands, sideBets } = stateRef.current
    if (sideBets.push22 > 0 || hands.some((h) => !h.outcome && !isBust(h.cards))) {
      while (dealerShouldHit(stateRef.current.dealer.cards, rules)) {
        await sleep(DEALER_GAP)
        drawToDealer(false)
      }
      await sleep(DEALER_GAP)
    }
    settle()
  }, [drawToDealer, revealHole, rules, settle, update])

  // ---- Advancing through player hands -------------------------------------

  const advanceHand = useCallback(async () => {
    // Find the next playable hand.
    let idx = stateRef.current.hands.findIndex((h) => !h.done)
    while (idx !== -1) {
      // A freshly created split hand has a single card; deal its second card.
      if (stateRef.current.hands[idx].fromSplit && stateRef.current.hands[idx].cards.length === 1) {
        update((s) => ({ ...s, activeHandIndex: idx }))
        await sleep(DEAL_GAP)
        drawToPlayer(idx, { type: 'splitDraw' })
        await sleep(DEAL_GAP)
        const hand = stateRef.current.hands[idx]
        const total = handValue(hand.cards).total
        if (hand.splitAces || total >= 21) {
          update((s) => ({
            ...s,
            hands: s.hands.map((h, i) => (i === idx ? { ...h, done: true } : h)),
          }))
          idx = stateRef.current.hands.findIndex((h) => !h.done)
          continue
        }
      }
      update((s) => ({
        ...s,
        phase: 'playerTurn',
        activeHandIndex: idx,
        message:
          s.hands.length > 1 ? `Playing hand ${idx + 1}` : 'Your move',
      }))
      return
    }
    // No playable hands remain.
    await dealerTurn()
  }, [dealerTurn, drawToPlayer, update])

  // ---- Opening resolution (peek, naturals) --------------------------------

  const payBlackjack = useCallback(async (hand: PlayerHand) => {
    const payout = blackjackPayout(hand.cards, rules)
    const win = hand.bet * payout
    const message = `Blackjack! Pays ${blackjackOdds(payout)}`
    const hands: PlayerHand[] = [{ ...hand, outcome: 'blackjack', net: win, done: true }]

    update((s) => ({
      ...s,
      hands,
      bankroll: s.bankroll + hand.bet + win,
      roundNet: s.roundNet + win,
      phase: 'settle',
      message,
    }))
    if (stateRef.current.sideBets.push22 > 0) {
      await dealerTurn()
      return
    }

    revealHole()
    await sleep(REVEAL_GAP)
    finishRound(hands, 0, 0, message)
  }, [dealerTurn, finishRound, revealHole, rules, update])

  const finishOpening = useCallback(async () => {
    const s = stateRef.current
    const dealerUp = s.dealer.cards[0]
    const peekable = dealerUp.rank === 'A' || handValue([dealerUp]).total === 10

    if (peekable && dealerNatural(s.dealer.cards)) {
      revealHole()
      await sleep(REVEAL_GAP)
      const cur = stateRef.current
      let payouts = 0
      let net = 0
      const hands = cur.hands.map((h) => {
        if (isNaturalBlackjack(h.cards, h.fromSplit)) {
          payouts += h.bet // push, return stake
          return { ...h, outcome: 'push' as const, net: 0, done: true }
        }
        net -= h.bet
        return { ...h, outcome: 'lose' as const, net: -h.bet, done: true }
      })
      // Insurance pays 2:1 (returns stake + 2x).
      if (cur.insuranceBet > 0) {
        payouts += cur.insuranceBet * 3
        net += cur.insuranceBet * 2
      }
      finishRound(hands, payouts, net, 'Dealer has Blackjack')
      return
    }

    // No dealer blackjack. A funded insurance bet (if any) is already lost.
    if (s.insuranceBet > 0) {
      update((st) => ({ ...st, roundNet: st.roundNet - st.insuranceBet }))
    }

    // Player natural blackjack pays immediately (single, unsplit hand).
    const onlyHand = stateRef.current.hands[0]
    if (
      stateRef.current.hands.length === 1 &&
      isNaturalBlackjack(onlyHand.cards, onlyHand.fromSplit)
    ) {
      await payBlackjack(onlyHand)
      return
    }

    await advanceHand()
  }, [advanceHand, finishRound, payBlackjack, revealHole, update])

  // ---- Insurance ----------------------------------------------------------

  const takeInsurance = useCallback(
    async (amount?: number) => {
      const s = stateRef.current
      if (s.phase !== 'insurance') return
      const max = insuranceLimit(s)
      const bet = Math.max(0, Math.min(amount ?? max, max))
      update((st) => ({
        ...st,
        bankroll: st.bankroll - bet,
        insuranceBet: bet,
        roundMoves: [...st.roundMoves, { type: 'insurance', wager: bet }],
        phase: 'dealing',
        message: bet > 0 ? `Insurance: $${bet}` : 'Insurance declined',
      }))
      await sleep(REVEAL_GAP)
      await finishOpening()
    },
    [finishOpening, update],
  )

  const declineInsurance = useCallback(async () => {
    const s = stateRef.current
    if (s.phase !== 'insurance') return
    update((st) => ({
      ...st,
      phase: 'dealing',
      message: 'Insurance declined',
      roundMoves: [...st.roundMoves, { type: 'insurance', wager: 0 }],
    }))
    await sleep(200)
    await finishOpening()
  }, [finishOpening, update])

  // ---- Deal ---------------------------------------------------------------

  const deal = useCallback(async () => {
    const s = stateRef.current
    if (s.phase !== 'betting') return

    const stake = s.mainBet + sideBetTotal(s.sideBets)
    if (s.mainBet < TABLE_MIN) {
      update((st) => ({ ...st, message: `Minimum main bet is $${TABLE_MIN}` }))
      return
    }
    if (stake > s.bankroll) {
      update((st) => ({ ...st, message: 'Not enough chips for that wager' }))
      return
    }

    lastBetsRef.current[s.mode] = { main: s.mainBet, side: { ...s.sideBets } }

    // Rebuild the shoe if the deck count changed, or reshuffle behind the cut card.
    let shuffling = false
    if (shoeRef.current!.decks !== rules.numDecks) {
      shoeRef.current = new Shoe(rules.numDecks)
      shuffling = true
    } else if (shoeRef.current!.needsReshuffle) {
      shoeRef.current!.reset()
      shuffling = true
    }

    commit({
      ...s,
      phase: 'dealing',
      dealer: { cards: [] },
      hands: [newHand(s.mainBet)],
      activeHandIndex: 0,
      insuranceBet: 0,
      insuranceOffered: false,
      sideResults: [],
      roundMoves: [],
      roundNet: 0,
      showResult: false,
      shuffling,
      bankroll: s.bankroll - stake,
      message: shuffling ? 'Shuffling…' : 'Dealing…',
      penetration: shoeRef.current!.penetration,
    })

    if (shuffling) await sleep(500)
    await sleep(DEAL_GAP)
    if (madness) drawToDealer()
    else drawToPlayer(0)
    await sleep(DEAL_GAP)
    if (madness) {
      drawToPlayer(0)
    } else {
      drawToDealer()
      await sleep(DEAL_GAP)
      drawToPlayer(0)
    }
    await sleep(DEAL_GAP)
    drawToDealer(true)
    await sleep(DEAL_GAP)
    update((st) => ({
      ...st,
      roundMoves: [{ type: 'deal', cards: st.hands[0].cards, dealerUp: st.dealer.cards[0], wager: st.mainBet }],
    }))

    // Madness gets its second player card on a hit or double.
    if (!madness && settleOpeningSideBets()) await sleep(REVEAL_GAP)

    // Insurance offer when the dealer shows an Ace.
    const opening = stateRef.current
    if (opening.dealer.cards[0].rank === 'A' && insuranceLimit(opening) > 0) {
      update((st) => ({
        ...st,
        phase: 'insurance',
        insuranceOffered: true,
        message: 'Insurance? Dealer shows an Ace',
      }))
      return // wait for the player's insurance decision
    }

    await finishOpening()
  }, [commit, drawToDealer, drawToPlayer, finishOpening, madness, newHand, rules.numDecks, settleOpeningSideBets, update])

  // ---- Player actions -----------------------------------------------------

  const endHand = useCallback(async (idx: number) => {
    update((s) => ({
      ...s,
      hands: s.hands.map((h, i) => (i === idx ? { ...h, done: true } : h)),
    }))
    await advanceHand()
  }, [advanceHand, update])

  const playCard = useCallback(async (idx: number, move: Extract<DrawMove, { type: 'hit' | 'double' }>) => {
    drawToPlayer(idx, move)
    await sleep(DEAL_GAP)
    const hand = stateRef.current.hands[idx]
    const { total, blackjack } = handValue(hand.cards)

    if (madness && hand.cards.length === 2 && settleOpeningSideBets()) await sleep(REVEAL_GAP)

    if (madness && blackjack) {
      await payBlackjack(hand)
      return
    }

    const aceStart = madness && hand.cards[0].rank === 'A'
    const classicEnd = !madness && (move.type === 'double' || total === 21)
    if (classicEnd || aceStart || total > 21) {
      await endHand(idx)
    }
  }, [drawToPlayer, endHand, madness, payBlackjack, settleOpeningSideBets])

  const hit = useCallback(async () => {
    if (stateRef.current.phase !== 'playerTurn') return
    await playCard(stateRef.current.activeHandIndex, { type: 'hit' })
  }, [playCard])

  const stand = useCallback(async () => {
    const s = stateRef.current
    if (s.phase !== 'playerTurn') return
    const handId = s.hands[s.activeHandIndex].id
    update((st) => ({ ...st, roundMoves: [...st.roundMoves, { type: 'stand', handId }] }))
    await endHand(s.activeHandIndex)
  }, [endHand, update])

  const double = useCallback(async (amount?: number) => {
    if (stateRef.current.phase !== 'playerTurn') return
    const s = stateRef.current
    const idx = s.activeHandIndex
    const hand = s.hands[idx]
    if (hand.done || (!madness && (hand.cards.length !== 2 || hand.splitAces))) return
    if (hand.fromSplit && !rules.doubleAfterSplit) return

    const maxWager = madness ? maxMadnessDouble(hand, s.bankroll) : hand.bet || hand.freeAmount
    const wager = madness && amount !== undefined
      ? Math.min(Math.round(amount * 100) / 100, maxWager)
      : maxWager
    if (!Number.isFinite(wager) || wager <= 0) return
    const free = freeBet && isFreeDoubleEligible(hand.cards)

    update((st) => ({
      ...st,
      // A free double costs nothing; a paid double matches the wager.
      bankroll: st.bankroll - (free ? 0 : wager),
      hands: st.hands.map((h, i) =>
        i === idx
          ? free
            ? { ...h, freeAmount: h.freeAmount + wager, freeBetTokens: h.freeBetTokens + 1, doubled: true }
            : { ...h, bet: h.bet + wager, doubled: true }
          : h,
      ),
    }))
    await playCard(idx, { type: 'double', wager, free })
  }, [freeBet, madness, playCard, rules.doubleAfterSplit, update])

  const split = useCallback(async () => {
    if (stateRef.current.phase !== 'playerTurn' || madness) return
    const s = stateRef.current
    const idx = s.activeHandIndex
    const hand = s.hands[idx]
    const wager = hand.bet > 0 ? hand.bet : hand.freeAmount
    const freeSplit = freeBet && isFreeSplitEligible(hand.cards[0].rank)
    if (
      hand.cards.length !== 2 ||
      hand.cards[0].rank !== hand.cards[1].rank ||
      s.hands.length >= rules.maxSplitHands
    ) {
      return
    }
    const isAces = hand.cards[0].rank === 'A'
    // Reuse the original hand's id for the first split hand so its React subtree
    // is preserved and its existing card doesn't replay the deal animation.
    const handA: PlayerHand = {
      ...hand,
      cards: [hand.cards[0]],
      splitAces: isAces,
      fromSplit: true,
      done: false,
      doubled: false,
    }
    // Free split: the casino funds the new hand. Paid split: the player matches.
    const handB = newHand(0, true)
    handB.cards = [hand.cards[1]]
    handB.splitAces = isAces
    handB.bet = freeSplit ? 0 : wager
    handB.freeAmount = freeSplit ? wager : 0
    handB.freeBetTokens = freeSplit ? 1 : 0

    update((st) => {
      const hands = [...st.hands]
      hands.splice(idx, 1, handA, handB)
      return {
        ...st,
        hands,
        roundMoves: [...st.roundMoves, {
          type: 'split', cards: hand.cards, handId: hand.id, newHandId: handB.id, wager, free: freeSplit,
        }],
        bankroll: st.bankroll - (freeSplit ? 0 : wager),
        message: freeSplit ? 'Free Split!' : 'Split!',
      }
    })

    // Deal the second card to the first split hand.
    await sleep(DEAL_GAP)
    drawToPlayer(idx, { type: 'splitDraw' })
    await sleep(DEAL_GAP)
    const dealt = stateRef.current.hands[idx]
    const total = handValue(dealt.cards).total
    if (dealt.splitAces || total >= 21) {
      update((st) => ({
        ...st,
        hands: st.hands.map((h, i) => (i === idx ? { ...h, done: true } : h)),
      }))
      await advanceHand()
    } else {
      update((st) => ({ ...st, activeHandIndex: idx, phase: 'playerTurn' }))
    }
  }, [
    advanceHand,
    drawToPlayer,
    newHand,
    freeBet,
    madness,
    rules.maxSplitHands,
    update,
  ])

  // ---- Betting (only in the betting phase) --------------------------------

  const addToMain = useCallback(
    (amount: number) => {
      update((s) => {
        if (s.phase !== 'betting') return s
        const committed = s.mainBet + sideBetTotal(s.sideBets)
        // No table maximum — the only cap is your available bankroll.
        const room = Math.min(amount, s.bankroll - committed)
        if (room <= 0) return s
        return { ...s, mainBet: s.mainBet + room, showResult: false }
      })
    },
    [update],
  )

  const addToSide = useCallback(
    (key: SideBetKey, amount: number) => {
      update((s) => {
        if (s.phase !== 'betting' || !SIDE_BETS_BY_MODE[s.mode].includes(key)) return s
        const committed = s.mainBet + sideBetTotal(s.sideBets)
        // Keep the main-bet minimum available while a TriLux wager is staged.
        const mainReserve = key === 'trilock' || s.sideBets.trilock > 0
          ? Math.max(0, TABLE_MIN - s.mainBet)
          : 0
        const room = Math.min(amount, s.bankroll - committed - mainReserve)
        if (room <= 0) return s
        return {
          ...s,
          sideBets: { ...s.sideBets, [key]: s.sideBets[key] + room },
          showResult: false,
        }
      })
    },
    [update],
  )

  const allIn = useCallback(() => {
    update((s) => {
      if (s.phase !== 'betting') return s
      const committed = s.mainBet + sideBetTotal(s.sideBets)
      const room = s.bankroll - committed
      if (room <= 0) return s
      return { ...s, mainBet: s.mainBet + room, showResult: false }
    })
  }, [update])

  const clearBets = useCallback(() => {
    update((s) =>
      s.phase === 'betting'
        ? { ...s, mainBet: 0, sideBets: { ...EMPTY_SIDE_BETS } }
        : s,
    )
  }, [update])

  const repeatBet = useCallback(() => {
    update((s) => {
      const lastBets = lastBetsRef.current[s.mode]
      if (s.phase !== 'betting' || !lastBets) return s
      const { main, side } = lastBets
      if (main + sideBetTotal(side) > s.bankroll) return s
      return { ...s, mainBet: main, sideBets: { ...side }, showResult: false }
    })
  }, [update])

  const nextRound = useCallback(() => {
    update((s) => s.phase === 'roundOver' ? startBetting(s) : s)
  }, [update])

  const selectMode = useCallback((mode: GameMode) => {
    const s = stateRef.current
    if (busyRef.current || mode === s.mode || (s.phase !== 'betting' && s.phase !== 'roundOver')) return
    shoeRef.current = new Shoe(mode === 'doubleDownMadness' ? madnessDecks : settings.numDecks)
    commit(startBetting(s, mode, 0))
  }, [commit, madnessDecks, settings.numDecks])

  const dismissResult = useCallback(() => {
    update((s) => ({ ...s, showResult: false }))
  }, [update])

  // Reset balances, debt, session net and history, and deal from a fresh shoe.
  const resetGame = useCallback(() => {
    if (busyRef.current) return
    lastBetsRef.current = {}
    shoeRef.current = new Shoe(rules.numDecks)
    clearRoundHistory()
    setHistory([])
    commit(makeInitialState(stateRef.current.mode))
  }, [commit, rules.numDecks])

  const addFunds = useCallback(
    (amount: number) => {
      update((s) => ({ ...s, bankroll: s.bankroll + amount }))
    },
    [update],
  )

  // ---- Loans --------------------------------------------------------------

  const takeLoan = useCallback(
    (amount: number) => {
      if (!Number.isInteger(amount) || amount < PAYDAY_MIN || amount > PAYDAY_MAX) return
      const now = performance.now()
      update((s) => {
        if (s.phase !== 'betting' && s.phase !== 'roundOver') return s
        return {
          ...s,
          bankroll: s.bankroll + amount,
          loans: [...s.loans, openPaydayLoan(amount, now)],
          message: `Borrowed ${formatLoanAmount(amount * 100)}. Interest is accruing.`,
        }
      })
      setLoanClock(now)
    },
    [update],
  )

  const repayLoan = useCallback(() => {
    const now = performance.now()
    update((s) => {
      if (s.phase !== 'betting' && s.phase !== 'roundOver') return s
      const { remainingLoans, paidCents, paidChargeCents } = repayPaydayLoans(s.loans, loanRepaymentCapacity(s), now)
      if (paidCents <= 0) return s
      return {
        ...s,
        bankroll: s.bankroll - paidCents / 100,
        loans: remainingLoans,
        paidLoanChargeCents: s.paidLoanChargeCents + paidChargeCents,
        message: remainingLoans.length === 0 ? 'Loan balance paid in full' : `Repaid ${formatLoanAmount(paidCents)}`,
      }
    })
    setLoanClock(now)
  }, [update])

  const hasLoans = state.loans.length > 0
  useEffect(() => {
    if (!hasLoans) return
    const id = setInterval(() => setLoanClock(performance.now()), 1000)
    return () => clearInterval(id)
  }, [hasLoans])

  const loan = summarizePaydayLoans(state.loans, loanClock)

  // ---- Re-entrancy lock ---------------------------------------------------
  // One in-flight action holds the lock for its entire promise chain (including
  // the dealer's turn and settlement), so rapid clicks during animations can't
  // double-act. The lock releases exactly when control returns to the player.
  const locked = useMemo(() => {
    const withLock =
      <A extends unknown[]>(fn: (...a: A) => Promise<void>) =>
      async (...a: A) => {
        if (busyRef.current) return
        busyRef.current = true
        setActionPending(true)
        try {
          await fn(...a)
        } finally {
          busyRef.current = false
          setActionPending(false)
        }
      }
    return {
      deal: withLock(deal),
      hit: withLock(hit),
      stand: withLock(stand),
      double: withLock(double),
      split: withLock(split),
      takeInsurance: withLock(takeInsurance),
      declineInsurance: withLock(declineInsurance),
    }
  }, [deal, hit, stand, double, split, takeInsurance, declineInsurance])

  // ---- Derived helpers ----------------------------------------------------

  const activeHand = state.hands[state.activeHandIndex]
  const dealerUp = state.dealer.cards[0]
  const canAct = state.phase === 'playerTurn' && activeHand && !activeHand.done
  const maxDoubleAmount = canAct && madness ? maxMadnessDouble(activeHand, state.bankroll) : 0

  const doubleIsFree = useMemo(() => {
    if (!canAct) return false
    return (
      freeBet &&
      activeHand.cards.length === 2 &&
      !activeHand.splitAces &&
      (!activeHand.fromSplit || rules.doubleAfterSplit) &&
      isFreeDoubleEligible(activeHand.cards)
    )
  }, [activeHand, canAct, freeBet, rules.doubleAfterSplit])

  const canDouble = useMemo(() => {
    if (!canAct) return false
    if (madness) return maxDoubleAmount > 0
    if (activeHand.cards.length !== 2 || activeHand.splitAces) return false
    if (activeHand.fromSplit && !rules.doubleAfterSplit) return false
    // No-limit sandbox: doubling is always allowed (bankroll may go negative).
    return true
  }, [activeHand, canAct, madness, maxDoubleAmount, rules.doubleAfterSplit])

  const splitIsFree = useMemo(() => {
    if (!canAct) return false
    return (
      freeBet &&
      activeHand.cards.length === 2 &&
      activeHand.cards[0].rank === activeHand.cards[1].rank &&
      state.hands.length < rules.maxSplitHands &&
      isFreeSplitEligible(activeHand.cards[0].rank)
    )
  }, [activeHand, canAct, freeBet, rules.maxSplitHands, state.hands.length])

  const canSplit = useMemo(() => {
    if (!canAct || madness) return false
    if (
      activeHand.cards.length !== 2 ||
      activeHand.cards[0].rank !== activeHand.cards[1].rank ||
      state.hands.length >= rules.maxSplitHands
    ) {
      return false
    }
    // No-limit sandbox: splitting a pair is always allowed (bankroll may go negative).
    return true
  }, [activeHand, canAct, madness, rules.maxSplitHands, state.hands.length])

  const advice = useMemo<Advice | null>(() => {
    if (!canAct || !dealerUp || isBust(activeHand.cards)) return null
    if (madness) return madnessStrategy(activeHand.cards, dealerUp, canDouble)
    return basicStrategy(activeHand.cards, dealerUp, {
      canDouble,
      canSplit,
      hitSoft17: rules.hitSoft17,
    })
  }, [activeHand, canAct, canDouble, canSplit, dealerUp, madness, rules.hitSoft17])

  return {
    state,
    history,
    rules,
    // lifecycle
    deal: locked.deal,
    nextRound,
    selectMode,
    dismissResult,
    resetGame,
    // player actions
    hit: locked.hit,
    stand: locked.stand,
    double: locked.double,
    split: locked.split,
    takeInsurance: locked.takeInsurance,
    declineInsurance: locked.declineInsurance,
    // betting
    addToMain,
    addToSide,
    allIn,
    clearBets,
    repeatBet,
    addFunds,
    // loans
    loan: { ...loan, repayableCents: Math.min(loan.payoffCents, loanRepaymentCapacity(state)) },
    takeLoan,
    repayLoan,
    // derived
    canDouble,
    canSplit,
    doubleIsFree,
    splitIsFree,
    advice,
    actionPending,
    maxDoubleAmount,
    maxInsuranceAmount: insuranceLimit(state),
    penetration: shoeRef.current.decks === rules.numDecks ? state.penetration : 0,
  }
}

export type BlackjackApi = ReturnType<typeof useBlackjack>
