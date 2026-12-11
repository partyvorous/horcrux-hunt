#!/usr/bin/env python3
"""
Sound for scene 3 of the second film: a guide voice (a stand-in for Snape's narration, made with the
macOS `say` voice and lowered in pitch, kept dry so there is no echo), a bell as each of the 49 lights
settles on its place, and a soft sweep as the map appears. The final
narration is meant to be recorded properly; this track only lets you judge pacing and mood.

  /tmp/pgv/bin/python scripts/story2-audio-scene3.py      # needs numpy, ffmpeg and macOS `say`
"""
import os
import subprocess
import wave

import numpy as np

SR = 44100
TOTAL = 31.0
N = int(SR * TOTAL)
L = np.zeros(N)
R = np.zeros(N)
rs = np.random.RandomState(9)
os.makedirs("/tmp/s2c", exist_ok=True)

# (file, start second, speaking rate, text); the start times match the cues in src/story2/Scene2.tsx
VOICE = [
    ("a", 0.5, 112, "Objects can be found. [[slnc 100]] Objects can be broken."),
    ("b", 4.2, 100, "So the echoes were never bound to objects."),
    ("c", 8.0, 90, "They were bound to places."),
    ("d", 11.2, 98, "Forty-nine of them, across one city."),
    ("e", 15.0, 106, "A street corner. [[slnc 150]] A garden gate. [[slnc 150]] A bench you have sat on a hundred times."),
    ("f", 21.0, 94, "The city you walk through every day."),
    ("g", 24.5, 88, "Sleeping. [[slnc 350]] Waiting for someone to look."),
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


# the room: a low drone that warms as the map appears
pad([55, 82.4, 110], 0, 31, 0.9, 4)
pad([98, 146.8, 196, 293.7], 4, 20, 0.5, 3)
pad([110, 164.8, 220], 21, 10, 0.45, 2)

# paper and ink: a soft sweep as the map is revealed
t = tt(5.0)
sweep = np.convolve(rs.randn(len(t)), np.ones(30) / 30, mode="same") * np.sin(np.pi * t / 5.0) ** 2
add(sweep * 0.25, 4.5, 0.0)

# a bell as each of the 49 lights settles on its place
pent = [440.0, 493.88, 587.33, 659.25, 783.99, 880.0, 987.77]
for n in range(49):
    pan = ((n * 37) % 100) / 50 - 1
    bell(pent[n % 7] * (1 if n % 3 else 0.5), 8.6 + ((n * 0.37) % 3.8), 0.05, 2.2, pan=pan * 0.8)

# the three named places
for k, f in enumerate((392.0, 523.25, 659.25)):
    bell(f, 15.2 + k * 1.4, 0.1, 3.0)
thump(8.6, 0.5)
bell(110.0, 24.6, 0.12, 6.0)
bell(164.81, 24.6, 0.1, 6.0)

# ---- the voice (dry: no echo, no reverb)
mix_v = np.zeros(N)
for name, start, rate, text in VOICE:
    subprocess.run(["say", "-v", "Daniel", "-r", str(rate), "-o", f"/tmp/s2c/{name}.aiff", text], check=True)
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", f"/tmp/s2c/{name}.aiff", "-af",
         "aresample=44100,asetrate=44100*0.90,aresample=44100,atempo=1.0/0.90,lowpass=f=5200,highpass=f=70",
         f"/tmp/s2c/{name}.wav"],
        check=True,
    )
    with wave.open(f"/tmp/s2c/{name}.wav") as w:
        v = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(float) / 32768
        if w.getnchannels() == 2:
            v = v[::2]
    i = int(start * SR)
    mix_v[i : i + len(v)] += v[: N - i]
mix_v /= max(np.max(np.abs(mix_v)), 1e-6)

music = np.stack([L, R], axis=1)
music /= max(np.max(np.abs(music)), 1e-6)
out = music * 0.5 + np.stack([mix_v, mix_v], axis=1) * 0.95
out *= np.minimum(np.arange(N) / (SR * 0.3), 1)[:, None] * np.minimum((N - np.arange(N)) / (SR * 1.4), 1)[:, None]
out /= max(np.max(np.abs(out)), 1e-6) / 0.9
pcm = (out * 32767).astype(np.int16)
with wave.open("/tmp/s2c/scene3.wav", "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/s2c/scene3.wav", "-codec:a", "libmp3lame", "-b:a", "192k", "exports/story2/scene-03-audio.mp3"], check=True)
print("wrote exports/story2/scene-03-audio.mp3")
