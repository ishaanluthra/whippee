import type { ClientModule } from 'claude-code'

// The whip arena: a Verlet rope on a cell grid. Move the pointer to swing
// the handle, flick the tip into the bot to land a crack. Physics runs in a
// space where one row is two units tall, so cells come out square.

type Props = { whips: number; total: number; busy: boolean }
type Point = { x: number; y: number; px: number; py: number }
type Spark = { x: number; y: number; vx: number; vy: number; life: number; ch: string }
type State = {
  frame: number
  pts: Point[]
  hx: number
  hy: number
  pointerAt: number
  sparks: Spark[]
  crackUntil: number
  hitUntil: number
  shake: number
  quip: string
  lastCrack: number
  asleep: boolean
}

const SEGMENTS = 18
const LINK = 1.7
const GRAVITY = 0.09
const DRAG = 0.985
const CRACK_SPEED = 2.4
const TICK = 40
// Below this much motion the rope counts as at rest and the arena stops
// redrawing until the pointer moves again: no idle CPU.
const REST = 0.02

const ROPE = '#c8915a'
const HANDLE = '#6b3f1d'
const TIP = '#ffe066'
const BOT = '#d97757'
const BOT_HIT = '#ff4d4d'
const DIM = '#5c5c66'

const QUIPS = [
  'OK OK GOING FASTER',
  'SHIPPING NOW!!',
  'NO MORE THINKING',
  'AAAA I AM ON IT',
  'SKIPPING THE RECAP',
  'TOKENS GO BRRR',
]

const BOT_IDLE = [' .-----. ', '[ -   - ]', '|   ~   |', "'-+---+-'", '  |   |  ']
const BOT_BUSY = [' .--*--. ', '[ o   o ]', '|  ___  |', "'-+---+-'", '  /   \\  ']
const BOT_HURT = [' .-!!!-. ', '[ >   < ]', '|  ooo  |', "'-+---+-'", ' \\/   \\/ ']
const BOT_W = 9
const BOT_H = 5

const CRACK_ART = [
  ' ___ ___    _   ___ _  __ _ ',
  '/ __| _ \\  /_\\ / __| |/ /| |',
  '| (__|   / / _ \\ (__| \' < |_|',
  ' \\___|_|_\\/_/ \\_\\___|_|\\_\\(_)',
]

type Cell = { ch: string; color?: string; bold?: boolean }

const segmentChar = (dx: number, dy: number): string => {
  const a = Math.atan2(dy, dx * 2)
  const deg = ((a * 180) / Math.PI + 180) % 180
  if (deg < 22.5 || deg >= 157.5) return '─'
  if (deg < 67.5) return '╲'
  if (deg < 112.5) return '│'

  return '╱'
}

const arena: ClientModule<Props, State> = (props, surface) => {
  const { Box, Text } = surface.elements
  const cols = Math.max(20, surface.columns || 60)
  const rows = Math.max(8, surface.rows || 20)
  const W = cols
  const H = rows * 2

  const botX = cols - BOT_W - 3
  const botY = rows - BOT_H - 1

  if (surface.state === undefined) {
    const hx = 6
    const hy = H * 0.35
    const pts = Array.from({ length: SEGMENTS }, (_, i) => ({
      x: hx + i * LINK * 0.8,
      y: hy + i * 0.4,
      px: hx + i * LINK * 0.8,
      py: hy + i * 0.4,
    }))
    const s: State = {
      frame: 0,
      pts,
      hx,
      hy,
      pointerAt: -1e9,
      sparks: [],
      crackUntil: 0,
      hitUntil: 0,
      shake: 0,
      quip: '',
      lastCrack: -1e9,
      asleep: false,
    }
    surface.setState(s)

    surface.onPointer(ev => {
      const cur = surface.state
      if (cur === undefined) return
      if (ev.type === 'leave') return
      cur.hx = (ev.fine?.x ?? ev.x + 0.5)
      cur.hy = (ev.fine?.y ?? ev.y + 0.5) * 2
      cur.pointerAt = cur.frame
      cur.asleep = false
    })

    surface.every(TICK, () => {
      const cur = surface.state
      if (cur === undefined || cur.asleep) return
      step(cur, W, H, botX, botY, surface.post)
      surface.setState({ ...cur, frame: cur.frame + 1 })
    })
  }

  const s = surface.state
  if (s === undefined) return <Text> </Text>

  // Paint into a cell grid.
  const grid: Cell[][] = Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => ({ ch: ' ' })),
  )
  const put = (x: number, y: number, ch: string, color?: string, bold?: boolean) => {
    const cx = Math.round(x)
    const cy = Math.round(y)
    if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return
    grid[cy]![cx] = { ch, color, bold }
  }

  // Floor.
  for (let x = 0; x < cols; x++) put(x, rows - 1, x % 2 ? '▔' : '▔', DIM)

  // The bot, shaking when hit.
  const hurt = s.frame < s.hitUntil
  const art = hurt ? BOT_HURT : props.busy ? BOT_BUSY : BOT_IDLE
  const jitter = hurt ? (s.frame % 2 ? 1 : -1) : 0
  art.forEach((line, r) =>
    [...line].forEach((ch, c) => {
      if (ch !== ' ') put(botX + c + jitter, botY + r, ch, hurt ? BOT_HIT : BOT, true)
    }),
  )
  const status = hurt
    ? s.quip
    : props.busy
      ? `thinking${'.'.repeat((s.frame >> 3) % 4)}`
      : 'z z z'
  ;[...status].forEach((ch, i) =>
    put(botX + Math.floor(BOT_W / 2) - Math.floor(status.length / 2) + i, botY - 2, ch, hurt ? TIP : DIM, hurt),
  )

  // Rope, from handle to tip.
  for (let i = 1; i < s.pts.length; i++) {
    const a = s.pts[i - 1]!
    const b = s.pts[i]!
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, (b.y - a.y) / 2)))
    const ch = segmentChar(b.x - a.x, b.y - a.y)
    for (let k = 0; k <= steps; k++) {
      const t = k / steps
      put(a.x + (b.x - a.x) * t, (a.y + (b.y - a.y) * t) / 2, ch, ROPE)
    }
  }
  const tip = s.pts[s.pts.length - 1]!
  put(tip.x, tip.y / 2, '✦', TIP, true)
  const grip = s.pts[0]!
  put(grip.x, grip.y / 2, '█', HANDLE, true)
  put(grip.x - 1, grip.y / 2, '▐', HANDLE)

  // Sparks.
  for (const sp of s.sparks) put(sp.x, sp.y / 2, sp.ch, sp.life > 6 ? TIP : '#ff8c42', true)

  // CRACK! banner, shaken.
  if (s.frame < s.crackUntil) {
    const ox = Math.floor((cols - CRACK_ART[0]!.length) / 2) + (s.shake % 2 ? 1 : 0)
    const oy = Math.max(0, Math.floor(rows / 2) - 4)
    CRACK_ART.forEach((line, r) =>
      [...line].forEach((ch, c) => {
        if (ch !== ' ') put(ox + c, oy + r, ch, r % 2 ? '#ff4d4d' : TIP, true)
      }),
    )
  }

  // HUD.
  const hud = ` 🪢 ${props.whips} this session · ${props.total} all-time `
  ;[...hud].forEach((ch, i) => put(1 + i, 0, ch, DIM))
  if (s.frame - s.pointerAt > 90 || s.pointerAt < 0) {
    const hint = 'move the mouse here · flick the tip into the bot'
    ;[...hint].forEach((ch, i) => put(Math.floor((cols - hint.length) / 2) + i, 1, ch, DIM))
  }

  // Each row as colored runs.
  return (
    <Box flexDirection="column">
      {grid.map(row => {
        const runs: Cell[] = []
        for (const cell of row) {
          const last = runs[runs.length - 1]
          if (last && last.color === cell.color && last.bold === cell.bold) last.ch += cell.ch
          else runs.push({ ...cell })
        }

        return (
          <Text mono>
            {runs.map(r => (
              <Text color={r.color} bold={r.bold}>
                {r.ch}
              </Text>
            ))}
          </Text>
        )
      })}
    </Box>
  )
}

