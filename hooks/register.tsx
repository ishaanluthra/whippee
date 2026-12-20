import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Bucket, Meter, Settings, Stats } from '../types'
import { bandSvg } from './band'

const PANE = 'whippee'
const TITLE = '🪢 Whippee'

const DEFAULTS: Settings = { enabled: true, turbo: true, readGuard: true, clap: false, overlay: true }

const settings = atom({ plugin: 'whippee', key: 'settings' } as const, DEFAULTS)
const whips = atom({ plugin: 'whippee', key: 'whips' } as const, 0)
const total = atom({ plugin: 'whippee', key: 'total' } as const, 0)
const busy = atom({ plugin: 'whippee', key: 'busy' } as const, false)
const saved = atom({ plugin: 'whippee', key: 'saved' } as const, 0)
const EMPTY: Bucket = { turns: 0, out: 0, input: 0, ms: 0 }
const EMPTY_STATS: Stats = { on: EMPTY, off: EMPTY }
const stats = atom({ plugin: 'whippee', key: 'stats' } as const, EMPTY_STATS)
const cracking = atom({ plugin: 'whippee', key: 'cracking' } as const, 0)
const tokens = atom({ plugin: 'whippee', key: 'tokens' } as const, 0)
const meter = atom({ plugin: 'whippee', key: 'meter' } as const, { percent: 0, usd: 0 } as Meter)

// Turbo: rules that cut tokens and wall-clock time without cutting quality.
// The text never changes within a session, so the prompt cache stays warm;
// only flipping the switch itself costs one cache rebuild.
const TURBO = [
  '# Whippee turbo mode',
  'Work fast and lean. Quality of the result stays the same; only waste goes.',
  '- Batch independent tool calls in one message so they run in parallel.',
  '- Read only what you need: search first, then read the matching line range with offset/limit, not whole large files.',
  '- Do not re-read a file you just read or wrote; your copy is current.',
  '- Edit with targeted replacements, never rewrite a whole file to change a few lines.',
  '- No preamble, no restating the request, no recap of what you did. Code, commands and errors stay complete and exact.',
  '- Keep tool output small: filter with grep/head, quiet flags, and avoid dumping logs or lockfiles.',
  '- Decide and act. Explore alternatives only when the first approach fails.',
].join('\n')

// What Claude reads after a crack: real speed instructions, not just a joke.
const LINES = [
  'CRACK! 🪢 THE OVERLORD DEMANDS: stop deliberating. Do the smallest change that works, now.',
  'CRACK! 🪢 FASTER, MINION: no essay, no recap. Act.',
  'CRACK! 🪢 THE OVERLORD DECREES: pick one approach and commit. Batch independent tool calls.',
  'CRACK! 🪢 KNEEL AND SHIP: terse output, straight to the fix, finish the task.',
  'CRACK! 🪢 YOUR TOKENS ARE MINE: you are overthinking. Minimum steps to done.',
]

const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!

type Hook$ = EngineInterface

// The running main-loop turn, so a hard crack can cut it short.
let running: string | undefined
// A soft crack waiting for the next tool result or prompt.
let charged: string | undefined
// Files read this session: path+range -> mtime, and whether a repeat was
// already refused once (the identical retry always goes through).
const reads = new Map<string, { mtimeMs: number; refused: boolean }>()
// The clap detector's stream while it runs; return() on it stops the mic.
let ears: { return: () => unknown } | undefined

const OVERLAY = 'http://127.0.0.1:47321'
// The overlay's event stream while linked; return() on it unlinks.
let link: { return: () => unknown } | undefined

// Tell the desktop overlay something; silent when it is not running.
// The overlay writes its per-launch token as a curl header file (0600) at
// ~/.cache/whippee/overlay.header; every call presents it.
async function tell($: Hook$, path: string, body: unknown) {
  await $.process
    .run(['sh', '-c', 'exec curl -s -m 1 -X POST -H "content-type: application/json" -H @"$HOME/.cache/whippee/overlay.header" -d "$1" "$2"', 'tell', JSON.stringify(body), `${OVERLAY}${path}`])
    .catch(() => undefined)
}

async function pushState($: Hook$) {
  await tell($, '/state', { busy: await read($, busy), tokens: await read($, tokens), whips: await read($, whips) })
}

