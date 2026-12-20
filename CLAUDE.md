# Whippee — notes for Claude

A Claude Code plugin ("mod"). The repo root is the plugin, and it is also its own marketplace.

## Layout
- `.claude-plugin/plugin.json`: the manifest; `marketplace.json`: one entry, `source: "./"`
- `hooks/hooks.json`: names the hooks module `./register.tsx`
- `hooks/register.tsx`: all the hooks: settings toggles, turbo (`prompt.compose`), read guard (`tool.call` on Read), whip, A/B stats (`turn.complete`), the pane (`ui.render` Pane `whippee`)
- `hooks/arena.tsx`: the `Client` surface module for the whip arena (Verlet rope on a cell grid, no `$`; it talks to hooks with `post({ type: 'crack' })`)
- `overlay/`: Electron desktop overlay (`main.js` window + HTTP bridge, `overlay.js` canvas scene + physics). Run it: `cd overlay && npx electron .`; dev frame capture with `WHIPPEE_RECORD=1` + `POST /record`
- `types/index.d.ts`: the `$.state` contract. Every atom key must be declared here
- `hooks/whippee.test.ts`: tests; `bench/`: the A/B benchmark

## Rules
- Overlay: never cover the prompt box at rest; only the lash crosses it. Keep idle at 30 fps or below.
- The Overlord and the slime are original art. Don't make either look like a trademarked character.
- Helpers that take `$` must be top-level `function` declarations (the validator refuses closures that take `$`).
- Gating hooks (`tool.call`, `prompt.submit`, `session.compact`) end with `.catch(($, e, next) => next(e))`: the plugin must never block Claude.
- The turbo text must stay constant within a session, so the prompt cache stays warm.
- Arena performance: no work while asleep. Any new animation must end in the rest state.
- Every feature checks `settings.enabled`. Off means Claude is untouched.

## Commands
```bash
claude plugin validate .
claude plugin test .
```
Dev copy that hot-reloads: `~/.claude/dev-mods/<session>/whippee/`. Copy changes back to this repo.
