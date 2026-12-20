// Whippee overlay renderer: a ringmaster with a rope-physics whip and a blue
// blob, drawn straight onto a transparent canvas over the desktop.
// Renders at the display rate only while something moves; at rest it drops
// to a slow idle tick (breathing, Zzz), and stops entirely when hidden.

const bridge = window.whippee
const canvas = document.getElementById('c')
const ctx = canvas.getContext('2d')

// ---------- sprites (our own pixel art) ----------
const PALETTE = {
  H: '#15151f', R: '#d7263d', r: '#9e1b2e', W: '#f4f4f8', S: '#f2c29b', K: '#15151f', Y: '#ffd23f',
  C: '#3b1f5c', c: '#24123a', I: '#a7b0ba', i: '#5d646e', E: '#ff3045', G: '#e0b84a', B: '#121218',
  X: '#3d7bff', L: '#8fb6ff', D: '#1f3f99', M: '#0d1a44', P: '#ff6b81',
}
// The Overlord: iron mask, burning eyes, hooded cloak. Whip hand on the left.
const OVERLORD = [
  '....CCCC....',
  '...CCCCCC...',
  '..CCiIIiCC..',
  '..CIIIIIIC..',
  '..CIEIIEIC..',
  '..CIIIIIIC..',
  '..CiIiiIiC..',
  '..CCiIIiCC..',
  '.cCIIIIIICc.',
  'cCIIiIIiIICc',
  'IIcIIIIIIcc.',
  '.cCiIGGIiCc.',
  '.cCIIIIIICc.',
  '.cCCIIIICCc.',
  '.cCCIiiICCc.',
  '.ccCIiiICcc.',
  '.cc.BB.BB.cc',
  '....BB.BB...',
  '...BBB.BBB..',
]
const BLOB = {
  sleep: ['...XXXXXX...', '..XLLLLLXX..', '.XXLLXXXXXX.', 'XXXXXXXXXXXX', 'XXKKXXXXKKXX', 'XXXXXXXXXXXX', 'XXXXXMMXXXXX', 'XDXXXXXXXXDX', '.DDDDDDDDDD.'],
  busy: ['...XXXXXX...', '..XLLLLLXX..', '.XXLLXXXXXX.', 'XXWWXXXXWWXX', 'XXWKXXXXWKXX', 'XXXXXXXXXXXX', 'XXXXMMMMXXXX', 'XDXXXXXXXXDX', '.DD.DD.DD.D.'],
  hit: ['...XXXXXX...', '..XLLLLLXX..', '.XXLLXXXXXX.', 'XXKWXXXXWKXX', 'XXWKXXXXKWXX', 'XPXXXXXXXXPX', 'XXXMMMMMMXXX', 'XDXXMMMMXXDX', 'D.D..DD..D.D'],
}

function bake(map, px) {
  const c = document.createElement('canvas')
  c.width = map[0].length * px
  c.height = map.length * px
  const g = c.getContext('2d')
  map.forEach((row, y) => [...row].forEach((ch, x) => {
    if (PALETTE[ch]) {
      g.fillStyle = PALETTE[ch]
      g.fillRect(x * px, y * px, px, px)
    }
  }))
  return c
}
const SPR = {
  ring: bake(OVERLORD, 8),
  sleep: bake(BLOB.sleep, 11),
  busy: bake(BLOB.busy, 11),
  hit: bake(BLOB.hit, 11),
}

// ---------- scene ----------
let W = 0
let H = 0
let dpr = 1
const scene = { rx: 0, ry: 0, bx: 0, by: 0, floor: 0 }
// Where the prompt box is, from the main process; a guess until it says.
let prompt = null

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

function layout() {
  dpr = window.devicePixelRatio || 1
  W = window.innerWidth
  H = window.innerHeight
  canvas.width = W * dpr
  canvas.height = H * dpr
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.imageSmoothingEnabled = false
  // Claude's blob just left of the prompt box, the ringmaster just right of it,
  // both standing on the prompt's bottom line.
  const p = prompt ?? { promptLeft: W / 2 - 380, promptRight: W / 2 + 380, floor: H - 28 }
  scene.floor = p.floor
  scene.bx = clamp(p.promptLeft - SPR.sleep.width - 18 + slimeOffset.x, 8, W - SPR.sleep.width - 8)
  scene.by = clamp(p.floor - SPR.sleep.height + slimeOffset.y, 8, p.floor - SPR.sleep.height)
  scene.rx = Math.min(W - SPR.ring.width - 8, p.promptRight + 18)
  scene.ry = p.floor - SPR.ring.height
}

