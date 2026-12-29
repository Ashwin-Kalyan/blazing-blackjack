import { useEffect, useRef } from 'react'
import type { BlackjackApi } from '../hooks/useBlackjack'
import type { Rules } from '../types'
import { DealerHand, PlayerHandView } from './Hand'
import { BetSpots } from './BetSpots'
import { ResultOverlay } from './ResultOverlay'
import { InsurancePrompt } from './InsurancePrompt'
import './Table.css'

interface TableProps {
  api: BlackjackApi
  selectedChip: number
}

/** The screen-printed felt graphics — the curved rules arc you see on a real table. */
function FeltPrint({ rules }: { rules: Rules }) {
  const madness = rules.mode === 'doubleDownMadness'
  const freeBet = rules.mode === 'freeBet'
  const heading = madness
    ? 'DOUBLE DOWN MADNESS'
    : freeBet ? 'FREE BET BLACKJACK' : 'BLACKJACK PAYS 3 TO 2'
  return (
    <svg
      className="felt-print"
      viewBox="0 0 1000 470"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden
    >
      <defs>
        <path id="bjArc" d="M 150 330 A 400 330 0 0 1 850 330" fill="none" />
      </defs>
      <text className={`fp-main ${madness ? 'long' : ''}`}>
        <textPath href="#bjArc" startOffset="50%" textAnchor="middle">
          {heading}
        </textPath>
      </text>
      <text className="fp-sub" x="500" y="378" textAnchor="middle">
        {madness
          ? 'DEALER HITS SOFT 17  ·  DEALER 22 PUSHES'
          : freeBet
          ? 'DEALER 22 PUSHES  ·  BJ PAYS 3:2'
          : `DEALER MUST ${rules.hitSoft17 ? 'HIT SOFT 17' : 'STAND ON ALL 17'}`}
      </text>
      <text className="fp-sub small" x="500" y="408" textAnchor="middle">
        INSURANCE PAYS 2 TO 1
      </text>
    </svg>
  )
}

/** Decorative dealer chip float (the tray of chips in front of the dealer). */
function DealerFloat() {
  const colors = ['chip-violet', 'chip-slate', 'chip-green', 'chip-red', 'chip-violet']
  return (
    <div className="dealer-float" aria-hidden>
      {colors.map((c, i) => (
        <span key={i} className={`float-stack ${c}`} />
      ))}
    </div>
  )
}

export function Table({ api, selectedChip }: TableProps) {
  const { state, rules } = api
  const madness = rules.mode === 'doubleDownMadness'
  const revealed = state.phase === 'dealerTurn' || state.phase === 'roundOver'
  const handsRef = useRef<HTMLDivElement>(null)
  const { activeHandIndex, hands } = state

  useEffect(() => {
    const lane = handsRef.current
    const hand = lane?.children[activeHandIndex]
    if (!lane || !hand || lane.scrollWidth <= lane.clientWidth) return
    const visible = lane.getBoundingClientRect()
    const active = hand.getBoundingClientRect()
    if (active.left < visible.left) lane.scrollLeft -= visible.left - active.left
    else if (active.right > visible.right) lane.scrollLeft += active.right - visible.right
  }, [activeHandIndex, hands.length])

  return (
    <div className={`table ${madness ? 'table-madness' : ''}`}>
      <div className="felt">
        <div className="felt-spotlight" />
        <FeltPrint rules={rules} />
        <DealerFloat />

        <div className="table-dealer">
          <DealerHand cards={state.dealer.cards} revealed={revealed} />
        </div>

        <div className="table-message">
          <span
            className={`message-pill ${state.shuffling ? 'shuffling' : ''}`}
            role="status"
            aria-live="polite"
          >
            {state.message}
          </span>
        </div>

        <div className="table-player">
          <div className="player-hands" ref={handsRef}>
            {hands.map((hand, i) => (
              <PlayerHandView
                key={hand.id}
                hand={hand}
                active={state.phase === 'playerTurn' && i === activeHandIndex}
                showResult={state.phase === 'roundOver' || (madness && hand.outcome === 'blackjack')}
                showDoubleMarker={!madness}
              />
            ))}
          </div>
        </div>

        <BetSpots api={api} selectedChip={selectedChip} />

        {state.phase === 'insurance' && <InsurancePrompt api={api} />}
        <ResultOverlay state={state} rules={rules} />
      </div>
    </div>
  )
}
