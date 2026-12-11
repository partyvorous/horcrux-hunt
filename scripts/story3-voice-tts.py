#!/usr/bin/env python3
"""
Voice track and cue sheet for the third film, "The Last Contingency".

Snape's narration is a stand-in made with the Kokoro text-to-speech model (a deep British male voice), kept
completely dry: no pitch shifting and no reverb, so there is no echo. It lets us judge pacing and mood; the
final voice is meant to be recorded properly. Every line is placed
one after the other with a pause before it (the pauses are the drama), the scenes are laid out around the
lines, and the result is written to src/story3/cues.json so the pictures follow the voice.

  python3 -m venv /tmp/kvenv && /tmp/kvenv/bin/pip install kokoro-onnx soundfile numpy
  # model files: kokoro-v1.0.onnx and voices-v1.0.bin from github.com/thewh1teagle/kokoro-onnx (release model-files-v1.0) into /tmp/kokoro
  VOICE=bm_lewis /tmp/kvenv/bin/python scripts/story3-voice.py        # voices: bm_lewis (deepest), bm_george, bm_fable, bm_daniel
"""
import json
import os
import re
import subprocess
import wave

import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

SR = 44100
OUT = "/tmp/s3"
os.makedirs(OUT, exist_ok=True)

# (scene, id, seconds of silence before the line, say rate, text). `[[slnc ms]]` is a pause inside the line.
LINES = [
    (1, "so", 4.0, 78, "So. [[slnc 700]] It is over."),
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
SCENE_TAIL = {1: 4.0, 2: 4.5, 3: 4.0, 4: 4.0, 5: 9.0}  # silence after a scene's last line, before the next scene
VOICE = os.environ.get("VOICE", "bm_lewis")
TTS = Kokoro("/tmp/kokoro/kokoro-v1.0.onnx", "/tmp/kokoro/voices-v1.0.bin")


def trim(x, floor=0.01):
    loud = np.where(np.abs(x) > floor)[0]
    return x[loud[0] : loud[-1] + 1] if len(loud) else x


def render(name, rate, text):
    """one narrated line: each `[[slnc ms]]` becomes real silence, the rest is spoken slowly and dry"""
    speed = 0.30 + rate * 0.006  # the old `say` rates (66 to 84) become a slow, deliberate 0.70 to 0.80
    parts = re.split(r"\[\[slnc (\d+)\]\]", text)
    chunks = []
    for k, part in enumerate(parts):
        if k % 2 == 1:
            chunks.append(np.zeros(int(SR * int(part) / 1000)))
            continue
        if not part.strip():
            continue
        a, sr = TTS.create(part.strip(), voice=VOICE, speed=speed, lang="en-gb")
        a = trim(np.asarray(a, dtype=float))
        chunks.append(np.interp(np.linspace(0, len(a), int(len(a) * SR / sr), endpoint=False), np.arange(len(a)), a) if sr != SR else a)
    raw = f"{OUT}/{name}-raw.wav"
    wav_path = f"{OUT}/{name}.wav"
    sf.write(raw, np.concatenate(chunks), SR)
    # a little weight in the chest and clarity in the consonants, then even out the loudness. No reverb, no delay.
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-af",
         "highpass=f=70,equalizer=f=130:t=h:w=100:g=3,equalizer=f=3200:t=q:w=1.2:g=1.5,acompressor=threshold=-22dB:ratio=3:attack=8:release=120:makeup=4,lowpass=f=11000",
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