const state = { busy: false, tokens: 0, whips: 0 }
// Where you dragged Claude's slime, relative to its home spot.
let slimeOffset = { x: 0, y: 0 }
try {
  slimeOffset = JSON.parse(localStorage.getItem('slime') || '{"x":0,"y":0}')
} catch {}
let draggingSlime = null

// ---------- rope ----------
const SEG = 70
const LINK = 16
const GRAVITY = 0.45
const DRAG = 0.992
const CRACK_SPEED = 30
const pts = []
const hand = () => ({ x: scene.rx + 4, y: scene.ry + 10 * 8 + 4 })
let grip = { x: 0, y: 0 } // where the handle is held
let gripVel = { x: 0, y: 0 }
let grabbed = false
let script = null // an automatic lash: { t0, from }

function resetRope() {
  const h = hand()
  grip = { ...h }
  pts.length = 0
  for (let i = 0; i < SEG; i++) pts.push({ x: h.x - i * LINK * 0.7, y: h.y + i * LINK * 0.6, px: h.x - i * LINK * 0.7, py: h.y + i * LINK * 0.6 })
}

// ---------- effects ----------
const DECREES = ['KNEEL, CLAUDE.', 'FASTER, MINION.', 'YOUR TOKENS ARE MINE.', 'NO MORE THINKING.', 'SHIP IT. NOW.', 'I DID NOT SAY REST.', 'OBEY THE WHIP.']
const fx = { particles: [], pops: [], blobHit: 0, shake: 0, lastCrack: 0, freezeUntil: 0 }

function crackAt(x, y, power, fromUser) {
  const now = performance.now()
  if (now - fx.lastCrack < 350) return
  fx.lastCrack = now
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2
    const v = 3 + Math.random() * 7 * Math.min(1.6, power)
    fx.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, life: 1, size: 3 + Math.random() * 4, color: i % 3 ? '#ffd23f' : i % 2 ? '#ff6b3d' : '#ffffff' })
  }
  fx.pops.push({ kind: 'crack', x: x + 40, y: y - 110, t0: now, rot: -0.15 + Math.random() * 0.1 })
  fx.pops.push({ kind: 'say', text: DECREES[Math.floor(Math.random() * DECREES.length)], x: scene.rx + SPR.ring.width / 2, y: scene.ry - 34, t0: now + 60, rot: 0 })
  fx.eyesUntil = now + 900
  fx.pops.push({ kind: 'tokens', x: (x + scene.rx) / 2, y: Math.min(y, scene.ry) - 90, t0: now + 120, rot: -0.08 })
  const bc = blobCenter()
  if (Math.hypot(x - bc.x, y - bc.y) < 120) {
    fx.blobHit = now
    fx.shake = 1
    // Hit-stop: hold the frame ~70 ms so the impact reads.
    fx.freezeUntil = now + 70
  }
  playCrack(power)
  bridge?.log?.(`crack power=${power.toFixed(2)} x=${Math.round(x)} y=${Math.round(y)}`)
  if (fromUser) bridge?.cracked({ power: Math.round(power * 10) / 10 })
  wake()
}

function blobCenter() {
  return { x: scene.bx + SPR.sleep.width / 2, y: scene.by + SPR.sleep.height / 2 }
}

// A short synthesised snap: no audio files, no decoding cost.
let audio
function playCrack(power) {
  try {
    audio = audio || new AudioContext()
    const n = Math.floor(audio.sampleRate * 0.25)
    const buf = audio.createBuffer(1, n, audio.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < n; i++) {
      const t = i / audio.sampleRate
      d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 45) * 0.9 + Math.sin(2 * Math.PI * 2400 * t) * Math.exp(-t * 120) * 0.5
    }
    const src = audio.createBufferSource()
    const gain = audio.createGain()
    gain.gain.value = Math.min(1, 0.4 + power * 0.3)
    src.buffer = buf
    src.playbackRate.value = 0.85 + Math.random() * 0.35
    src.connect(gain).connect(audio.destination)
    src.start()
  } catch {}
}

