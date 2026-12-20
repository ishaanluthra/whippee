#!/usr/bin/env bash
# A/B benchmark: the same tasks with Whippee off and on, in fresh copies of a
# project. Prints avg output tokens, total tokens, seconds and cost per mode.
#
#   bench/bench.sh <project-dir> [runs-per-task]
#
# Costs real usage: tasks x runs x 2 headless Claude runs.
set -euo pipefail

project=${1:?usage: bench/bench.sh <project-dir> [runs-per-task]}
runs=${2:-2}
here=$(cd "$(dirname "$0")" && pwd)
plugin=$(cd "$here/.." && pwd)
out="$here/results-$(date +%Y%m%d-%H%M%S).jsonl"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

while IFS= read -r task; do
  [ -z "$task" ] && continue
  for i in $(seq 1 "$runs"); do
    for mode in off on; do
      dir="$work/$mode-$i"
      rm -rf "$dir" && cp -r "$project" "$dir"
      args=(-p "$task" --output-format json --permission-mode acceptEdits)
      [ "$mode" = on ] && args+=(--plugin-dir "$plugin")
      echo "[$mode] run $i: $task" >&2
      (cd "$dir" && claude "${args[@]}" 2>/dev/null) |
        python3 -c 'import json,sys; r=json.load(sys.stdin); u=r.get("usage",{}); print(json.dumps({"mode":sys.argv[1],"task":sys.argv[2],"out":u.get("output_tokens",0),"in":u.get("input_tokens",0)+u.get("cache_creation_input_tokens",0)+u.get("cache_read_input_tokens",0),"ms":r.get("duration_ms",0),"usd":r.get("total_cost_usd",0),"turns":r.get("num_turns",0)}))' "$mode" "$task" >>"$out" || echo "  run failed" >&2
    done
  done
done <"$here/tasks.txt"

python3 - "$out" <<'PY'
import json, sys
rows = [json.loads(l) for l in open(sys.argv[1])]
def avg(mode, k):
    v = [r[k] for r in rows if r["mode"] == mode]
    return sum(v) / len(v) if v else 0
print(f"\nresults: {sys.argv[1]}")
print(f"{'':10}{'out tok':>10}{'all tok':>12}{'sec':>8}{'usd':>8}{'steps':>7}")
for m in ("off", "on"):
    print(f"{'whippee '+m:10}{avg(m,'out'):>10.0f}{avg(m,'in')+avg(m,'out'):>12.0f}{avg(m,'ms')/1000:>8.1f}{avg(m,'usd'):>8.3f}{avg(m,'turns'):>7.1f}")
for k, name in (("out", "output tokens"), ("ms", "time"), ("usd", "cost")):
    a, b = avg("on", k), avg("off", k)
    if b: print(f"whippee on vs off: {round((a - b) / b * 100):+d}% {name}")
PY
