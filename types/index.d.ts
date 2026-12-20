export type Settings = { enabled: boolean; turbo: boolean; readGuard: boolean; clap: boolean; overlay: boolean }
export type Meter = { percent: number; usd: number }
export type Bucket = { turns: number; out: number; input: number; ms: number }
export type Stats = { on: Bucket; off: Bucket }

declare module 'claude-code' {
  interface PluginState {
    whippee: {
      settings: Settings
      whips: number
      total: number
      busy: boolean
      saved: number
      meter: Meter
      stats: Stats
      cracking: number
      tokens: number
    }
  }
}