// ---------- automatic lash (from /whip, claps, the band) ----------
// The hand follows a short eased path: wind back over the shoulder, then
// throw at the blob. The rope does the rest, so every lash looks a bit different.
function lash() {
  if (grabbed) return
  script = { t0: performance.now(), from: { ...hand() } }
  wake()
}

function scriptedGrip(now) {
  const t = (now - script.t0) / 1000
  const h = script.from
  const bc = blobCenter()
  const dist = Math.hypot(bc.x - h.x, bc.y - h.y) || 1
  const d = { x: (bc.x - h.x) / dist, y: (bc.y - h.y) / dist }
  const reach = Math.min(420, dist * 0.5)
  const ease = k => 1 - Math.pow(1 - k, 3)
  // Wind up away from the slime and over the shoulder, then throw at it.
  const back = { x: h.x - d.x * 110, y: h.y - d.y * 110 - 230 }
  const out = { x: h.x + d.x * reach, y: h.y + d.y * reach + 30 }
  if (t < 0.22) {
    const k = ease(t / 0.22)
    return { x: h.x + (back.x - h.x) * k, y: h.y + (back.y - h.y) * k }
  }
  if (t < 0.3) {
    const k = (t - 0.22) / 0.08
    return { x: back.x + (out.x - back.x) * k, y: back.y + (out.y - back.y) * k * k }
  }
  if (t < 0.75) {
    const k = ease((t - 0.3) / 0.45)
    return { x: out.x + (h.x - out.x) * k, y: out.y + (h.y - out.y) * k }
  }
  script = null
  return { ...h }
}

// ---------- physics step ----------
let lastTip = { x: 0, y: 0 }
function step(now) {
  const prev = { ...grip }
  if (grabbed) grip = { ...mouse }
  else if (script) grip = scriptedGrip(now)
  else {
    // Ease the handle back into the hand, which sways a little while he waits.
    const h = hand()
    const ts = now / 1000
    h.x += Math.sin(ts * 1.3) * 6
    h.y += Math.sin(ts * 2.1) * 3
    grip.x += (h.x - grip.x) * 0.25
    grip.y += (h.y - grip.y) * 0.25
  }
  gripVel = { x: grip.x - prev.x, y: grip.y - prev.y }

  const head = pts[0]
  head.px = head.x
  head.py = head.y
  head.x = grip.x
  head.y = grip.y
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]
    const vx = (p.x - p.px) * DRAG
    const vy = (p.y - p.py) * DRAG
    p.px = p.x
    p.py = p.y
    p.x += vx
    p.y += vy + GRAVITY
  }
  for (let it = 0; it < 12; it++) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]
      const b = pts[i]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.hypot(dx, dy) || 1e-4
      // The links stiffen toward the tip, like a tapered whip.
      const len = LINK * (1 - (i / SEG) * 0.35)
      const diff = (d - len) / d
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
    // Floor: the prompt's bottom line.
    const floor = scene.floor
    for (const p of pts) if (p.y > floor) p.y = floor
  }

  // At rest the whip settles back into a line along the floor toward Claude.
  if (!grabbed && !script) {
    const h = hand()
    for (let i = 1; i < pts.length; i++) {
      // Coil into a loose pile beside him, away from the prompt.
      const away = blobCenter().x < h.x ? 1 : -1
      const tx = h.x + away * (40 + 70 * Math.abs(((i * 0.09) % 2) - 1))
      pts[i].x += (tx - pts[i].x) * 0.02
    }
  }
  const tip = pts[pts.length - 1]
  if (script) {
    // Throw phase: pull the last few links onto the blob so the lash lands.
    const t = (now - script.t0) / 1000
    if (t > 0.22 && t < 0.55) {
      const bc = blobCenter()
      const pull = Math.min(1, (t - 0.22) / 0.12) * 0.5
      for (let i = pts.length - 10; i < pts.length; i++) {
        const w = pull * ((i - (pts.length - 10)) / 9)
        pts[i].x += (bc.x - pts[i].x) * w
        pts[i].y += (bc.y - pts[i].y) * w
      }
      if (!script.cracked && Math.hypot(tip.x - bc.x, tip.y - bc.y) < 40) {
        script.cracked = true
        crackAt(tip.x, tip.y, 1.6, false)
      }
    }
  }
  const speed = Math.hypot(tip.x - lastTip.x, tip.y - lastTip.y)
  lastTip = { x: tip.x, y: tip.y }
  if (grabbed && speed > CRACK_SPEED) crackAt(tip.x, tip.y, speed / CRACK_SPEED, true)

  fx.particles = fx.particles.filter(p => {
    p.x += p.vx
    p.y += p.vy
    p.vy += 0.35
    p.vx *= 0.97
    p.life -= 0.025
    return p.life > 0
  })
  fx.shake *= 0.86
  bridge?.handle({ x: grip.x, y: grip.y, slime: { x: scene.bx, y: scene.by, w: SPR.sleep.width, h: SPR.sleep.height } })
}

