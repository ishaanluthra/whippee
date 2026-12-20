// Whippee overlay: a transparent, click-through, always-on-top window over the
// whole screen. It only catches the mouse while the pointer is on the whip's
// handle, so the desktop under it works as normal.
//
// The Claude Code mod talks to it on 127.0.0.1:47321:
//   POST /crack            play a crack (from /whip, a clap, the band button)
//   POST /state            { busy, tokens, whips } for the blob and counters
//   GET  /events           server-sent events: { type: 'crack' } when you whip by hand
//   POST /quit             close the overlay

const { app, BrowserWindow, ipcMain, screen } = require('electron')
const { execFile } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const http = require('node:http')
const path = require('node:path')

const PORT = 47321
// Per-launch secret: every request must carry it. Written as a ready-made
// curl header file only this user can read.
const TOKEN = require('node:crypto').randomBytes(24).toString('hex')
const HEADER_FILE = path.join(os.homedir(), '.cache', 'whippee', 'overlay.header')
const GRAB_RADIUS = 34
const SCENE_H = 560
// Tunables for where the prompt box sits inside the Claude window.
const CONFIG = path.join(os.homedir(), '.config', 'whippee', 'overlay.json')
function config() {
  try {
    return { promptWidth: 760, offsetX: 0, bottom: 28, ...JSON.parse(fs.readFileSync(CONFIG, 'utf8')) }
  } catch {
    return { promptWidth: 760, offsetX: 0, bottom: 28 }
  }
}

if (!app.requestSingleInstanceLock()) app.quit()

app.commandLine.appendSwitch('enable-transparent-visuals')

let win
let bounds = { x: 0, y: 0, width: 0, height: 0 }
let handle = { x: -1e4, y: -1e4 }
let grabbing = false
let catching = false
const listeners = new Set()

function send(event) {
  const line = `data: ${JSON.stringify(event)}\n\n`
  for (const res of listeners) res.write(line)
}

function create() {
  // Start over the bottom of the primary screen; follow() moves the window
  // onto the Claude window's bottom strip as soon as it finds it.
  const area = screen.getPrimaryDisplay().bounds
  bounds = { x: area.x, y: area.y + area.height - SCENE_H, width: area.width, height: SCENE_H }
  win = new BrowserWindow({
    x: bounds.x,
    y: bounds.y,
    width: bounds.width,
    height: bounds.height,
    transparent: true,
    frame: false,
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  })
  win.setAlwaysOnTop(true, 'screen-saver')
  win.setVisibleOnAllWorkspaces(true)
  win.setIgnoreMouseEvents(true)
  win.loadFile(path.join(__dirname, 'index.html'))
  win.webContents.on('did-finish-load', () => follow())
  setInterval(follow, 700)

  // Linux has no mouse forwarding through an ignoring window, so watch the
  // cursor from here (cheap: one call per tick) and only start catching the
  // mouse when it sits on the handle.
  setInterval(() => {
    if (!win || win.isDestroyed()) return
    const p = screen.getCursorScreenPoint()
    const lx = p.x - bounds.x
    const ly = p.y - bounds.y
    const sl = handle.slime
    const onSlime = sl && lx >= sl.x && lx <= sl.x + sl.w && ly >= sl.y && ly <= sl.y + sl.h
    const near = onSlime || Math.hypot(lx - handle.x, ly - handle.y) < GRAB_RADIUS
    const want = grabbing || near
    if (want !== catching) {
      catching = want
      win.setIgnoreMouseEvents(!want)
      win.webContents.send('hover', want)
    }
  }, 33)
}

