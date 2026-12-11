#!/usr/bin/env python3
"""
Sound for scene 2 of the second film: a guide voice (a stand-in for Snape's narration, made with the
macOS `say` voice and lowered in pitch, kept dry so there is no echo), a bell as each vessel is drawn,
a crack as it breaks, a soft chime for each of the 49 lights, and a low swell for "forty-nine". The final
narration is meant to be recorded properly; this track only lets you judge pacing and mood.

  /tmp/pgv/bin/python scripts/story2-audio-scene2.py      # needs numpy, ffmpeg and macOS `say`
"""
import os
import subprocess
import wave

import numpy as np

SR = 44100
TOTAL = 39.0
N = int(SR * TOTAL)
L = np.zeros(N)
R = np.zeros(N)
rs = np.random.RandomState(9)
os.makedirs("/tmp/s2b", exist_ok=True)

# (file, start second, speaking rate, text); the start times match the cues in src/story2/Scene2.tsx
VOICE = [
    ("a", 0.8, 100, "You were told it ended seven times."),
    ("v1", 4.2, 90, "A diary."),
    ("v2", 5.2, 90, "A ring."),
    ("v3", 6.2, 90, "A locket."),
    ("v4", 7.2, 90, "A cup."),
    ("v5", 8.2, 90, "A diadem."),
    ("v6", 9.2, 90, "A serpent."),
    ("v7", 10.2, 90, "Harry Potter."),
    ("b", 12.3, 100, "Each time one fell, [[slnc 150]] you saw something break."),
    ("c", 16.2, 96, "I saw what escaped."),
    ("d", 18.2, 100, "Seven lights from each. [[slnc 300]] Not pieces of a soul. [[slnc 300]] Echoes."),
    ("e", 24.2, 100, "Seven vessels. [[slnc 200]] Seven echoes each."),
    ("f", 27.4, 75, "Forty-nine."),
    ("g", 30.3, 98, "They did not vanish. [[slnc 300]] They went somewhere."),
    ("h", 34.6, 92, "And no one watched where."),
]


def add(sig, start, pan=0.0, gain=1.0):
    i = int(start * SR)
    if i >= N or i < 0:
        return
    sig = sig[: N - i]
    L[i : i + len(sig)] += sig * gain * (1 - max(pan, 0))
    R[i : i + len(sig)] += sig * gain * (1 + min(pan, 0))


def tt(d):
    return np.arange(int(d * SR)) / SR


def bell(f, start, gain=0.14, decay=3.0, pan=0.0):
    t = tt(decay * 1.6)
    sig = np.zeros_like(t)
    for ratio, amp, dec in ((1, 1.0, 1.0), (2.76, 0.5, 0.7), (5.4, 0.25, 0.45), (8.93, 0.12, 0.3)):
        sig += amp * np.sin(2 * np.pi * f * ratio * t) * np.exp(-t / (decay * dec * 0.45))
    add(sig * np.minimum(t / 0.004, 1) * gain, start, pan)


def crack(start, gain=0.5):
    t = tt(0.35)
    sig = rs.randn(len(t)) * np.exp(-t * 22) + 0.5 * np.sin(2 * np.pi * 2300 * t) * np.exp(-t * 40)
    add(sig * gain, start, 0.0)


def thump(start, gain=0.6, f=52.0, dur=1.2):
    t = tt(dur)
    add(np.sin(2 * np.pi * (f + 40 * np.exp(-t * 18)) * t) * np.exp(-t * 4.2) * gain, start, 0.0)


def pad(freqs, start, dur, gain=0.05, fade=3.0):
    t = tt(dur)
    sig = np.zeros_like(t)
    for f in freqs:
        for det in (-0.35, 0.0, 0.4):
            for h, w in ((1, 1.0), (2, 0.3), (3, 0.12)):
                sig += w * np.sin(2 * np.pi * (f + det) * h * t + rs.rand() * 6.28)
    e = np.clip(np.minimum(t / fade, 1) * np.minimum((dur - t) / fade, 1), 0, 1) ** 1.5
    add(sig * e * gain / (len(freqs) * 3), start, 0.0)


# the room: a low drone that opens up as the lights are released, then thins out
pad([55, 82.4, 110], 0, 39, 0.9, 5)
pad([110, 164.8, 220], 18, 11, 0.5, 2)
pad([98, 146.8, 196, 293.7], 27, 11, 0.5, 2)

# a bell as each vessel is drawn, rising; a crack and a low thump as each breaks
notes = [220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25]
for i, f in enumerate(notes):
    bell(f, 4.2 + i * 1.0, 0.13, 3.0, pan=(i - 3) / 4)
    crack(12.6 + i * 0.3, 0.35)
    thump(12.6 + i * 0.3, 0.4, 60 - i * 3, 0.9)

# a soft chime for each of the 49 lights, in the pentatonic
pent = [440.0, 493.88, 587.33, 659.25, 783.99, 880.0, 987.77]
for i in range(7):
    for k in range(7):
        bell(pent[(i + k * 2) % 7], 18.4 + i * 0.3 + k * 0.12 + 0.2, 0.04, 1.6, pan=(i - 3) / 4)

# "seven by seven": a ripple of bells across the columns
for i in range(7):
    bell(pent[i] / 2, 24.7 + i * 0.2, 0.07, 2.2, pan=(i - 3) / 4)

# forty-nine, and the scattering
for f in (110.0, 164.81, 220.0, 329.63):
    bell(f, 27.5, 0.14, 7.0)
thump(27.5, 0.8)
for k in range(10):
    bell(pent[k % 7] * 2, 28.3 + k * 0.35, 0.025, 2.0, pan=rs.uniform(-0.9, 0.9))

# ---- the voice (dry: no echo, no reverb)
mix_v = np.zeros(N)
for name, start, rate, text in VOICE:
    subprocess.run(["say", "-v", "Daniel", "-r", str(rate), "-o", f"/tmp/s2b/{name}.aiff", text], check=True)
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", f"/tmp/s2b/{name}.aiff", "-af",
         "aresample=44100,asetrate=44100*0.90,aresample=44100,atempo=1.0/0.90,lowpass=f=5200,highpass=f=70",
         f"/tmp/s2b/{name}.wav"],
        check=True,
    )
    with wave.open(f"/tmp/s2b/{name}.wav") as w:
        v = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(float) / 32768
        if w.getnchannels() == 2:
            v = v[::2]
    i = int(start * SR)
    mix_v[i : i + len(v)] += v[: N - i]
mix_v /= max(np.max(np.abs(mix_v)), 1e-6)

music = np.stack([L, R], axis=1)
music /= max(np.max(np.abs(music)), 1e-6)
out = music * 0.5 + np.stack([mix_v, mix_v], axis=1) * 0.95
out *= np.minimum(np.arange(N) / (SR * 0.3), 1)[:, None] * np.minimum((N - np.arange(N)) / (SR * 1.2), 1)[:, None]
out /= max(np.max(np.abs(out)), 1e-6) / 0.9
pcm = (out * 32767).astype(np.int16)
with wave.open("/tmp/s2b/scene2.wav", "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/s2b/scene2.wav", "-codec:a", "libmp3lame", "-b:a", "192k", "exports/story2/scene-02-audio.mp3"], check=True)
print("wrote exports/story2/scene-02-audio.mp3")