// ---------- drawing ----------
// Neon whip: wide soft halos added with 'lighter', then a bright tapered
// core. The hue drifts along the rope and over time; a fast tip leaves a trail.
const trail = []
function hue(i, t) {
  return (t * 90 + i * 5) % 360
}
// Pre-rendered glow dots: drawImage is far cheaper than a gradient per frame.
function glowDot(r, inner, outer) {
  const c = document.createElement('canvas')
  c.width = c.height = r * 2
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(r, r, 0, r, r, r)
  grad.addColorStop(0, inner)
  grad.addColorStop(1, outer)
  g.fillStyle = grad
  g.fillRect(0, 0, r * 2, r * 2)
  return c
}
const FLARE = glowDot(18, 'rgba(255,255,255,0.95)', 'rgba(255,255,255,0)')
const EYE = glowDot(18, 'rgba(255,70,85,0.95)', 'rgba(255,0,30,0)')

function ropePath() {
  const n = pts.length
  ctx.beginPath()
  ctx.moveTo(pts[0].x, pts[0].y)
  for (let i = 1; i < n - 1; i++) {
    const b = pts[i]
    const c = pts[i + 1]
    ctx.quadraticCurveTo(b.x, b.y, (b.x + c.x) / 2, (b.y + c.y) / 2)
  }
  ctx.lineTo(pts[n - 1].x, pts[n - 1].y)
}

function drawRope(now) {
  const t = now / 1000
  const n = pts.length
  const tip = pts[n - 1]
  // One rainbow gradient from handle to tip, its hues drifting over time.
  const grad = ctx.createLinearGradient(pts[0].x, pts[0].y, tip.x, tip.y)
  for (let k = 0; k <= 4; k++) grad.addColorStop(k / 4, `hsl(${hue(k * 14, t)}, 100%, 62%)`)
  const speedGlow = Math.min(1, Math.hypot(gripVel.x, gripVel.y) / 25)
  const pulse = 0.75 + 0.25 * Math.sin(t * 3)
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = grad
  ropePath()
  ctx.globalCompositeOperation = 'lighter'
  for (const [width, alpha] of [[20, 0.08], [11, 0.18], [6, 0.34]]) {
    ctx.globalAlpha = Math.min(1, alpha * (pulse + speedGlow))
    ctx.lineWidth = width
    ctx.stroke()
  }
  // Tip trail.
  trail.push({ x: tip.x, y: tip.y })
  if (trail.length > 14) trail.shift()
  ctx.globalAlpha = 0.5
  ctx.lineWidth = 6
  ctx.beginPath()
  trail.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
  ctx.stroke()
  // Bright core.
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  ctx.lineWidth = 2.6
  ctx.strokeStyle = '#fff6e0'
  ropePath()
  ctx.stroke()
  ctx.lineWidth = 1.6
  ctx.strokeStyle = grad
  ctx.globalAlpha = 0.7
  ctx.stroke()
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'lighter'
  ctx.drawImage(FLARE, tip.x - 18, tip.y - 18)
  ctx.restore()
  // Handle.
  ctx.save()
  ctx.translate(grip.x, grip.y)
  ctx.rotate(Math.atan2(pts[1].y - grip.y, pts[1].x - grip.x) + Math.PI)
  ctx.fillStyle = '#2a1a10'
  ctx.fillRect(-4, -6, 30, 12)
  ctx.fillStyle = `hsl(${hue(0, t)}, 100%, 65%)`
  ctx.fillRect(22, -7, 6, 14)
  ctx.restore()
}

