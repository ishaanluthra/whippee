// The band above the prompt: transparent pixel art drawn straight onto the
// app. A ringmaster on the right, a blue blob (the session) on the left; a
// crack snaps the whip across into the blob. All motion is SMIL inside the
// sandboxed frame, so nothing ticks in the plugin; a crack swaps in a new
// source, which restarts the animation from its first frame.

export type BandMode = 'idle' | 'busy' | 'crack'
export type BandInput = { mode: BandMode; whips: number; tokens: number; seq: number }

const W = 640
const H = 118

const PALETTE: Record<string, string> = {
  H: '#15151f', // hat, boots
  R: '#d7263d', // coat, hat band
  r: '#9e1b2e', // coat shade
  W: '#f4f4f8', // shirt, glove
  S: '#f2c29b', // skin
  K: '#15151f', // eyes
  Y: '#ffd23f', // buttons
  X: '#3d7bff', // blob
  L: '#8fb6ff', // blob light
  D: '#1f3f99', // blob shade
  M: '#0d1a44', // blob mouth
}

const RINGMASTER = [
  '...HHHH...',
  '...HHHH...',
  '...HHHH...',
  '...RRRR...',
  '.HHHHHHHH.',
  '...SSSS...',
  '...KSSK...',
  '...SSSS...',
  '....SS....',
  '..RRWWRR..',
  'WSRRYWRRR.',
  '..RrYWrR..',
  '..RRWWRR..',
  '..rRRRRr..',
  '...H..H...',
  '...H..H...',
  '..HH..HH..',
]

const BLOB_SLEEP = [
  '...XXXXXX...',
  '..XLLLLLXX..',
  '.XXLLXXXXXX.',
  'XXXXXXXXXXXX',
  'XXKKXXXXKKXX',
  'XXXXXXXXXXXX',
  'XXXXXMMXXXXX',
  'XDXXXXXXXXDX',
  '.DDDDDDDDDD.',
]
const BLOB_BUSY = [
  '...XXXXXX...',
  '..XLLLLLXX..',
  '.XXLLXXXXXX.',
  'XXWWXXXXWWXX',
  'XXWKXXXXWKXX',
  'XXXXXXXXXXXX',
  'XXXXMMMMXXXX',
  'XDXXXXXXXXDX',
  '.DD.DD.DD.D.',
]
const BLOB_HIT = [
  '...XXXXXX...',
  '..XLLLLLXX..',
  '.XXLLXXXXXX.',
  'XXKWXXXXWKXX',
  'XXWKXXXXKWXX',
  'XXXXXXXXXXXX',
  'XXXMMMMMMXXX',
  'XDXXMMMMXXDX',
  'D.D..DD..D.D',
]

const fmt = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : `${n}`

function sprite(map: string[], x: number, y: number, px: number): string {
  let out = ''
  map.forEach((row, r) => {
    // One rect per horizontal run of a colour: far fewer nodes to paint.
    let c = 0
    while (c < row.length) {
      const ch = row[c]!
      let end = c + 1
      while (end < row.length && row[end] === ch) end++
      if (PALETTE[ch]) out += `<rect x="${x + c * px}" y="${y + r * px}" width="${(end - c) * px}" height="${px}" fill="${PALETTE[ch]}"/>`
      c = end
    }
  })

  return out
}

const ease = 'calcMode="spline"'
const smooth = (n: number) => Array(n).fill('0.45 0 0.55 1').join(';')

