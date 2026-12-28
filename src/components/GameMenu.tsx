import { useEffect, useRef, useState } from 'react'
import type { GameMode } from '../types'

const GAMES: Record<GameMode, string> = {
  classic: 'Blazing Blackjack',
  freeBet: 'Free Bet Blackjack',
  doubleDownMadness: 'Double Down Madness Blackjack',
}

interface GameMenuProps {
  mode: GameMode
  canSwitch: boolean
  onSelect: (mode: GameMode) => void
}

export function GameMenu({ mode, canSwitch, onSelect }: GameMenuProps) {
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  function close() {
    setOpen(false)
    triggerRef.current?.focus()
  }

  return (
    <div
      className="game-picker"
      ref={menuRef}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.stopPropagation()
          close()
        }
      }}
    >
      <button
        className="game-picker-trigger"
        ref={triggerRef}
        type="button"
        aria-label="Choose blackjack game"
        aria-expanded={open}
        aria-controls="game-picker-options"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="hamburger-icon" aria-hidden><span /><span /><span /></span>
      </button>
      <div className="game-picker-options" id="game-picker-options" hidden={!open}>
        {(Object.keys(GAMES) as GameMode[]).map((game) => (
          <button
            className="game-picker-option"
            key={game}
            type="button"
            aria-pressed={game === mode}
            disabled={!canSwitch && game !== mode}
            onClick={() => {
              onSelect(game)
              close()
            }}
          >
            {GAMES[game]}
          </button>
        ))}
        {!canSwitch && <p>Switch games between rounds.</p>}
      </div>
    </div>
  )
}
