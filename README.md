# 🪢 Whippee

**Claude going too slow? Crack the whip.**

Whippee is a Claude Code plugin that makes Claude work leaner and faster, and
lets you literally whip it when it dawdles. Flick a physics whip into the bot in
the side pane: *CRACK!* Claude gets told to stop deliberating and ship.

It's not just a joke. Under the whip are features that cut real tokens without
cutting quality, plus a built-in A/B meter so you can see whether it's working.

## The band

A live strip right above your prompt box: total tokens burned, a pixel critter that
chills when Claude is idle and sweats when it's cooking, and a whip that snaps into
it with a **CRACK!** every time you whip (button, `/whip`, or a double clap).
Pure SVG animation (SMIL): smooth, with no JavaScript running per frame.

## What it does

| Feature | What it does | Why it saves tokens / time |
| --- | --- | --- |
| **Turbo mode** | Adds a fixed "work lean" section to Claude's system prompt: batch independent tool calls, read line ranges not whole files, no re-reads, targeted edits, no preamble or recap. | Less output, fewer round trips. The text never changes within a session, so the prompt cache stays warm. |
| **Read guard** | Refuses a repeat `Read` of a file that hasn't changed since Claude last read it (same range). The identical retry always goes through, and the memory resets on `/compact`. | Stops paying input tokens twice for the same file. |
| **Whip** 🪢 | Soft whip: a "hurry up" nudge rides along with Claude's next tool result, so no work is lost. Hard whip: interrupts the turn and restarts it with the nudge. | Breaks overthinking loops. |
| **A/B meter** 📊 | Records output tokens, total tokens and seconds for every turn, split by turbo on/off, and shows the % difference. | Shows you whether it actually helps. |
| **👏 Clap to whip** | Off by default. Turn it on and a double clap at your mic cracks the whip. A tiny local detector (~1% CPU) listens for the sharp, short shape of a clap; audio never leaves your machine and is never saved. Linux (PipeWire/Pulse/ALSA) and macOS (ffmpeg). | Hands-free nudge. |
| **Context meter** | Shows context % and session cost, plus a Compact button above 70%. | Compacting early keeps every turn cheaper. |

The whip pane is easy on your laptop: the physics run at 25 fps only while
the whip is moving, and the pane stops redrawing completely once it settles.

## Install

In Claude Code (terminal or the desktop app):

```
/plugin install whippee --marketplace ishaanluthra/whippee
```

## Use

| Command | |
| --- | --- |
| `/whippee` | open the pane |
| `/whippee on` / `off` | everything on/off (off = Claude untouched) |
| `/whippee turbo on` / `off` | turbo mode |
| `/whippee guard on` / `off` | read guard |
| `/whippee clap on` / `off` | double-clap to whip (uses the mic) |
| `/whip` | soft whip |
| `/whip hard` | interrupt + restart with a nudge |

In the pane: toggles at the top, the whip arena (move the mouse, flick the
tip into the bot), and the 🪢 Crack (`w`) and 💥 Hard whip (`h`) buttons.
Your settings carry over between sessions.

## Measure it yourself

- **In the app:** use Claude normally with Turbo on, then flip it off for a
  while. Once each side has 3+ turns, the 📊 line shows the % change in
  tokens and time. Different tasks vary a lot, so compare over many turns.
- **Controlled benchmark:** run the same tasks on fresh copies of a project,
  with and without the plugin:

  ```bash
  bench/bench.sh ~/code/some-project 2
  ```

  Edit `bench/tasks.txt` to use your own tasks. Note: this uses real usage
  (tasks × runs × 2 headless runs).

## Credits

Inspired by [OpenWhip](https://github.com/GitFrog1111/OpenWhip) by GitFrog1111,
the original "whip Claude" desktop toy. Whippee is an independent
implementation (no OpenWhip code or art) built as a native Claude Code plugin.

MIT licensed.