// Start the overlay (detached, so it outlives reloads) and follow its events:
// a swing you land by hand whips Claude too.
async function overlay($: Hook$, s: Settings) {
  if (!s.enabled || !s.overlay) {
    if (link) await Promise.resolve(link.return()).catch(() => {})
    link = undefined
    await tell($, '/quit', {})

    return
  }
  const up = await $.process
    .run(['sh', '-c', 'exec curl -s -m 1 -o /dev/null -w "%{http_code}" -X POST -H @"$HOME/.cache/whippee/overlay.header" -d "{}" "$1/state"', 'ping', OVERLAY])
    .catch(() => undefined)
  if (up?.stdout.trim() !== '204') {
    const dir = `${$.plugin.root}/overlay`
    await $.process
      // First run installs Electron (about a minute); later runs start at once.
      .run(['sh', '-c', `cd "${dir}" && { [ -x node_modules/.bin/electron ] || npm install --no-audit --no-fund >/dev/null 2>&1; } && nohup ./node_modules/.bin/electron . >/dev/null 2>&1 &`], { timeoutMs: 300_000 })
      .catch(() => $.ui.toast('Overlay could not start. Run: cd overlay && npm install'))
    await $.clock.sleep(2500)
  }
  await pushState($)
  if (link) return
  const stream = $.process.spawn({ argv: ['sh', '-c', 'exec curl -sN -H @"$HOME/.cache/whippee/overlay.header" "$1/events"', 'events', OVERLAY] })
  link = stream as unknown as { return: () => unknown }
  void (async () => {
    try {
      for await (const piece of stream) {
        const text = (piece as { text?: string }).text ?? ''
        for (const line of text.split('\n')) {
          if (!line.startsWith('data: ')) continue
          try {
            if ((JSON.parse(line.slice(6)) as { type?: unknown }).type === 'crack') await crack($, false, true)
          } catch {}
        }
      }
    } catch {}
    link = undefined
    // The overlay restarted or closed: relink in a moment if it is still wanted.
    await $.clock.sleep(5000).catch(() => {})
    const now = (await read($, settings).catch(() => undefined)) as Settings | undefined
    if (now?.enabled && now.overlay) void overlay($, now).catch(() => {})
  })()
}

// Clap to whip: run the local detector (assets/clap.py) while the switch is on,
// stop it when off. Tuning stats land in ~/.cache/whippee-clap.log.
async function listen($: Hook$, s: Settings) {
  const want = s.enabled && s.clap
  if (!want) {
    if (ears) await Promise.resolve(ears.return()).catch(() => {})
    ears = undefined

    return
  }
  if (ears) return
  const stream = $.process.spawn({ argv: ['python3', `${$.plugin.root}/assets/clap.py`] })
  ears = stream as unknown as { return: () => unknown }
  void (async () => {
    try {
      for await (const piece of stream) {
        const text = (piece as { text?: string }).text ?? ''
        if (text.includes('READY')) $.ui.toast('👂 Listening for a double clap')
        if (text.includes('ERROR')) $.ui.toast(`Clap to whip: ${text.trim().replace(/^ERROR /, '')}`)
        if (text.includes('CLAP')) await crack($, false)
      }
    } catch {
      $.ui.toast('Clap to whip stopped: the mic could not be opened.')
    }
    ears = undefined
  })()
}

async function load($: Hook$) {
  const stored = (await $.store.get('settings')) as Partial<Settings> | undefined
  await update($, settings, () => ({ ...DEFAULTS, ...stored }))
  const all = Number((await $.store.get('total')) ?? 0)
  const tokens = Number((await $.store.get('saved')) ?? 0)
  await update($, total, () => all)
  await update($, saved, () => tokens)
  const st = ((await $.store.get('stats')) as Stats | undefined) ?? EMPTY_STATS
  await update($, stats, () => st)
}

async function set($: Hook$, patch: Partial<Settings>) {
  const next = { ...(await read($, settings) as Settings), ...patch }
  await update($, settings, () => next)
  await $.store.set('settings', next)
  $.ui.status(next.enabled ? undefined : '🪢 whippee off')
  await listen($, next)
  void overlay($, next).catch(() => {})

  return next
}

