// The band above the prompt: one animated SVG. All motion is SMIL inside the
// sandboxed frame, so nothing ticks in the plugin; a crack swaps in a new
// source, which restarts the animation from its first frame.

export type BandMode = 'idle' | 'busy' | 'crack'
export type BandInput = { mode: BandMode; whips: number; tokens: number; seq: number }

const W = 640
const H = 84
const PX = 5

const BLOB = [
  '..XXXXXX..',
  '.LLLLLLLX.',
  'XXWWXXWWXX',
  'XXWKXXWKXX',
  'XXXXXXXXXX',
  'XXXXMMXXXX',
  '.XXXXXXXX.',
  '.X.X..X.X.',
]
const BLOB_HURT = [
  '..XXXXXX..',
  '.LLLLLLLX.',
  'XXKWXXWKXX',
  'XXWKXXKWXX',
  'XXXXXXXXXX',
  'XXXMMMMXXX',
  '.XXXXXXXX.',
  'X.X....X.X',
]

const fmt = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : `${n}`

function sprite(map: string[], x: number, y: number, hurt: boolean): string {
  const body = hurt ? '#ff4d6d' : '#3d7bff'
  const light = hurt ? '#ff8fa3' : '#7aa7ff'
  const colors: Record<string, string> = { X: body, L: light, W: '#ffffff', K: '#10121a', M: '#1a2a6b' }
  let out = ''
  map.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      if (colors[ch]) out += `<rect x="${x + c * PX}" y="${y + r * PX}" width="${PX}" height="${PX}" fill="${colors[ch]}"/>`
    }),
  )

  return out
}