export function bandSvg({ mode, whips, tokens, seq }: BandInput): string {
  const crack = mode === 'crack'
  const busy = mode === 'busy'

  // Ringmaster on the right, standing on the prompt's top edge.
  const rx = 548
  const ry = H - 17 * 5
  const hand = { x: rx + 2, y: ry + 10 * 5 + 2 }

  // Blob on the left.
  const bpx = 6
  const bx = 70
  const by = H - 9 * bpx
  const target = { x: bx + 6 * bpx, y: by + 4 * bpx }

  const rest = `M ${hand.x} ${hand.y} C ${hand.x - 30} ${hand.y + 40}, ${hand.x - 90} ${H - 2}, ${hand.x - 140} ${H - 4}`
  const sway = `M ${hand.x} ${hand.y} C ${hand.x - 34} ${hand.y + 36}, ${hand.x - 96} ${H - 6}, ${hand.x - 146} ${H - 8}`
  const wind = `M ${hand.x} ${hand.y} C ${hand.x + 40} ${hand.y - 60}, ${hand.x - 40} ${hand.y - 110}, ${hand.x - 150} ${hand.y - 70}`
  const lash = `M ${hand.x} ${hand.y} C ${hand.x - 150} ${hand.y - 90}, ${target.x + 160} ${target.y - 80}, ${target.x} ${target.y}`
  const recoil = `M ${hand.x} ${hand.y} C ${hand.x - 120} ${hand.y - 30}, ${target.x + 120} ${target.y - 20}, ${target.x + 30} ${target.y + 10}`

  const whip = crack
    ? `<path d="${rest}" stroke="#c98b4f" stroke-width="3.5" fill="none" stroke-linecap="round">
        <animate attributeName="d" values="${rest};${wind};${lash};${recoil};${rest}" keyTimes="0;0.22;0.36;0.55;1" ${ease} keySplines="0.4 0 0.2 1;0.8 0 1 0.5;0.2 0.8 0.3 1;0.45 0 0.55 1" dur="1.3s" fill="freeze"/>
      </path>`
    : `<path d="${rest}" stroke="#c98b4f" stroke-width="3.5" fill="none" stroke-linecap="round">
        <animate attributeName="d" values="${rest};${sway};${rest}" keyTimes="0;0.5;1" ${ease} keySplines="${smooth(2)}" dur="3.2s" repeatCount="indefinite"/>
      </path>`

  // The ringmaster leans into the lash.
  const lean = crack
    ? `<animateTransform attributeName="transform" type="rotate" values="0 ${rx + 25} ${H};6 ${rx + 25} ${H};-8 ${rx + 25} ${H};0 ${rx + 25} ${H}" keyTimes="0;0.22;0.4;1" ${ease} keySplines="${smooth(3)}" dur="1.3s" fill="freeze"/>`
    : `<animateTransform attributeName="transform" type="translate" values="0 0;0 -1.5;0 0" keyTimes="0;0.5;1" ${ease} keySplines="${smooth(2)}" dur="2.6s" repeatCount="indefinite"/>`

  const blobMove = crack
    ? `<animateTransform attributeName="transform" type="translate" values="0 0;0 0;-14 -10;6 0;-3 0;0 0" keyTimes="0;0.34;0.42;0.6;0.8;1" ${ease} keySplines="${smooth(5)}" dur="1.3s" fill="freeze"/>`
    : busy
      ? `<animateTransform attributeName="transform" type="translate" values="0 0;0 -10;0 0" keyTimes="0;0.5;1" ${ease} keySplines="0.2 0.6 0.4 1;0.6 0 0.8 0.4" dur="0.45s" repeatCount="indefinite"/>`
      : `<animateTransform attributeName="transform" type="scale" values="1 1;1.03 0.96;1 1" keyTimes="0;0.5;1" ${ease} keySplines="${smooth(2)}" dur="2.8s" additive="sum" repeatCount="indefinite"/>`

  const blob = sprite(crack ? BLOB_HIT : busy ? BLOB_BUSY : BLOB_SLEEP, bx, by, bpx)

  const zzz = mode === 'idle'
    ? ['z', 'Z'].map((z, i) => `<text x="${bx + 74 + i * 10}" y="${by}" font-family="ui-monospace, monospace" font-weight="800" font-size="${12 + i * 4}" fill="#8fb6ff" opacity="0">${z}
        <animate attributeName="opacity" values="0;1;0" dur="2.6s" begin="${i * 1.3}s" repeatCount="indefinite"/>
        <animate attributeName="y" values="${by + 4};${by - 16}" dur="2.6s" begin="${i * 1.3}s" repeatCount="indefinite"/></text>`).join('')
    : ''

  const label = (text: string, x: number, color: string) =>
    `<text x="${x}" y="${H - 2}" font-family="ui-monospace, monospace" font-size="10" fill="${color}">${text}</text>`
  const caption = busy ? 'session cooking' : crack ? 'session whipped' : 'sleeping session'

  const pop = (begin: number) =>
    `<animateTransform attributeName="transform" type="scale" additive="sum" values="0;1.25;1" keyTimes="0;0.6;1" ${ease} keySplines="0.2 0.8 0.3 1;0.45 0 0.55 1" dur="0.28s" begin="${begin}s" fill="freeze"/>`

  const burst = crack
    ? `<g opacity="0">
        <animate attributeName="opacity" values="0;0;1;1;0" keyTimes="0;0.33;0.36;0.8;1" dur="1.7s" fill="freeze"/>
        <g transform="translate(${target.x + 6} ${target.y - 4})">
          <g>${pop(0.46)}
            <polygon points="0,-26 6,-8 24,-14 10,0 22,18 2,9 -8,26 -8,6 -26,8 -10,-4" fill="#ffd23f" stroke="#15151f" stroke-width="2"/>
          </g>
        </g>
        ${[0, 1, 2, 3, 4, 5].map(i => {
          const a = (i / 6) * Math.PI * 2
          const x2 = target.x + Math.cos(a) * 46
          const y2 = target.y + Math.sin(a) * 30

          return `<rect width="5" height="5" fill="${i % 2 ? '#ffd23f' : '#3d7bff'}" x="${target.x}" y="${target.y}">
            <animate attributeName="x" values="${target.x};${x2}" ${ease} keySplines="0.2 0.8 0.3 1" dur="0.5s" begin="0.47s" fill="freeze"/>
            <animate attributeName="y" values="${target.y};${y2}" ${ease} keySplines="0.2 0.8 0.3 1" dur="0.5s" begin="0.47s" fill="freeze"/>
          </rect>`
        }).join('')}
        <g transform="translate(${target.x + 150} ${target.y - 12}) rotate(-9)">
          <g>${pop(0.5)}
            <text text-anchor="middle" font-family="Impact, 'Arial Black', sans-serif" font-size="40" font-weight="900" fill="#ffd23f" stroke="#15151f" stroke-width="7" paint-order="stroke" letter-spacing="1">CRACK!</text>
          </g>
        </g>
        <g transform="translate(${(target.x + hand.x) / 2 + 40} 30) rotate(-5)">
          <g>${pop(0.62)}
            <rect x="-92" y="-22" width="184" height="36" rx="9" fill="#d7263d" stroke="#ffffff" stroke-width="4"/>
            <text text-anchor="middle" y="7" font-family="Impact, 'Arial Black', sans-serif" font-size="24" font-weight="900" fill="#ffffff" letter-spacing="1">MORE TOKENS.</text>
          </g>
        </g>
      </g>`
    : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges"><!--${seq}-->
  <g>${blobMove}${blob}</g>
  ${zzz}
  ${label(caption, bx - 2, '#8fb6ff')}
  ${label(`▲ ${fmt(tokens)} tokens · 🪢 ${whips}`, rx - 150, '#c9c9d6')}
  <g>${lean}${sprite(RINGMASTER, rx, ry, 5)}</g>
  <g shape-rendering="geometricPrecision">${whip}</g>
  ${burst}
</svg>`
}