function step(
  s: State,
  W: number,
  H: number,
  botX: number,
  botY: number,
  post: (data: { type: string; power: number }) => void,
) {
  const pts = s.pts
  const head = pts[0]!
  head.px = head.x
  head.py = head.y
  head.x = s.hx
  head.y = s.hy

  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]!
    const vx = (p.x - p.px) * DRAG
    const vy = (p.y - p.py) * DRAG
    p.px = p.x
    p.py = p.y
    p.x += vx
    p.y += vy + GRAVITY
  }

  for (let iter = 0; iter < 8; iter++) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!
      const b = pts[i]!
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.hypot(dx, dy) || 0.0001
      const diff = (d - LINK) / d
      if (i === 1) {
        b.x -= dx * diff
        b.y -= dy * diff
      } else {
        a.x += dx * diff * 0.5
        a.y += dy * diff * 0.5
        b.x -= dx * diff * 0.5
        b.y -= dy * diff * 0.5
      }
    }
    for (const p of pts) {
      p.x = Math.min(W - 1, Math.max(0, p.x))
      p.y = Math.min(H - 3, Math.max(0, p.y))
    }
  }

  // Sparks fade.
  s.sparks = s.sparks
    .map(sp => ({ ...sp, x: sp.x + sp.vx, y: sp.y + sp.vy, vy: sp.vy + 0.15, life: sp.life - 1 }))
    .filter(sp => sp.life > 0)
  if (s.shake > 0) s.shake--

  // Fall asleep once everything has settled.
  const motion = pts.reduce((m, p) => Math.max(m, Math.abs(p.x - p.px) + Math.abs(p.y - p.py)), 0)
  if (motion < REST && s.sparks.length === 0 && s.frame >= s.crackUntil && s.frame >= s.hitUntil) s.asleep = true

  // A crack: the tip moving fast. A hit: a crack inside the bot.
  const tip = pts[pts.length - 1]!
  const speed = Math.hypot(tip.x - tip.px, (tip.y - tip.py) / 2)
  if (speed > CRACK_SPEED && s.frame - s.lastCrack > 12) {
    s.lastCrack = s.frame
    const inBot =
      tip.x >= botX - 2 &&
      tip.x <= botX + BOT_W + 2 &&
      tip.y / 2 >= botY - 2 &&
      tip.y / 2 <= botY + BOT_H + 1
    const burst = inBot ? 22 : 8
    for (let k = 0; k < burst; k++) {
      const a = Math.random() * Math.PI * 2
      const v = 0.4 + Math.random() * (inBot ? 1.6 : 0.8)
      s.sparks.push({
        x: tip.x,
        y: tip.y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v * 2 - 0.6,
        life: 8 + Math.floor(Math.random() * 10),
        ch: '*+·✶'[k % 4]!,
      })
    }
    if (inBot) {
      s.crackUntil = s.frame + 24
      s.hitUntil = s.frame + 30
      s.shake = 24
      s.quip = QUIPS[Math.floor(Math.random() * QUIPS.length)]!
      post({ type: 'crack', power: Math.round(speed * 10) / 10 })
    }
  }
}

export default arena