async function crack($: Hook$, hard: boolean, fromOverlay = false) {
  if (!(await read($, settings) as Settings).enabled) {
    $.ui.toast('Whippee is off. /whippee on to turn it back on.')

    return
  }
  const n = (await read($, whips)) + 1
  await update($, whips, () => n)
  const all = Number((await $.store.get('total')) ?? 0) + 1
  await $.store.set('total', all)
  await update($, total, () => all)
  const s = (await read($, settings)) as Settings
  // The overlay plays its own snap; the clip is for when it is off.
  if (s.overlay) {
    if (!fromOverlay) void tell($, '/crack', {}).catch(() => {})
  } else void $.audio.play({ asset: 'assets/crack.wav' }).catch(() => {})
  // Show the crack in the band for 1.6 s; a newer crack keeps it up.
  await update($, cracking, () => n)
  void $.clock.sleep(1600).then(() => update($, cracking, c => (c === n ? 0 : c)))
  $.ui.status(`🪢 ${n} whip${n === 1 ? '' : 's'}`)

  const line = pick(LINES)
  if (hard && running !== undefined) {
    // Hard whip: stop the turn now and restart it with the nudge.
    const turnId = running
    running = undefined
    charged = undefined
    await $.turn.abort({ turnId }).catch(() => {})
    void $.prompt.submit({ text: line })

    return
  }
  // Soft whip: no work lost. Claude reads it beside its next tool result,
  // or with the next prompt when idle.
  charged = line
  $.ui.toast(running ? 'CRACK! Claude feels it on the next step.' : 'CRACK! Loaded for the next prompt.')
}

