<div align="center">

# 🪢 Whippee

### Claude too slow? Become its Overlord.

An iron-masked Overlord lives on your desktop next to Claude Code.<br>
Clap twice, type `/whip`, or grab the neon whip with your mouse: **CRACK!**<br>
Claude gets whipped back into shape, and spends fewer tokens while it's at it.

[![MIT License](https://img.shields.io/badge/license-MIT-d7263d?style=flat-square)](LICENSE)
[![Claude Code plugin](https://img.shields.io/badge/Claude%20Code-plugin-3d7bff?style=flat-square)](#install)
[![Platforms](https://img.shields.io/badge/Linux%20%C2%B7%20macOS-supported-ffd23f?style=flat-square)](#requirements)
[![Mic stays local](https://img.shields.io/badge/mic-100%25%20local-22c55e?style=flat-square)](#privacy)

<img src="docs/demo.gif" alt="The Overlord lashes Claude's slime with a neon whip: CRACK! MORE TOKENS." width="860">

</div>

---

## Why

Watching Claude think for 50 minutes is pain. Whippee gives you two things:

1. **A real token diet.** Turbo mode and the read guard cut wasted output and repeat file reads without dumbing Claude down, and a built-in A/B meter shows you the difference.
2. **Unlimited power.** A pixel Overlord standing on your screen, a glowing rope-physics whip, and a slime that sleeps, cooks and gets *absolutely cracked*.

## Features

| | |
| --- | --- |
| 🎪 **Desktop Overlord** | A transparent overlay that lives right on your screen beside the Claude window. The slime sits left of the prompt box, the Overlord stands to its right, and the prompt itself is never covered. Drag the slime wherever you like and he still lands every lash. |
| 🌈 **Neon whip** | Verlet rope physics, a color-shifting glow, a tip trail, hit-stop, screen shake and sparks. Grab the handle and swing it yourself. |
| 👏 **Clap to whip** | Clap twice and Claude feels it. A tiny local detector, about 1% CPU. |
| ⚡ **Turbo mode** | A fixed "work lean" section in Claude's system prompt: parallel tool calls, read line ranges instead of whole files, targeted edits, no preamble, no recap. It never changes mid-session, so the prompt cache stays warm. |
| 🛡️ **Read guard** | Refuses a repeat `Read` of a file that hasn't changed. An identical retry always goes through, and the guard resets on `/compact`. |
| 🪢 **Smart whip** | A soft whip slips a decree in beside Claude's next tool result, so no work is lost. `/whip hard` interrupts and restarts the turn. |
| 📊 **A/B meter** | Every turn is logged with turbo on or off: output tokens, total tokens, seconds, and the % difference between them. |
| 🎛️ **Every switch** | `/whippee off` and Claude is untouched. Each feature toggles on its own, and your settings persist. |

## Install

In Claude Code (terminal or the desktop app):

```
/plugin install whippee --marketplace ishaanluthra/whippee
```

On first launch the overlay installs its runtime (Electron, about a minute). After that, `/whippee` opens the controls.

### Requirements

- Claude Code with plugin support
- Node.js 20+ (for the overlay)
- **Linux (X11)** with a compositor (picom, KWin or Mutter) for transparency, and `xdotool` + `xwininfo` so the overlay can follow the Claude window. **macOS** works with the overlay over the bottom of your main screen.
- For clap to whip: PipeWire, PulseAudio or ALSA (Linux), or `ffmpeg` (macOS)

## Commands

| Command | What it does |
| --- | --- |
| `/whippee` | open the control pane and start the overlay |
| `/whippee on` · `off` | everything on or off (off means Claude is untouched) |
| `/whippee turbo on` · `off` | lean-work rules |
| `/whippee guard on` · `off` | read guard |
| `/whippee clap on` · `off` | double clap to whip (uses the mic) |
| `/whippee overlay on` · `off` | the Overlord on your desktop |
| `/whip` | soft whip |
| `/whip hard` | interrupt and restart with a decree |

## Does it actually save tokens?

The whip itself is a nudge, not a compressor. The savings come from **turbo** and the **read guard**. Don't take our word for it:

- **In the app:** use Claude with turbo on, then flip it off for a while. Once each side has 3 or more turns, the 📊 line in the pane shows the % change.
- **Benchmark:** `bench/bench.sh ~/code/some-project 2` runs the same tasks with and without Whippee on fresh copies of a project. It uses real usage: tasks × runs × 2.

## Performance

Measured on a 1920×1080 Linux laptop with picom:

| State | CPU (overlay + compositor) |
| --- | --- |
| Idle, breathing at 24 fps | ~30% of one core (≈3% of a 12-core laptop) |
| Lashing / dragging, 60 fps | short bursts, then back to idle |
| Clap detector | ~1.3% |

The glow is additive multi-pass strokes rather than `shadowBlur`, the glow sprites are pre-rendered, and each frame only redraws the area that changed. If you want it lighter, `/whippee overlay off` keeps everything else.

## Privacy

Clap detection reads your mic through a local recorder, keeps the audio in memory, and only ever looks at loudness. Nothing is saved or sent anywhere. The only things written to disk are numbers (`~/.cache/whippee-clap.log`, for tuning).

## How it works

```
Claude Code ── whippee plugin (hooks/register.tsx)
                 ├─ turbo: prompt.compose → one fixed system-prompt section
                 ├─ read guard: tool.call(Read) → refuse unchanged repeats
                 ├─ whip: context on the next tool result, or abort + resubmit
                 ├─ A/B meter: turn.complete usage → turbo on/off buckets
                 └─ talks to the overlay on 127.0.0.1:47321
                        ▲ POST /crack /state     ▼ SSE /events (your swings)
overlay/ (Electron) ── transparent, click-through, always on top,
                       follows the Claude window, canvas + rope physics
assets/clap.py ── local double-clap detector
```

## Credits

Inspired by the "whip Claude" craze and [OpenWhip](https://github.com/GitFrog1111/OpenWhip) by GitFrog1111. Whippee is an independent implementation with its own code and pixel art.

## License

[MIT](LICENSE). Go forth and rule.
