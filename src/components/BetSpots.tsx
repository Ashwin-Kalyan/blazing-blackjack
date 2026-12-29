import type { SideBetKey } from '../types'
import type { BlackjackApi } from '../hooks/useBlackjack'
import { countFreeBetTokens } from '../game/freeBet'
import { FORTUNE_PAYOUTS, POT_OF_GOLD_PAYTABLE, PUSH_22_ODDS, TRILUX_PAYOUTS } from '../game/payouts'
import { SIDE_BETS_BY_MODE } from '../game/sideBets'
import { ChipStack, GoldToken } from './Chips'
import './BetSpots.css'

interface BetSpotsProps {
  api: BlackjackApi
  selectedChip: number
}

const mainBetCurrency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

const SIDE_SPOTS: Record<SideBetKey, { label: string; top: string }> = {
  trilock: { label: 'TriLux', top: `${TRILUX_PAYOUTS.straightFlush.odds}:1` },
  fortune: { label: 'Fortune', top: `${FORTUNE_PAYOUTS.suitedSevens.odds}:1` },
  blazing: { label: 'Blazing 7s', top: '1000:1' },
  push22: { label: 'Push 22', top: `${PUSH_22_ODDS}:1` },
  potOfGold: { label: 'Pot of Gold', top: `${POT_OF_GOLD_PAYTABLE[0].odds}:1` },
}

/** Original stylized emblems for each proprietary side bet. */
function SideBetLogo({ which }: { which: SideBetKey }) {
  if (which === 'push22') {
    return <span className="push22-mark" aria-hidden>22</span>
  }
  if (which === 'potOfGold') {
    return <GoldToken />
  }
  if (which === 'trilock') {
    // TriLux mark — a beveled blue triangular frame.
    return (
      <svg className="sb-logo" viewBox="0 0 48 48" aria-hidden>
        <defs>
          <linearGradient id="triLuxGrad" x1="0" y1="0" x2="0.3" y2="1">
            <stop offset="0" stopColor="#9fd0f0" />
            <stop offset="0.5" stopColor="#3f86c4" />
            <stop offset="1" stopColor="#1b5187" />
          </linearGradient>
        </defs>
        <path
          d="M24 3 L45 43 L3 43 Z M24 16 L34 37 L14 37 Z"
          fill="url(#triLuxGrad)"
          fillRule="evenodd"
          stroke="#143f68"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        {/* top-edge highlight */}
        <path d="M24 6 L41.5 39.5" fill="none" stroke="#cfe8fb" strokeWidth="1" opacity="0.55" />
      </svg>
    )
  }
  if (which === 'fortune') {
    // Fortune mark — a gold Chinese prosperity coin with a square hole.
    return (
      <svg className="sb-logo" viewBox="0 0 48 48" aria-hidden>
        <defs>
          <radialGradient id="forCoin" cx="0.42" cy="0.34" r="0.75">
            <stop offset="0" stopColor="#ffe9b0" />
            <stop offset="0.55" stopColor="#e8be57" />
            <stop offset="1" stopColor="#bd8a2c" />
          </radialGradient>
          <mask id="forHole">
            <rect width="48" height="48" fill="#fff" />
            <rect x="17.5" y="17.5" width="13" height="13" rx="2.5" fill="#000" />
          </mask>
        </defs>
        {/* red accent ring */}
        <circle cx="24" cy="24" r="21" fill="none" stroke="#c4382b" strokeWidth="2.2" />
        {/* coin body with punched square hole */}
        <g mask="url(#forHole)">
          <circle cx="24" cy="24" r="18.5" fill="url(#forCoin)" />
        </g>
        <circle cx="24" cy="24" r="18.5" fill="none" stroke="#9a6b1a" strokeWidth="2" />
        <rect
          x="17.5"
          y="17.5"
          width="13"
          height="13"
          rx="2.5"
          fill="none"
          stroke="#9a6b1a"
          strokeWidth="1.6"
        />
      </svg>
    )
  }
  // Blazing 7s mark — three flaming sevens.
  return (
    <svg className="sb-logo" viewBox="0 0 48 48" aria-hidden>
      <defs>
        <linearGradient id="blaze7" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe39c" />
          <stop offset="0.45" stopColor="#ff8a3d" />
          <stop offset="1" stopColor="#ff2f23" />
        </linearGradient>
      </defs>
      {/* flame tips rising off each seven */}
      <g fill="url(#blaze7)">
        <path d="M14 18 C11 13 12 8 14 5 C16 8 17 14 14 18 Z" />
        <path d="M24 17 C20 11 22 5 24 2 C26 5 28 11 24 17 Z" />
        <path d="M34 18 C31 13 32 8 34 5 C36 8 37 14 34 18 Z" />
      </g>
      <text
        x="24"
        y="40"
        textAnchor="middle"
        fontFamily="'Cinzel', serif"
        fontWeight="900"
        fontSize="19"
        letterSpacing="-1"
        fill="url(#blaze7)"
        stroke="#7a1410"
        strokeWidth="0.6"
      >
        777
      </text>
    </svg>
  )
}

export function BetSpots({ api, selectedChip }: BetSpotsProps) {
  const { state, rules, addToMain, addToSide } = api
  const betting = state.phase === 'betting'
  const madness = rules.mode === 'doubleDownMadness'
  const freeBet = rules.mode === 'freeBet'
  const tokenCount = countFreeBetTokens(state.hands)
  const mainBetAmount = state.mainBet > 0 ? mainBetCurrency.format(state.mainBet) : null

  return (
    <div className="bet-spots">
      <div className={`side-spots ${freeBet ? 'free-bet-spots' : ''}`}>
        {SIDE_BETS_BY_MODE[rules.mode].map((key) => {
          const { label, top } = SIDE_SPOTS[key]
          const amount = state.sideBets[key]
          const result = state.sideResults.find((r) => r.key === key)
          const tokens = key === 'potOfGold' && amount > 0 && !betting
            ? `${tokenCount} ${tokenCount === 1 ? 'token' : 'tokens'}`
            : null
          return (
            <button
              key={key}
              type="button"
              className={`bet-spot side ${amount > 0 ? 'is-funded' : ''} ${
                result?.won ? 'is-won' : result && result.net < 0 ? 'is-lost' : ''
              }`}
              disabled={!betting}
              onClick={() => addToSide(key, selectedChip)}
              aria-label={`${label} side bet, pays up to ${top}${
                amount > 0 ? `, $${amount} placed` : ''
              }${tokens ? `, ${tokens}` : ''}`}
            >
              <SideBetLogo which={key} />
              <span className="spot-label">{label}</span>
              <span className="spot-top">{tokens ?? top}</span>
              {amount > 0 && <span className="spot-amount">${amount}</span>}
              <ChipStack amount={amount} />
              {result && (
                <span className="spot-result">
                  {result.won ? `${result.combo} +$${result.net}` : result.net === 0 ? 'stake returned' : 'no win'}
                </span>
              )}
            </button>
          )
        })}
      </div>

      <button
        type="button"
        className={`bet-spot main ${state.mainBet > 0 ? 'is-funded' : ''}`}
        disabled={!betting}
        onClick={() => addToMain(selectedChip)}
        aria-label={mainBetAmount ? `Main bet, ${mainBetAmount} placed` : 'Main bet'}
      >
        <span className="spot-label">MAIN BET</span>
        <span className="spot-top">{madness ? 'Suited blackjack pays 2:1' : 'Blackjack pays 3:2'}</span>
        {mainBetAmount && <span className="spot-amount big">{mainBetAmount}</span>}
        <ChipStack amount={state.mainBet} />
      </button>
    </div>
  )
}