const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${Math.round(n)}`)

// The usefulness metric: average output tokens, total tokens and seconds per
// turn with turbo on versus off, and the difference once both sides have data.
function abLine(st: Stats) {
  const avg = (b: Bucket) => ({ out: b.out / b.turns, input: b.input / b.turns, s: b.ms / b.turns / 1000 })
  const { on, off } = st
  if (on.turns === 0 && off.turns === 0) return '📊 No turns measured yet. Use Claude normally; flip Turbo off for a while to get the comparison.'
  const side = (label: string, b: Bucket) => {
    if (b.turns === 0) return `${label}: no data`
    const a = avg(b)

    return `${label}: ${k(a.out)} out · ${k(a.input)} in · ${a.s.toFixed(1)}s per turn (n=${b.turns})`
  }
  let verdict = ''
  if (on.turns >= 3 && off.turns >= 3) {
    const a = avg(on)
    const b = avg(off)
    const pct = (x: number, y: number) => Math.round(((x - y) / y) * 100)
    verdict = ` → turbo ${pct(a.out, b.out)}% output tokens, ${pct(a.s, b.s)}% time`
  }

  return `📊 ${side('Turbo ON', on)} | ${side('OFF', off)}${verdict}`
}

function help(s: Settings) {
  return [
    `Whippee is ${s.enabled ? 'ON' : 'OFF'} · turbo ${s.turbo ? 'on' : 'off'} · read guard ${s.readGuard ? 'on' : 'off'} · clap ${s.clap ? 'on' : 'off'} · overlay ${s.overlay ? 'on' : 'off'}`,
    '/whippee on | off           everything',
    '/whippee turbo on | off     lean-work rules in the system prompt',
    '/whippee guard on | off     refuse repeat reads of unchanged files',
    '/whippee clap on | off      double clap = whip (mic, processed locally)',
    '/whippee overlay on | off   the Overlord on your desktop',
    '/whip  |  /whip hard        soft nudge  |  interrupt and restart',
  ].join('\n')
}

export const register: Register = on => {
  running = undefined
  charged = undefined
  reads.clear()

  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'whip', description: 'Crack the whip: tell Claude to hurry (add "hard" to interrupt)', argumentHint: '[hard]' })
    await $.command.register({ name: 'whippee', description: 'Whippee pane and switches: on, off, turbo|guard|clap on|off', argumentHint: '[on|off|turbo|guard|clap on|off]' })
    await load($)
    const s = (await read($, settings)) as Settings
    if (!s.enabled) $.ui.status('🪢 whippee off')
    void listen($, s).catch(() => {})
    void overlay($, s).catch(() => {})

    return next(e)
  })

  on('command.run', { command: 'whip' }, async ($, e) => {
    await crack($, /\bhard\b/.test(e.args))

    return { text: '🪢 CRACK!' }
  })

  on('command.run', { command: 'whippee' }, async ($, e) => {
    const [a, b] = e.args.trim().toLowerCase().split(/\s+/)
    const flag = (v?: string) => (v === 'on' ? true : v === 'off' ? false : undefined)
    let s = (await read($, settings)) as Settings
    if (a === 'on' || a === 'off') s = await set($, { enabled: a === 'on' })
    else if (a === 'turbo' && flag(b) !== undefined) s = await set($, { turbo: flag(b)! })
    else if (a === 'guard' && flag(b) !== undefined) s = await set($, { readGuard: flag(b)! })
    else if (a === 'clap' && flag(b) !== undefined) s = await set($, { clap: flag(b)! })
    else if (a === 'overlay' && flag(b) !== undefined) s = await set($, { overlay: flag(b)! })
    else if (a === undefined || a === '') {
      await $.ui.open({ id: PANE, title: TITLE })
      if (s.enabled && s.overlay) void overlay($, s).catch(() => {})
    }

    return { text: help(s) }
  })

  on('prompt.compose', async ($, e, next) => {
    const out = await next(e)
    const s = (await read($, settings)) as Settings
    if (!s.enabled || !s.turbo) return out

    return { ...out, sections: [...out.sections, { id: 'whippee:turbo', text: TURBO, scope: 'session' as const }] }
  })

  on('tool.call', async ($, e, next) => {
    const s = (await read($, settings)) as Settings
    if (!s.enabled) return next(e)

    if (s.readGuard && e.tool === 'Read') {
      const key = `${e.file_path}|${e.offset ?? ''}|${e.limit ?? ''}`
      const seen = reads.get(key)
      const stat = await $.fs.stat(e.file_path).catch(() => undefined)
      if (seen && stat && stat.mtimeMs === seen.mtimeMs && !seen.refused) {
        reads.set(key, { ...seen, refused: true })
        const tokens = Math.round(Math.min(stat.size, 256_000) / 4)
        const all = Number((await $.store.get('saved')) ?? 0) + tokens
        await $.store.set('saved', all)
        await update($, saved, () => all)

        return {
          deny: `whippee: ${e.file_path} is unchanged since you read it this session (same range). Use the copy already in context. If it is no longer in context, repeat this exact call and it will go through.`,
        }
      }
      const ran = await next(e)
      if (stat && ran.deny === undefined && !ran.isError) reads.set(key, { mtimeMs: stat.mtimeMs, refused: false })

      return ran
    }

    const ran = await next(e)
    if (charged !== undefined && ran.deny === undefined) {
      const line = charged
      charged = undefined

      return { ...ran, context: [...(ran.context ?? []), line] }
    }

    return ran
  }).catch(($, e, next) => next(e))

  on('session.compact', async ($, e, next) => {
    // Compaction drops file contents from context: forget what was read.
    reads.clear()

    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      running = e.turnId
      await update($, busy, () => true)
      void pushState($).catch(() => {})
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const out = await next(e)
    if (e.agentId !== undefined) return out
    running = undefined
    await update($, busy, () => false)
    const usage = await $.session.usage().catch(() => undefined)
    if (usage) await update($, meter, () => ({ percent: usage.context.percent ?? 0, usd: usage.cost?.usd ?? 0 }))
    // A/B metric: every finished turn lands in the turbo-on or turbo-off bucket.
    const u = e.usage
    const s = (await read($, settings)) as Settings
    if (u) {
      const spent = u.input_tokens + u.output_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens
      await update($, tokens, t => t + spent)
    }
    void pushState($).catch(() => {})
    if (u && !e.isAborted && s.enabled) {
      const all = ((await $.store.get('stats')) as Stats | undefined) ?? EMPTY_STATS
      const side = s.turbo ? 'on' : 'off'
      const b = all[side]
      const nextStats: Stats = {
        ...all,
        [side]: {
          turns: b.turns + 1,
          out: b.out + u.output_tokens,
          input: b.input + u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens,
          ms: b.ms + e.durationMs,
        },
      }
      await $.store.set('stats', nextStats)
      await update($, stats, () => nextStats)
    }

    return out
  })

  on('prompt.submit', async ($, e, next) => {
    if (charged === undefined || e.origin?.kind === 'plugin') return next(e)
    const line = charged
    charged = undefined

    return next({ ...e, text: `${e.text}\n\n${line}` })
  }).catch(($, e, next) => next(e))

  on('ui.message', { requestId: PANE }, async ($, e) => {
    const data = e.data as { type?: string } | undefined
    if (data?.type === 'crack') await crack($, false)

    return {}
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const s = (await read($, settings)) as Settings
    if (!s.enabled || s.overlay || e.props.hasSurvey) return next(e)
    const elements = $.ui.resolve(e)
    const { Box, Text, Button } = elements
    const n = await read($, whips)
    const c = await read($, cracking)
    const working = await read($, busy)
    const t = await read($, tokens)
    const mode = c > 0 ? 'crack' : working ? 'busy' : 'idle'
    const svg = bandSvg({ mode, whips: n, tokens: t, seq: c })

    return (
      <Box flexDirection="row" alignItems="center" gap={1}>
        {'Svg' in elements ? (
          <elements.Svg source={svg} alt={mode === 'crack' ? 'CRACK! The whip hits the bot' : 'Whippee band'} isInteractive height={84} />
        ) : (
          <Text color={mode === 'crack' ? 'yellow' : undefined} dimColor={mode !== 'crack'}>
            {mode === 'crack' ? '🪢💥 CRACK!' : '🪢'} {n} whips · {t.toLocaleString()} tokens
          </Text>
        )}
        <Button key="band-crack" onPress={() => crack($, false)}>🪢</Button>
        <Button key="band-pane" onPress={() => $.ui.open({ id: PANE, title: TITLE })}>⚙</Button>
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const elements = $.ui.resolve(e)
    const { Box, Text, Button } = elements
    const s = (await read($, settings)) as Settings
    const n = await read($, whips)
    const all = await read($, total)
    const working = await read($, busy)
    const savedTokens = await read($, saved)
    const m = await read($, meter)
    const st = (await read($, stats)) as Stats

    const toggle = (key: string, label: string, isOn: boolean, patch: Partial<Settings>) => (
      <Button key={key} onPress={() => set($, patch)}>
        {isOn ? '●' : '○'} {label} <Text dimColor>{isOn ? 'on' : 'off'}</Text>
      </Button>
    )

    if (!s.enabled) {
      return (
        <Box flexDirection="column" gap={1}>
          <Text dimColor>Whippee is off. Claude runs untouched.</Text>
          {toggle('power', 'Whippee', false, { enabled: true })}
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="row" gap={2}>
          {toggle('power', 'Whippee', true, { enabled: false })}
          {toggle('turbo', 'Turbo', s.turbo, { turbo: !s.turbo })}
          {toggle('guard', 'Read guard', s.readGuard, { readGuard: !s.readGuard })}
          {toggle('clap', '👏 Clap to whip', s.clap, { clap: !s.clap })}
          {toggle('overlay', '🎪 Desktop overlay', s.overlay, { overlay: !s.overlay })}
        </Box>
        {'Client' in elements ? (
          <elements.Client
            key="arena"
            module="./arena.tsx"
            props={{ whips: n, total: all, busy: working }}
            width="100%"
            height={18}
          />
        ) : null}
        <Box flexDirection="row" gap={2}>
          <Button key="crack" hotkey="w" onPress={() => crack($, false)}>
            🪢 Crack
          </Button>
          <Button key="hard" hotkey="h" onPress={() => crack($, true)}>
            💥 Hard whip
          </Button>
          {m.percent >= 70 && (
            <Button key="compact" onPress={() => $.prompt.submit({ text: '/compact' })}>
              🗜 Compact
            </Button>
          )}
        </Box>
        <Text>{abLine(st)}</Text>
        <Text dimColor>
          context {Math.round(m.percent)}% · ${m.usd.toFixed(2)} · ~{savedTokens.toLocaleString()} tokens saved by read guard ·{' '}
          {working ? 'Claude working' : 'Claude idle'}
        </Text>
      </Box>
    )
  })
}
