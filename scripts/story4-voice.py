#!/usr/bin/env python3
"""
Voice track and cue sheet for the fourth film, "The Final Horcrux", from the Dark Lord's own recordings.

The three recordings in exports/story4/voldemort-voice (1.mp3, 2.mp3, 3.mp3) are a continuous read of the script.
This cuts them into the 16 narrated lines at the middle of the pauses between lines, places the lines one after
another with a pause before each, lays the scenes out around them, and writes src/story4/cues.json so the pictures
follow the voice. Words that a picture hangs on are named in MARKS, as seconds in the recording they came from
(found from the recognised words and the pauses); the cue sheet turns them into seconds inside each line.

  /tmp/kvenv/bin/python scripts/story4-voice.py     # needs numpy, soundfile and ffmpeg
Writes src/story4/cues.json and /tmp/s4/voice.npy (read by story4-audio.py).

The earlier placeholder voice (Kokoro text-to-speech) is kept in story4-voice-tts.py.
"""
import json
import os
import subprocess
import wave

import numpy as np
import soundfile as sf

SR = 44100
SRC = "exports/story4/voldemort-voice"
OUT = "/tmp/s4"
os.makedirs(OUT, exist_ok=True)

# line id -> (recording, cut start, cut end in seconds). Cuts sit in the middle of the pauses between lines.
CUTS = {
    "hello": (1, 0.0, 8.15), "some": (1, 8.15, 15.84), "matters": (1, 15.84, 19.10), "felt": (1, 19.10, 30.03),
    "yet": (1, 30.03, 40.60), "one": (1, 40.60, 47.58), "walks": (1, 47.58, 52.69),
    "harry": (2, 0.0, 3.32), "every": (2, 3.32, 12.07), "sacrifice": (2, 12.07, 22.04), "winners": (2, 22.04, 36.37),
    "think": (2, 36.37, 38.62), "death": (2, 38.62, 51.80), "traitor": (2, 51.80, 65.98), "choose": (2, 65.98, 69.43),
    "price": (3, 0.0, 8.93),
}

# the words a picture hangs on: seconds in the recording they were spoken (read from the pauses and the recognised words)
MARKS_SRC = {
    "hello": {"far": (1, 6.28)},
    "some": {"gathered": (1, 9.76), "others": (1, 12.68), "not": (1, 14.34)},
    "matters": {"matters": (1, 17.58)},
    "felt": {"destroyed": (1, 21.22), "felt": (1, 23.38), "fragment": (1, 25.78), "torn": (1, 26.70)},
    "yet": {"endure": (1, 32.54), "last": (1, 34.94), "vessel": (1, 39.46)},
    "one": {"more": (1, 42.16), "never": (1, 45.48)},
    "walks": {"breathes": (1, 48.42), "walks": (1, 50.46)},
    "harry": {"harry": (2, 0.0), "potter": (2, 1.84)},
    "every": {"team": (2, 6.0), "become": (2, 10.14)},
    "sacrifice": {"sacrifice": (2, 13.0), "harrypotter": (2, 16.54), "complete": (2, 20.60)},
    "winners": {"know": (2, 23.02), "give": (2, 26.14), "winners": (2, 30.86), "even": (2, 32.54)},
    "think": {"think": (2, 37.0)},
    "death": {"serve": (2, 43.28), "whatif": (2, 45.66), "deatheater": (2, 50.24)},
    "traitor": {"traitor": (2, 52.46), "completed": (2, 55.60), "or": (2, 57.96), "friend": (2, 59.38), "remains": (2, 63.28)},
    "choose": {"choose": (2, 66.5), "wisely": (2, 67.2)},
    "price": {"price": (3, 2.68), "collect": (3, 6.90)},
}

# (scene, id, seconds of silence before the line)
LINES = [
    (1, "hello", 4.0), (1, "some", 1.2), (1, "matters", 1.2),
    (2, "felt", 3.0), (2, "yet", 1.4),
    (3, "one", 3.0), (3, "walks", 1.4), (3, "harry", 2.4),
    (4, "every", 3.5), (4, "sacrifice", 1.4), (4, "winners", 1.6),
    (5, "think", 3.5), (5, "death", 1.6), (5, "traitor", 1.6), (5, "choose", 1.6), (5, "price", 1.8),
]
SCENE_TAIL = {1: 4.0, 2: 4.0, 3: 3.5, 4: 4.5, 5: 12.0}  # silence after a scene's last line, before the next scene
TARGET_RMS = 0.075  # every line is brought to the same loudness


def load(n):
    wav = f"{OUT}/vold-{n}.wav"
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"{SRC}/{n}.mp3", "-ac", "1", "-ar", str(SR), wav], check=True)
    x, sr = sf.read(wav)
    assert sr == SR
    return x


SOURCES = {n: load(n) for n in (1, 2, 3)}


def clip(name):
    """the line's samples with leading/trailing silence trimmed, and where (in the recording) the trimmed clip begins"""
    n, a, b = CUTS[name]
    x = SOURCES[n][int(a * SR) : int(b * SR)].copy()
    f = int(SR * 0.02)
    x[:f] *= np.linspace(0, 1, f)
    x[-f:] *= np.linspace(1, 0, f)
    speech = x[np.abs(x) > 0.02]
    x *= TARGET_RMS / max(np.sqrt(np.mean(speech**2)), 1e-6)
    loud = np.where(np.abs(x) > 0.012)[0]
    i0 = max(loud[0] - int(SR * 0.12), 0)
    i1 = min(loud[-1] + int(SR * 0.25), len(x))
    return x[i0:i1], a + i0 / SR


cursor = 0.0
placed, scenes = [], {}
for k, (scene, name, gap) in enumerate(LINES):
    v, begins = clip(name)
    marks = {m: round(t - begins, 2) for m, (n, t) in MARKS_SRC.get(name, {}).items()}
    assert all(-0.5 <= t <= len(v) / SR for t in marks.values()), (name, marks, len(v) / SR)
    if scene not in scenes:
        scenes[scene] = {"start": cursor}
    cursor += gap
    placed.append((scene, name, cursor, v, marks))
    cursor += len(v) / SR
    scenes[scene]["end"] = cursor + SCENE_TAIL[scene]
    if k + 1 < len(LINES) and LINES[k + 1][0] != scene:
        cursor = scenes[scene]["end"]
total = scenes[max(scenes)]["end"]

cues = {
    "total": round(total, 2),
    "scenes": [{"n": n, "start": round(s["start"], 2), "seconds": round(s["end"] - s["start"], 2)} for n, s in sorted(scenes.items())],
    "lines": {name: {"scene": scene, "at": round(start - scenes[scene]["start"], 2), "dur": round(len(v) / SR, 2), "marks": marks} for scene, name, start, v, marks in placed},
}
os.makedirs("src/story4", exist_ok=True)
with open("src/story4/cues.json", "w") as f:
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
    print(f"{name:10s} scene {c['scene']}  at {c['at']:6.2f}  dur {c['dur']:5.2f}  {c['marks']}")
