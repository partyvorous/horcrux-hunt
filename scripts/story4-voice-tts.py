#!/usr/bin/env python3
"""
Voice track and cue sheet for the fourth film, "The Final Horcrux", narrated by Voldemort.

Until the real recordings exist, the narration is a stand-in made with the Kokoro text-to-speech model: dry (no
pitch shifting, no reverb), slow and low. Every line is a list of spoken segments; each segment can carry a mark
name, and the cue sheet records when each mark is spoken so the pictures hang on the words.

  /tmp/kvenv/bin/python scripts/story4-voice.py      # needs numpy, soundfile, kokoro-onnx and ffmpeg
Writes src/story4/cues.json and /tmp/s4/voice.npy (read by story4-audio.py).

When Voldemort's own recordings arrive, replace `render_line` with cuts from them (see story3-voice.py) and keep the
marks: the scenes only ever ask for `mk('line', 'mark')`.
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
OUT = "/tmp/s4"
os.makedirs(OUT, exist_ok=True)
VOICE = os.environ.get("VOICE", "bm_lewis")
SPEED = 0.74
TTS = Kokoro("/tmp/kokoro/kokoro-v1.0.onnx", "/tmp/kokoro/voices-v1.0.bin")

# (scene, id, seconds of silence before the line, [(text, pause after in ms, mark)])
LINES = [
    (1, "hello", 4.0, [("Well...", 700, None), ("well.", 800, None), ("You have come so far.", 0, "far")]),
    (1, "some", 1.4, [("Some of you have gathered the Horcruxes.", 700, "gathered"), ("Others...", 600, "others"), ("have not.", 0, "not")]),
    (1, "matters", 1.4, [("It no longer matters.", 0, "matters")]),
    (2, "felt", 3.0, [("Every Horcrux you destroyed...", 600, "destroyed"), ("I felt.", 700, "felt"), ("Every Fragment...", 600, "fragment"), ("torn from my soul.", 0, "torn")]),
    (2, "yet", 1.6, [("And yet...", 700, None), ("I endure.", 800, "endure"), ("For the last piece of me...", 600, "last"), ("was never hidden in a vessel.", 0, "vessel")]),
    (3, "one", 3.0, [("There is one more.", 800, "more"), ("A Horcrux...", 500, None), ("I never meant to make.", 0, "never")]),
    (3, "walks", 1.6, [("It breathes.", 800, "breathes"), ("It walks among you.", 0, "walks")]),
    (3, "harry", 2.4, [("Harry...", 1300, "harry"), ("Potter.", 0, "potter")]),
    (4, "every", 3.5, [("From every team...", 700, "team"), ("one of you will become him.", 0, "become")]),
    (4, "sacrifice", 1.6, [("Sacrifice one of your own...", 700, "sacrifice"), ("as Harry Potter...", 700, "harrypotter"), ("and your hunt is complete.", 0, "complete")]),
    (4, "winners", 1.8, [("But know this.", 600, "know"), ("The one you give to me...", 500, "give"), ("will never stand among the winners.", 700, "winners"), ("Even if your team does.", 0, "even")]),
    (5, "think", 3.5, [("Think carefully.", 0, "think")]),
    (5, "death", 1.8, [("Among every team, there are those who serve me.", 700, "serve"), ("What if...", 600, "whatif"), ("the one you give me...", 500, None), ("is a Death Eater?", 0, "deatheater")]),
    (5, "traitor", 1.8, [("A traitor gone.", 500, "traitor"), ("A hunt completed.", 700, "completed"), ("Or...", 600, "or"), ("a friend lost.", 600, "friend"), ("And the traitor...", 500, None), ("remains.", 0, "remains")]),
    (5, "choose", 1.8, [("Choose...", 700, "choose"), ("wisely.", 0, "wisely")]),
    (5, "price", 1.8, [("Every sacrifice...", 400, None), ("has its price.", 800, "price"), ("And I...", 500, None), ("always collect.", 0, "collect")]),
]
SCENE_TAIL = {1: 4.0, 2: 4.0, 3: 3.5, 4: 4.5, 5: 12.0}  # silence after a scene's last line, before the next scene
TARGET_RMS = 0.085


def trim(x, floor=0.012):
    loud = np.where(np.abs(x) > floor)[0]
    return x[loud[0] : loud[-1] + 1] if len(loud) else x


def render_line(name, segments):
    """speak each segment, join them with real silence; return the samples and each mark's time in the line"""
    chunks, marks, t = [], {}, 0.0
    for text, pause_ms, mark in segments:
        a, sr = TTS.create(text, voice=VOICE, speed=SPEED, lang="en-gb")
        a = trim(np.asarray(a, dtype=float))
        if sr != SR:
            a = np.interp(np.linspace(0, len(a), int(len(a) * SR / sr), endpoint=False), np.arange(len(a)), a)
        if mark:
            marks[mark] = round(t, 2)
        chunks.append(a)
        t += len(a) / SR
        gap = np.zeros(int(SR * pause_ms / 1000))
        chunks.append(gap)
        t += pause_ms / 1000
    x = np.concatenate(chunks)
    raw, wav_path = f"{OUT}/{name}-raw.wav", f"{OUT}/{name}.wav"
    sf.write(raw, x, SR)
    # weight in the chest, clarity in the consonants, then even out the loudness. No reverb, no delay.
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-af",
         "highpass=f=70,equalizer=f=120:t=h:w=100:g=3,equalizer=f=3600:t=q:w=1.2:g=2,acompressor=threshold=-22dB:ratio=3:attack=8:release=120:makeup=4,lowpass=f=11000",
         "-ac", "1", wav_path],
        check=True,
    )
    y, _ = sf.read(wav_path)
    speech = y[np.abs(y) > 0.02]
    y = y * TARGET_RMS / max(np.sqrt(np.mean(speech**2)), 1e-6)
    return trim(y), marks


cursor = 0.0
placed, scenes = [], {}
for k, (scene, name, gap, segments) in enumerate(LINES):
    v, marks = render_line(name, segments)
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