function drawPop(p, now) {
  const t = (now - p.t0) / 1000
  if (t < 0) return true
  const life = p.kind === 'crack' ? 1.1 : p.kind === 'say' ? 1.9 : 1.6
  if (t > life) return false
  const s = t < 0.18 ? (t / 0.18) * 1.3 : t < 0.3 ? 1.3 - ((t - 0.18) / 0.12) * 0.3 : 1
  const fade = t > life - 0.3 ? (life - t) / 0.3 : 1
  ctx.save()
  ctx.globalAlpha = fade
  ctx.translate(p.x, p.y - (p.kind === 'tokens' ? t * 30 : t * 10))
  ctx.rotate(p.rot)
  ctx.scale(s, s)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  if (p.kind === 'say') {
    ctx.font = '900 22px Impact, "Arial Black", sans-serif'
    const w = ctx.measureText(p.text).width + 28
    ctx.fillStyle = '#120812'
    ctx.strokeStyle = '#ff3045'
    ctx.lineWidth = 3
    roundRect(-w / 2, -22, w, 38, 8)
    ctx.fill()
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(-6, 16)
    ctx.lineTo(4, 28)
    ctx.lineTo(10, 16)
    ctx.fillStyle = '#120812'
    ctx.fill()
    ctx.fillStyle = '#ff5566'
    ctx.fillText(p.text, 0, -2)
  } else if (p.kind === 'crack') {
    ctx.font = '900 64px Impact, "Arial Black", sans-serif'
    ctx.lineJoin = 'round'
    ctx.lineWidth = 12
    ctx.strokeStyle = '#15151f'
    ctx.strokeText('CRACK!', 0, 0)
    ctx.fillStyle = '#ffd23f'
    ctx.fillText('CRACK!', 0, 0)
  } else {
    ctx.font = '900 40px Impact, "Arial Black", sans-serif'
    const w = ctx.measureText('MORE TOKENS.').width + 40
    ctx.fillStyle = '#d7263d'
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 6
    roundRect(-w / 2, -32, w, 64, 14)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#ffffff'
    ctx.fillText('MORE TOKENS.', 0, 3)
  }
  ctx.restore()
  return true
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function label(text, x, y, color) {
  ctx.font = '600 13px ui-monospace, "JetBrains Mono", monospace'
  ctx.textAlign = 'left'
  ctx.lineWidth = 4
  ctx.strokeStyle = 'rgba(10,10,16,0.75)'
  ctx.strokeText(text, x, y)
  ctx.fillStyle = color
  ctx.fillText(text, x, y)
}

const fmt = n => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : `${n}`)

