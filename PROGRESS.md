# Progress

## 2026-12-21 — v0.1.0
- [x] Researched the source reel: it's OpenWhip (GitFrog1111, no license). Whippee is our own implementation, with credit.
- [x] Mod scaffold: manifest, hooks, `$.state` contract, crack sound (synthesised, ours)
- [x] Turbo mode: a constant system-prompt section (cache-safe)
- [x] Read guard: refuses one repeat read of an unchanged file (mtime check); the retry passes; resets on compact
- [x] Whip: soft (context on the next tool result) and hard (abort + resubmit); `/whip`, `/whip hard`
- [x] Toggles: `/whippee on|off`, `turbo on|off`, `guard on|off`, and pane buttons; persisted in `$.store`
- [x] Metrics: per-turn A/B (turbo on vs off: output tokens, total tokens, seconds), context %, cost, tokens saved by the guard
- [x] Whip arena: Verlet rope physics, sparks, CRACK banner, bot reactions; sleeps at rest (no idle CPU)
- [x] Clap to whip: opt-in; local double-clap detector (`assets/clap.py`, stdlib, ~1.3% CPU, 16 MB) through pw-record/parecord/arecord/ffmpeg
- [x] Band above the prompt (like the reel): SVG/SMIL, token counter, pixel critter idle/busy/hit states, whip snap with spline easing, CRACK! burst; the pane is now opened from ⚙ or `/whippee`
- [x] `bench/bench.sh`: headless A/B benchmark
- [x] `claude plugin validate` passes; 3/3 tests pass

## Next
- [ ] Tune clap thresholds on real claps (ATTACK, ABS_MIN in clap.py)
- [ ] Test live in the desktop app: pane layout, pointer feel, sound
- [ ] Run `bench/bench.sh` on a real project and put the numbers in the README
- [ ] Icon (512px PNG at .claude-plugin/icon.png)
- [ ] Publish: git init, public GitHub repo, demo GIF
- [ ] Ideas: auto-whip after N minutes with no tool call (opt-in); a Bash output trimmer (needs a benchmark first)