export function bandSvg({ mode, whips, tokens, seq }: BandInput): string {
  const crack = mode === 'crack'
  const busy = mode === 'busy'
  const bx = 520
  const by = 22

  const bob = crack
    ? `<animateTransform attributeName="transform" type="translate" values="0 0;10 -4;-6 2;3 0;0 0" dur="0.5s" fill="freeze"/>`
    : busy
      ? `<animateTransform attributeName="transform" type="translate" values="0 0;1 -1;-1 0;0 1;0 0" dur="0.25s" repeatCount="indefinite"/>`
      : `<animateTransform attributeName="transform" type="translate" values="0 0;0 -3;0 0" keyTimes="0;0.5;1" calcMode="spline" keySplines="0.45 0 0.55 1;0.45 0 0.55 1" dur="2.2s" repeatCount="indefinite"/>`

  const zzz = mode === 'idle'
    ? `<g font-family="monospace" font-weight="700" fill="#8b93b8">
        <text x="${bx + 52}" y="${by + 2}" font-size="10" opacity="0">z<animate attributeName="opacity" values="0;1;0" dur="2.4s" repeatCount="indefinite"/><animate attributeName="y" values="${by + 6};${by - 6}" dur="2.4s" repeatCount="indefinite"/></text>
        <text x="${bx + 60}" y="${by - 4}" font-size="13" opacity="0">Z<animate attributeName="opacity" values="0;1;0" dur="2.4s" begin="1.2s" repeatCount="indefinite"/><animate attributeName="y" values="${by};${by - 12}" dur="2.4s" begin="1.2s" repeatCount="indefinite"/></text>
      </g>`
    : ''

  const sweat = busy
    ? `<rect x="${bx - 4}" y="${by + 6}" width="3" height="4" fill="#9ad1ff"><animate attributeName="y" values="${by + 6};${by + 26}" dur="0.7s" repeatCount="indefinite"/><animate attributeName="opacity" values="1;0" dur="0.7s" repeatCount="indefinite"/></rect>`
    : ''

  // The whip: a handle at the left of the bot and a rope that snaps out.
  const rest = `M 380 64 C 410 70, 440 72, 470 66`
  const wind = `M 380 64 C 360 20, 330 10, 300 30`
  const snap = `M 380 64 C 430 40, 480 30, ${bx + 20} ${by + 18}`
  const whip = crack
    ? `<path d="${rest}" stroke="#c8915a" stroke-width="3" fill="none" stroke-linecap="round">
         <animate attributeName="d" values="${rest};${wind};${snap};${rest}" keyTimes="0;0.25;0.42;1" calcMode="spline" keySplines="0.4 0 0.2 1;0.7 0 1 0.6;0.2 0.8 0.3 1" dur="1s" fill="freeze"/>
       </path>`
    : `<path d="${rest}" stroke="#c8915a" stroke-width="3" fill="none" stroke-linecap="round" opacity="0.85">
         <animate attributeName="d" values="${rest};M 380 64 C 410 74, 440 76, 470 70;${rest}" dur="3s" repeatCount="indefinite"/>
       </path>`

  const burst = crack
    ? `<g transform="translate(${bx + 22} ${by + 18})">
         <g opacity="0"><animate attributeName="opacity" values="0;0;1;0" keyTimes="0;0.4;0.45;1" dur="1.2s" fill="freeze"/>
           <polygon points="0,-34 8,-10 32,-16 12,2 28,24 2,12 -10,34 -10,8 -34,10 -14,-6" fill="#ffe066" stroke="#ff4d4d" stroke-width="2">
             <animateTransform attributeName="transform" type="scale" values="0.2;1.3;1" dur="0.35s" begin="0.42s" fill="freeze"/>
           </polygon>
         </g>
       </g>
       <g font-family="Impact, 'Arial Black', sans-serif" font-size="34" font-weight="900" text-anchor="middle" opacity="0">
         <animate attributeName="opacity" values="0;0;1;1;0" keyTimes="0;0.38;0.42;0.85;1" dur="1.5s" fill="freeze"/>
         <g transform="translate(345 50) rotate(-8)">
           <text stroke="#ff2e4d" stroke-width="6" fill="#ff2e4d" paint-order="stroke">CRACK!</text>
           <text fill="#ffe066">CRACK!</text>
           <animateTransform attributeName="transform" type="scale" additive="sum" values="0.3;1.25;1" keyTimes="0;0.6;1" calcMode="spline" keySplines="0.2 0.8 0.3 1;0.4 0 0.6 1" dur="0.3s" begin="0.42s" fill="freeze"/>
         </g>
       </g>`
    : ''

  const flash = crack
    ? `<rect width="${W}" height="${H}" rx="12" fill="#ff2e4d" opacity="0"><animate attributeName="opacity" values="0;0;0.35;0" keyTimes="0;0.4;0.45;1" dur="1s" fill="freeze"/></rect>`
    : ''

  const label = busy ? 'CLAUDE IS COOKING' : crack ? 'GO FASTER' : 'CLAUDE IS CHILLING'

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><!--${seq}-->
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1a0b16"/><stop offset="1" stop-color="#0d0f1c"/></linearGradient>
    <linearGradient id="glow" x1="0" x2="1"><stop offset="0" stop-color="#ff2e4d" stop-opacity="0.55"/><stop offset="1" stop-color="#3d7bff" stop-opacity="0.35"/></linearGradient>
  </defs>
  <rect width="${W}" height="${H}" rx="12" fill="url(#bg)"/>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="11" fill="none" stroke="url(#glow)" stroke-width="2"/>
  ${flash}
  <g font-family="Impact, 'Arial Black', sans-serif" font-weight="900">
    <text x="22" y="44" font-size="30" fill="#ffffff" stroke="#ff2e4d" stroke-width="5" paint-order="stroke" letter-spacing="1">${fmt(tokens)} TOKENS</text>
  </g>
  <g font-family="ui-monospace, monospace" font-size="11" fill="#b9bfd9">
    <text x="24" y="64">🪢 ${whips} whip${whips === 1 ? '' : 's'} · ${label}</text>
  </g>
  <rect x="372" y="58" width="12" height="12" rx="2" fill="#6b3f1d"/>
  ${whip}
  <g>${bob}${sprite(crack ? BLOB_HURT : BLOB, bx, by, crack)}</g>
  ${zzz}${sweat}${burst}
</svg>`
}
