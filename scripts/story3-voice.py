#!/usr/bin/env python3
"""
Voice track and cue sheet for the third film, "The Last Contingency", from Snape's own recordings.

The three recordings in exports/story3/snape-voice (1.mp3, 2.mp3, 3.mp3) are one continuous read of the
script. This cuts them into the 19 narrated lines, in the middle of the pauses between lines, places the
lines one after another with a pause before each (the pauses are the drama), lays the scenes out around
them, and writes src/story3/cues.json so the pictures follow the voice.

Each line also gets `phrases`: the moments inside the line where speech starts again after a pause (seconds
from the start of the line). The scenes hang their beats on those, so a beat lands on the words, not on a guess.

  /tmp/kvenv/bin/python scripts/story3-voice.py     # needs numpy, soundfile and ffmpeg
"""
import json
import os
import subprocess
import wave

import numpy as np
import soundfile as sf

SR = 44100
SRC = "exports/story3/snape-voice"
OUT = "/tmp/s3"
os.makedirs(OUT, exist_ok=True)

# line id -> (recording, cut start, cut end in seconds). Cuts sit in the middle of the pauses between lines.
# "dead" and "sleeps" were read in one breath, so they are cut at the quietest moment between the two.
JOIN = 9.55
CUTS = {
    "so": (1, 0.0, 3.41), "dead": (1, 3.41, JOIN), "sleeps": (1, JOIN, 17.54),
    "touching": (1, 17.54, 20.64), "foolish": (1, 20.64, 29.07), "prepared": (1, 29.07, 39.58), "split": (1, 39.58, 52.17),
    "fortynine": (2, 0.0, 10.19), "ministry": (2, 10.19, 19.85), "same": (2, 19.85, 32.44), "once": (2, 32.44, 44.90),
    "tell": (2, 44.90, 49.45), "loyalty": (2, 49.45, 55.85),
    "everyteam": (3, 0.0, 20.98), "notknow": (3, 20.98, 29.75), "hosts": (3, 29.75, 39.76), "trust": (3, 39.76, 46.56),
    "fail": (3, 46.56, 57.94), "begin": (3, 57.94, 60.16),
}

# words inside a line that a picture hangs on: seconds from the start of the line (found by listening to the words
# in the recordings; good to a few tenths of a second). The scenes ask for these through mk('line', 'word').
MARKS = {
    "dead": {"horcruxes": 2.4, "destroyed": 3.3},
    "sleeps": {"sleeps": 1.7, "ignorant": 5.1},
    "touching": {"touching": 1.0},
    "foolish": {"arrogant": 3.6, "never": 5.2, "foolish": 6.1},
    "prepared": {"knew": 0.3, "destroy": 4.5, "so": 7.4, "prepared": 8.8},
    "split": {"split": 3.1, "fragments": 5.0, "sealed": 6.9},
    "fortynine": {"anchors": 0.0, "fragments": 2.3, "n49": 4.8, "waiting": 8.7},
    "ministry": {"seven": 3.4, "chosen": 5.5, "heaven": 7.0},
    "same": {"same": 1.8, "but": 5.7, "fragment": 8.5, "only": 9.9},
    "once": {"once": 3.8, "noone": 5.9, "shall": 10.4},
    "tell": {"tell": 2.4},
    "loyalty": {"loyalty": 1.4, "die": 3.7},
    "everyteam": {"serve": 3.8, "death": 6.5, "hiding": 7.6, "each": 12.2, "smiling": 16.2, "helping": 17.9, "waiting": 19.5},
    "notknow": {"know": 1.2, "late": 6.6},
    "hosts": {"rules": 2.2, "trust": 4.2},
    "trust": {"trust": 0.4, "choose": 3.5},
    "fail": {"fail": 0.8, "rescue": 5.1, "enough": 8.6},
    "begin": {"begin": 0.3},
}