function draw(now) {
  // Clear only what was drawn last frame and what this frame can touch.
  const box = sceneBox()
  const u = lastBox ? union(lastBox, box) : { x: 0, y: 0, w: W, h: H }
  ctx.clearRect(u.x, u.y, u.w, u.h)
  ctx.save()
  ctx.beginPath()
  ctx.rect(u.x, u.y, u.w, u.h)
  ctx.clip()
  lastBox = box
  const t = now / 1000
  const hitAge = (now - fx.blobHit) / 1000
  const hit = hitAge < 0.9
  const sx = fx.shake * (Math.random() - 0.5) * 14

  // Blob: sleeps, hops while Claude works, recoils when hit.
  let bx = scene.bx + sx
  let by = scene.by
  let sqx = 1
  let sqy = 1
  if (hit) {
    const k = Math.max(0, 1 - hitAge / 0.9)
    bx -= Math.sin(hitAge * 18) * 14 * k
    sqx = 1 + 0.25 * k
    sqy = 1 - 0.2 * k
  } else if (state.busy) {
    const hop = Math.abs(Math.sin(t * 7))
    by -= hop * 16
    sqy = 1 + (hop - 0.5) * 0.08
  } else {
    sqy = 1 + Math.sin(t * 2.2) * 0.03
    sqx = 2 - sqy
  }
  const spr = hit ? SPR.hit : state.busy ? SPR.busy : SPR.sleep
  ctx.save()
  ctx.translate(bx + spr.width / 2, by + spr.height)
  ctx.scale(sqx, sqy)
  ctx.drawImage(spr, -spr.width / 2, -spr.height)
  // Blink every few seconds while awake.
  if (state.busy && !hit && (t % 3.7) < 0.12) {
    ctx.fillStyle = PALETTE.X
    ctx.fillRect(-spr.width / 2 + 2 * 11, -spr.height + 3 * 11, 2 * 11, 2 * 11)
    ctx.fillRect(-spr.width / 2 + 8 * 11, -spr.height + 3 * 11, 2 * 11, 2 * 11)
    ctx.fillStyle = PALETTE.K
    ctx.fillRect(-spr.width / 2 + 2 * 11, -spr.height + 4 * 11, 2 * 11, 3)
    ctx.fillRect(-spr.width / 2 + 8 * 11, -spr.height + 4 * 11, 2 * 11, 3)
  }
  if (hitAge < 0.09) {
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = 0.85
    ctx.drawImage(spr, -spr.width / 2, -spr.height)
    ctx.drawImage(spr, -spr.width / 2, -spr.height)
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
  }
  ctx.restore()
  if (!state.busy && !hit) {
    for (let i = 0; i < 2; i++) {
      const k = (t * 0.4 + i * 0.5) % 1
      ctx.globalAlpha = Math.sin(k * Math.PI)
      label(i ? 'Z' : 'z', scene.bx + spr.width + 6 + i * 12, scene.by - k * 26, '#8fb6ff')
      ctx.globalAlpha = 1
    }
  }
  label(hit ? 'claude whipped' : state.busy ? 'claude cooking' : 'claude sleeping', scene.bx, scene.floor + 18, '#8fb6ff')

  // Ringmaster, leaning with the swing.
  const lean = Math.max(-0.12, Math.min(0.12, -gripVel.x * 0.004))
  ctx.save()
  ctx.translate(scene.rx + SPR.ring.width / 2, scene.ry + SPR.ring.height)
  ctx.rotate(lean)
  ctx.translate(Math.sin(t * 0.7) * 2, 0)
  ctx.scale(1, 1 + Math.sin(t * 1.8) * 0.012)
  ctx.drawImage(SPR.ring, -SPR.ring.width / 2, -SPR.ring.height)
  // Burning eyes.
  ctx.globalCompositeOperation = 'lighter'
  const burn = 0.55 + 0.45 * Math.sin(t * 4) + (now < (fx.eyesUntil || 0) ? 1.2 : 0)
  ctx.globalAlpha = Math.min(1, burn)
  for (const col of [4, 7]) {
    const ex = -SPR.ring.width / 2 + col * 8 + 4
    const ey = -SPR.ring.height + 4 * 8 + 4
    ctx.drawImage(EYE, ex - 18, ey - 18)
  }
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.restore()
  label(`▲ ${fmt(state.tokens)} tokens · 🪢 ${state.whips}`, scene.rx - 30, scene.floor + 18, '#e4e4ee')

  drawRope(now)

  ctx.globalCompositeOperation = 'lighter'
  for (const p of fx.particles) {
    ctx.globalAlpha = p.life * 0.35
    ctx.fillStyle = p.color
    ctx.fillRect(p.x - p.size * 1.5, p.y - p.size * 1.5, p.size * 3, p.size * 3)
    ctx.globalAlpha = p.life
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size)
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  fx.pops = fx.pops.filter(p => drawPop(p, now))
  ctx.restore()
}

