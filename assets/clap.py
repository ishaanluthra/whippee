#!/usr/bin/env python3
"""Whippee clap detector: prints CLAP on a double clap heard by the mic.

Reads 16 kHz mono 16-bit audio from the first recorder found (pw-record,
parecord, arecord, or ffmpeg on macOS). Everything stays in memory: nothing is
saved or sent anywhere. Stdlib only, about 1% of one CPU core.

A clap is a sharp transient: loud against the room's noise floor, a fast
attack, and gone within ~70 ms (speech and music stay loud for longer). Two
of them 120-700 ms apart make a double clap, which rules out desk bumps and
single loud keys. Pass --single to fire on every clap.
"""

import array
import math
import shutil
import subprocess
import sys
import time

RATE = 16000
FRAME = 160  # 10 ms
ATTACK = 6.0  # peak vs noise floor
ABS_MIN = 1800  # ignore anything quieter than this RMS
DECAY_FRAMES = 7  # must fall back within 70 ms
PAIR_MIN, PAIR_MAX = 0.12, 0.7
COOLDOWN = 1.2


def recorder():
    raw = ["--rate", str(RATE), "--channels", "1", "--format", "s16"]
    if shutil.which("pw-record"):
        return ["pw-record", *raw, "-"]
    if shutil.which("parecord"):
        return ["parecord", "--raw", f"--rate={RATE}", "--channels=1", "--format=s16le"]
    if shutil.which("arecord"):
        return ["arecord", "-q", "-f", "S16_LE", "-r", str(RATE), "-c", "1", "-t", "raw"]
    if shutil.which("ffmpeg") and sys.platform == "darwin":
        return ["ffmpeg", "-loglevel", "quiet", "-f", "avfoundation", "-i", ":0",
                "-ac", "1", "-ar", str(RATE), "-f", "s16le", "-"]
    return None


def main():
    single = "--single" in sys.argv
    cmd = recorder()
    if cmd is None:
        print("ERROR no recorder found (install pipewire, pulseaudio-utils, alsa-utils or ffmpeg)", flush=True)
        return 1
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
    print("READY", flush=True)

    floor = 300.0
    prev = 0.0
    peak = 0.0  # > 0 while a candidate transient is decaying
    since_peak = 0
    last_clap = 0.0
    last_fire = 0.0
    need = FRAME * 2
    buf = b""
    while True:
        chunk = proc.stdout.read(need * 10)
        if not chunk:
            print("ERROR mic stream ended", flush=True)
            return 1
        buf += chunk
        while len(buf) >= need:
            frame, buf = buf[:need], buf[need:]
            a = array.array("h", frame)
            rms = math.sqrt(sum(x * x for x in a) / FRAME)

            if peak:
                since_peak += 1
                if rms < peak / 4:
                    # Short and sharp: a clap.
                    peak = 0.0
                    now = time.monotonic()
                    if now - last_fire < COOLDOWN:
                        continue
                    if single or PAIR_MIN <= now - last_clap <= PAIR_MAX:
                        print("CLAP", flush=True)
                        last_fire = now
                        last_clap = 0.0
                    else:
                        last_clap = now
                elif since_peak > DECAY_FRAMES:
                    peak = 0.0  # too long: speech, music, a door
            elif rms > max(floor * ATTACK, ABS_MIN) and rms > prev * 3:
                peak, since_peak = rms, 0
            else:
                floor = floor * 0.995 + rms * 0.005

            prev = rms


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        pass