# (scene, id, seconds of silence before the line)
LINES = [
    (1, "so", 4.0), (1, "dead", 1.0), (1, "sleeps", 0.5), (1, "touching", 1.2),
    (2, "foolish", 3.0), (2, "prepared", 1.2), (2, "split", 1.2), (2, "fortynine", 1.4),
    (3, "ministry", 3.0), (3, "same", 1.2), (3, "once", 1.2),
    (4, "tell", 3.5), (4, "loyalty", 1.6), (4, "everyteam", 1.6), (4, "notknow", 1.4), (4, "hosts", 1.4),
    (5, "trust", 3.0), (5, "fail", 1.4), (5, "begin", 2.0),
]
SCENE_TAIL = {1: 4.0, 2: 4.5, 3: 4.0, 4: 4.0, 5: 9.0}  # silence after a scene's last line, before the next scene
TARGET_RMS = 0.085  # every line is brought to the same loudness


def load(n):
    wav = f"{OUT}/snape-{n}.wav"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"{SRC}/{n}.mp3", "-ac", "1", "-ar", str(SR), wav], check=True)
    x, sr = sf.read(wav)
    assert sr == SR
    return x


SOURCES = {n: load(n) for n in (1, 2, 3)}


def clip(name):
    n, a, b = CUTS[name]
    x = SOURCES[n][int(a * SR) : int(b * SR)].copy()
    # short fades so a cut never clicks
    f = int(SR * 0.02)
    x[:f] *= np.linspace(0, 1, f)
    x[-f:] *= np.linspace(1, 0, f)
    speech = x[np.abs(x) > 0.02]
    x *= TARGET_RMS / max(np.sqrt(np.mean(speech**2)), 1e-6)
    return x


def trim(x, floor=0.015):
    """drop the silence at both ends, keeping 0.12 s of air before and 0.2 s after"""
    loud = np.where(np.abs(x) > floor)[0]
    a = max(loud[0] - int(SR * 0.12), 0)
    b = min(loud[-1] + int(SR * 0.2), len(x))
    return x[a:b]


def phrases(x, thresh=0.02, pause=0.2):
    """seconds where speech starts after a pause of at least `pause` (and the very first sound)"""
    w = int(SR * 0.02)
    k = len(x) // w
    r = np.sqrt(np.mean(x[: k * w].reshape(k, w) ** 2, axis=1))
    loud = r > thresh
    out, quiet = [], 10**9
    for i, on in enumerate(loud):
        if on and quiet * 0.02 >= pause:
            out.append(round(i * 0.02, 2))
        quiet = 0 if on else quiet + 1
    return out


# place the lines on one global clock
cursor = 0.0
placed = []  # (scene, id, global start, samples, phrases)
scenes = {}
for k, (scene, name, gap) in enumerate(LINES):
    v = trim(clip(name))
    if scene not in scenes:
        scenes[scene] = {"start": cursor}
    cursor += gap
    placed.append((scene, name, cursor, v, phrases(v)))
    cursor += len(v) / SR
    scenes[scene]["end"] = cursor + SCENE_TAIL[scene]
    if k + 1 < len(LINES) and LINES[k + 1][0] != scene:  # the next scene starts when this one ends
        cursor = scenes[scene]["end"]
total = scenes[5]["end"]

cues = {
    "total": round(total, 2),
    "scenes": [{"n": n, "start": round(s["start"], 2), "seconds": round(s["end"] - s["start"], 2)} for n, s in sorted(scenes.items())],
    "lines": {name: {"scene": scene, "at": round(start - scenes[scene]["start"], 2), "dur": round(len(v) / SR, 2), "phrases": ph, "marks": MARKS.get(name, {})} for scene, name, start, v, ph in placed},
}
os.makedirs("src/story3", exist_ok=True)
with open("src/story3/cues.json", "w") as f:
    json.dump(cues, f, indent=1)

N = int((total + 1) * SR)
track = np.zeros(N)
for _, _, start, v, _ in placed:
    i = int(start * SR)
    track[i : i + len(v)] += v
track /= max(np.max(np.abs(track)), 1e-6)
np.save(f"{OUT}/voice.npy", track)
with wave.open(f"{OUT}/voice.wav", "wb") as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((track * 0.95 * 32767).astype(np.int16).tobytes())

print("total", cues["total"], "s")
for s in cues["scenes"]:
    print("scene", s["n"], "starts", s["start"], "length", s["seconds"])
for name, c in cues["lines"].items():
    print(f"{name:10s} scene {c['scene']}  at {c['at']:6.2f}  dur {c['dur']:5.2f}  phrases {c['phrases']}")