// Track the Claude desktop window (X11): sit on its bottom strip, hide when it
// is unmapped or parked off-screen on another workspace.
let claudeId
let placed = ''
function sh(cmd, args) {
  return new Promise(resolve => execFile(cmd, args, { timeout: 1500 }, (err, out) => resolve(err ? '' : out)))
}
async function follow() {
  if (!win || win.isDestroyed()) return
  if (!claudeId) {
    const ids = (await sh('xdotool', ['search', '--class', 'com.anthropic.Claude'])).trim().split(/\s+/).filter(Boolean)
    let best = 0
    for (const id of ids) {
      const g = geometry(await sh('xwininfo', ['-id', id]))
      if (g && g.width * g.height > best) {
        best = g.width * g.height
        claudeId = id
      }
    }
  }
  const g = claudeId ? geometry(await sh('xwininfo', ['-id', claudeId])) : undefined
  if (claudeId && !g) claudeId = undefined
  const area = screen.getDisplayMatching(g ?? bounds).bounds
  const visible = g && g.viewable && g.x + g.width > area.x && g.x < area.x + area.width
  if (!visible) {
    if (win.isVisible() && g) win.hide()
    if (g) return
  }
  const host = g ?? { x: area.x, y: area.y, width: area.width, height: area.height }
  const next = { x: host.x, y: host.y + host.height - SCENE_H, width: host.width, height: SCENE_H }
  const key = JSON.stringify(next)
  if (key !== placed) {
    placed = key
    bounds = next
    win.setBounds(next)
    const c = config()
    const center = next.width / 2 + c.offsetX
    win.webContents.send('layout', {
      promptLeft: Math.max(40, center - c.promptWidth / 2),
      promptRight: Math.min(next.width - 40, center + c.promptWidth / 2),
      floor: SCENE_H - c.bottom,
    })
  }
  if (!win.isVisible()) win.showInactive()
}
function geometry(text) {
  const n = k => Number((text.match(new RegExp(`${k}:\\s+(-?\\d+)`)) || [])[1])
  if (!text) return undefined
  return {
    x: n('Absolute upper-left X'),
    y: n('Absolute upper-left Y'),
    width: n('Width'),
    height: n('Height'),
    viewable: /Map State:\s+IsViewable/.test(text),
  }
}

ipcMain.on('handle', (_e, h) => (handle = h))
ipcMain.on('grab', (_e, g) => (grabbing = g))
ipcMain.on('cracked', (_e, data) => send({ type: 'crack', ...data }))
ipcMain.on('log', (_e, line) => process.stdout.write(`${line}\n`))

function body(req) {
  return new Promise(resolve => {
    let s = ''
    req.on('data', c => (s += c))
    req.on('end', () => {
      try {
        resolve(s ? JSON.parse(s) : {})
      } catch {
        resolve({})
      }
    })
  })
}

const server = http.createServer(async (req, res) => {
  // Browsers always send Origin on cross-site requests: refuse them, and
  // anything without the token.
  if (req.headers.origin || req.headers['x-whippee-token'] !== TOKEN || req.headers.host !== `127.0.0.1:${PORT}`) {
    res.writeHead(403).end()

    return
  }
  if (req.method === 'GET' && req.url === '/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' })
    res.write(': hi\n\n')
    listeners.add(res)
    req.on('close', () => listeners.delete(res))

    return
  }
  if (req.method === 'POST') {
    const data = await body(req)
    if (req.url === '/crack') win?.webContents.send('crack', {})
    else if (req.url === '/state') {
      const clean = {}
      if (typeof data.busy === 'boolean') clean.busy = data.busy
      if (Number.isFinite(data.tokens)) clean.tokens = data.tokens
      if (Number.isFinite(data.whips)) clean.whips = data.whips
      win?.webContents.send('state', clean)
    }
    else if (req.url === '/quit') setTimeout(() => app.quit(), 50)
    else if (req.url === '/record' && process.env.WHIPPEE_RECORD) record(data)
    res.writeHead(204).end()

    return
  }
  res.writeHead(404).end()
})

// Dev only (WHIPPEE_RECORD=1): grab the window's own frames, no desktop behind.
async function record({ dir, frames = 60, fps = 30, crop }) {
  const fs = require('node:fs')
  fs.mkdirSync(dir, { recursive: true })
  for (let i = 0; i < frames; i++) {
    const img = await win.webContents.capturePage(crop)
    fs.writeFileSync(path.join(dir, `f${String(i).padStart(3, '0')}.png`), img.toPNG())
    await new Promise(r => setTimeout(r, 1000 / fps))
  }
}

app.whenReady().then(() => {
  fs.mkdirSync(path.dirname(HEADER_FILE), { recursive: true, mode: 0o700 })
  fs.writeFileSync(HEADER_FILE, `x-whippee-token: ${TOKEN}\n`, { mode: 0o600 })
  fs.chmodSync(HEADER_FILE, 0o600)
  server.listen(PORT, '127.0.0.1')
  server.on('error', () => app.quit())
  // A transparent window needs the compositor up before it maps on X11.
  setTimeout(create, 300)
})

app.on('window-all-closed', () => app.quit())
