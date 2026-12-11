#!/usr/bin/env python3
"""
Voice track and cue sheet for the third film, "The Last Contingency".

Snape's narration is a stand-in made with the macOS `say` voice, slowed and lowered in pitch, kept dry. It
only lets us judge pacing and mood; the final voice is meant to be recorded properly. Every line is placed
one after the other with a pause before it (the pauses are the drama), the scenes are laid out around the
lines, and the result is written to src/story3/cues.json so the pictures follow the voice.

  /tmp/pgv/bin/python scripts/story3-voice.py        # needs numpy, ffmpeg and macOS `say`
"""
import json
import os
import subprocess
import wave

import numpy as np

SR = 44100
OUT = "/tmp/s3"
os.makedirs(OUT, exist_ok=True)

# (scene, id, seconds of silence before the line, say rate, text). `[[slnc ms]]` is a pause inside the line.
LINES = [
    (1, "so", 3.0, 78, "So. [[slnc 700]] It is over."),
    (1, "dead", 1.4, 84, "The Dark Lord is dead. [[slnc 500]] His Horcruxes... [[slnc 300]] destroyed."),
    (1, "sleeps", 1.2, 84, "The Wizarding World sleeps soundly tonight."),
    (1, "touching", 1.6, 70, "How very... [[slnc 600]] touching."),
    (2, "foolish", 3.0, 80, "Lord Voldemort was cruel. [[slnc 400]] Arrogant. [[slnc 500]] But never... [[slnc 500]] foolish."),
    (2, "prepared", 1.6, 84, "He knew that one day, someone might destroy his Horcruxes. [[slnc 700]] So he prepared."),
    (2, "split", 1.8, 84, "Each Anchor Horcrux was split into seven Fragments. [[slnc 400]] Each sealed behind its own dark protection."),
    (2, "fortynine", 1.6, 80, "Seven Anchors. [[slnc 400]] Seven Fragments each. [[slnc 700]] Forty-nine pieces of his soul... [[slnc 600]] waiting."),
    (3, "ministry", 3.0, 84, "The Ministry cannot break this alone. [[slnc 500]] So seven teams have been chosen."),
    (3, "same", 1.6, 84, "Each team hunts the same seven Anchor Horcruxes. [[slnc 500]] But every Anchor hides a Fragment meant only for you."),
    (3, "once", 1.6, 84, "A protection answers to one team... [[slnc 400]] and only once. [[slnc 500]] No one can do your work for you."),
    (4, "tell", 3.5, 80, "But there is something I must tell you."),
    (4, "loyalty", 2.0, 76, "The Dark Lord's loyalty... [[slnc 500]] did not die with him."),
    (4, "everyteam", 2.0, 78, "In every team... [[slnc 600]] there is one who serves him still. [[slnc 700]] A Death Eater. [[slnc 600]] Hiding among you. [[slnc 500]] Smiling. [[slnc 400]] Helping. [[slnc 500]] Waiting."),
    (4, "notknow", 2.0, 78, "You will not know who. [[slnc 600]] Not until it is far too late."),
    (4, "hosts", 1.8, 84, "Your hosts will give you the rules. [[slnc 600]] Who to trust... [[slnc 500]] you must discover yourselves."),
    (5, "trust", 3.0, 74, "Trust... [[slnc 500]] carefully. [[slnc 700]] Choose... [[slnc 500]] wisely."),
    (5, "fail", 1.8, 80, "And if you fail... [[slnc 600]] do not expect me to save you."),
    (5, "begin", 2.2, 66, "Begin."),
]
SCENE_TAIL = {1: 3.0, 2: 4.0, 3: 3.0, 4: 3.5, 5: 6.0}  # silence after a scene's last line, before the next scene
PITCH = 0.88  # below 1 lowers the voice


def render(name, rate, text):
    aiff = f"{OUT}/{name}.aiff"
    wav_path = f"{OUT}/{name}.wav"
    subprocess.run(["say", "-v", "Daniel", "-r", str(rate), "-o", aiff, text], check=True)
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", aiff, "-af",
         f"aresample=44100,asetrate=44100*{PITCH},aresample=44100,atempo=1.0/{PITCH},lowpass=f=5200,highpass=f=70",
         "-ac", "1", wav_path],
        check=True,
    )
    with wave.open(wav_path) as w:
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(float) / 32768


# place the lines on one global clock
cursor = 0.0
placed = []  # (scene, id, global start, samples)
scenes = {}
for k, (scene, name, gap, rate, text) in enumerate(LINES):
    v = render(name, rate, text)
    if scene not in scenes:
        scenes[scene] = {"start": cursor}
    cursor += gap
    placed.append((scene, name, cursor, v))
    cursor += len(v) / SR
    scenes[scene]["end"] = cursor + SCENE_TAIL[scene]
    # the next scene starts when this one ends
    if k + 1 < len(LINES) and LINES[k + 1][0] != scene:
        cursor = scenes[scene]["end"]
total = scenes[5]["end"]

cues = {
    "total": round(total, 2),
    "scenes": [{"n": n, "start": round(s["start"], 2), "seconds": round(s["end"] - s["start"], 2)} for n, s in sorted(scenes.items())],
    "lines": {name: {"scene": scene, "at": round(start - scenes[scene]["start"], 2), "dur": round(len(v) / SR, 2)} for scene, name, start, v in placed},
}
os.makedirs("src/story3", exist_ok=True)
with open("src/story3/cues.json", "w") as f:
    json.dump(cues, f, indent=2)

N = int((total + 1) * SR)
track = np.zeros(N)
for _, _, start, v in placed:
    i = int(start * SR)
    track[i : i + len(v)] += v
track /= max(np.max(np.abs(track)), 1e-6)
np.save(f"{OUT}/voice.npy", track)
with wave.open(f"{OUT}/voice.wav", "wb") as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((track * 0.95 * 32767).astype(np.int16).tobytes())
print(json.dumps(cues, indent=1))