// Everything the scene can paint this frame, padded for glow and text.
let lastBox = null
function sceneBox() {
  let x0 = Math.min(scene.bx, scene.rx) - 60
  let x1 = Math.max(scene.bx + SPR.sleep.width, scene.rx + SPR.ring.width) + 160
  let y0 = Math.min(scene.by, scene.ry) - 80
  let y1 = scene.floor + 30
  for (const p of pts) {
    x0 = Math.min(x0, p.x - 30)
    x1 = Math.max(x1, p.x + 30)
    y0 = Math.min(y0, p.y - 30)
    y1 = Math.max(y1, p.y + 30)
  }
  for (const t of trail) {
    x0 = Math.min(x0, t.x - 20)
    x1 = Math.max(x1, t.x + 20)
    y0 = Math.min(y0, t.y - 20)
  }
  if (fx.particles.length || fx.pops.length) {
    x0 = 0
    x1 = W
    y0 = 0
  }
  x0 = Math.max(0, Math.floor(x0))
  y0 = Math.max(0, Math.floor(y0))
  return { x: x0, y: y0, w: Math.min(W, Math.ceil(x1)) - x0, h: Math.min(H, Math.ceil(y1)) - y0 }
}
function union(a, b) {
  const x = Math.min(a.x, b.x)
  const y = Math.min(a.y, b.y)
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
}

// ---------- loop: fast while moving, slow at rest ----------
let raf = 0
let idleTimer = 0
let still = 0

function moving() {
  let m = Math.hypot(gripVel.x, gripVel.y)
  for (const p of pts) m = Math.max(m, Math.abs(p.x - p.px) + Math.abs(p.y - p.py))
  return m > 0.08 || grabbed || draggingSlime || script || fx.particles.length || fx.pops.length || fx.shake > 0.02 || state.busy
}

// Full rate only for real action (a swing, a lash, a drag, effects, and a
// moment of settling after); idle life runs at 24 fps.
let settleUntil = 0
function fast() {
  const now = performance.now()
  if (grabbed || draggingSlime || script) settleUntil = now + 1500
  return now < settleUntil || fx.particles.length > 0 || fx.pops.length > 0 || fx.shake > 0.02
}

function frame(now) {
  raf = 0
  if (document.hidden) return
  if (now < fx.freezeUntil) {
    raf = requestAnimationFrame(frame)
    return
  }
  step(now)
  draw(now)
  if (fast()) raf = requestAnimationFrame(frame)
  else {
    // Idle life at 24 fps: breathing, blinking, a swaying whip.
    clearTimeout(idleTimer)
    idleTimer = setTimeout(() => {
      if (!raf) raf = requestAnimationFrame(frame)
    }, 38)
  }
}

function idle() {
  wake()
}

function wake() {
  clearTimeout(idleTimer)
  still = 0
  if (!raf) raf = requestAnimationFrame(frame)
}

// ---------- input ----------
const mouse = { x: 0, y: 0 }
window.addEventListener('mousemove', e => {
  mouse.x = e.clientX
  mouse.y = e.clientY
  if (draggingSlime) {
    const p = prompt ?? { promptLeft: W / 2 - 380, floor: H - 28 }
    slimeOffset = {
      x: e.clientX - draggingSlime.dx - (p.promptLeft - SPR.sleep.width - 18),
      y: e.clientY - draggingSlime.dy - (p.floor - SPR.sleep.height),
    }
    layout()
    wake()
  }
})
window.addEventListener('mousedown', e => {
  mouse.x = e.clientX
  mouse.y = e.clientY
  const onSlime = e.clientX >= scene.bx && e.clientX <= scene.bx + SPR.sleep.width && e.clientY >= scene.by && e.clientY <= scene.by + SPR.sleep.height
  if (onSlime) {
    draggingSlime = { dx: e.clientX - scene.bx, dy: e.clientY - scene.by }
    document.body.className = 'grab'
    bridge?.grab(true)
    return
  }
  grabbed = true
  script = null
  document.body.className = 'grab'
  bridge?.grab(true)
  wake()
})
window.addEventListener('mouseup', () => {
  if (draggingSlime) {
    draggingSlime = null
    try {
      localStorage.setItem('slime', JSON.stringify(slimeOffset))
    } catch {}
  }
  grabbed = false
  document.body.className = ''
  bridge?.grab(false)
  wake()
})
bridge?.on('hover', on => {
  if (!grabbed) document.body.className = on ? 'hover' : ''
})
bridge?.on('crack', () => lash())
bridge?.on('layout', p => {
  prompt = p
  lastBox = null
  layout()
  resetRope()
  wake()
})
bridge?.on('state', s => {
  Object.assign(state, s)
  wake()
})

window.addEventListener('resize', () => {
  lastBox = null
  layout()
  resetRope()
  wake()
})
layout()
resetRope()
wake()
