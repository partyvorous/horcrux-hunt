#!/usr/bin/env python3
"""
Sound for scene 4 of the second film: a guide voice (a stand-in for Snape's narration, made with the
macOS `say` voice and lowered in pitch, kept dry so there is no echo), a bell as each of the seven figures
appears, rushes of air as they cross, and a heartbeat under "what it cost". The final
narration is meant to be recorded properly; this track only lets you judge pacing and mood.

  /tmp/pgv/bin/python scripts/story2-audio-scene4.py      # needs numpy, ffmpeg and macOS `say`
"""
import os
import subprocess
import wave

import numpy as np

SR = 44100
TOTAL = 36.0
N = int(SR * TOTAL)
L = np.zeros(N)
R = np.zeros(N)
rs = np.random.RandomState(9)
os.makedirs("/tmp/s2d", exist_ok=True)

# (file, start second, speaking rate, text); the start times match the cues in src/story2/Scene2.tsx
VOICE = [
    ("a", 0.5, 96, "Do you remember the night they moved the boy?"),
    ("b", 4.3, 96, "Seven of them in the sky. [[slnc 200]] Seven faces. [[slnc 200]] One face, borrowed."),
    ("c", 10.5, 96, "Six were friends. [[slnc 200]] One was the boy."),
    ("d", 14.5, 94, "No one could tell which. [[slnc 200]] That was the point."),
    ("e", 18.8, 90, "I know that night better than most. [[slnc 300]] I know what it cost."),
    ("f", 24.6, 90, "Seven stood, so that one could live."),
    ("g", 28.3, 96, "Now there are forty-nine lights, and one city."),
    ("h", 32.3, 84, "And seven of you."),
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


# the room: a low, sorrowful drone that opens up when the seven become a ring
pad([55, 82.4, 110], 0, 36, 0.9, 4)
pad([98, 146.8, 196, 233.1], 4, 20, 0.5, 3)
pad([110, 164.8, 220, 261.6], 24, 12, 0.55, 2)

# a bell as each of the seven figures appears
for i, f in enumerate((220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25)):
    bell(f, 4.8 + i * 0.5, 0.09, 2.6, pan=(i - 3) / 4)

# the boy is shown: one bright, dry note; then the figures cross, with soft rushes of air
bell(880.0, 10.9, 0.1, 3.0)
for k0, k1 in ((14.6, 16.4), (16.4, 18.0)):
    d = k1 - k0
    t = tt(d)
    rush = np.convolve(rs.randn(len(t)), np.ones(40) / 40, mode="same") * np.sin(np.pi * t / d) ** 2
    add(rush * 0.35, k0, 0.0)

# "what it cost": a slow heartbeat under the memory
for k in range(5):
    thump(19.6 + k * 1.1, 0.35, 50)

# the ring closes around the flame
for f in (110.0, 164.81, 220.0, 329.63):
    bell(f, 25.0, 0.12, 6.0)
thump(24.8, 0.5)

# the forty-nine, sparse and far
pent = [440.0, 493.88, 587.33, 659.25, 783.99, 880.0, 987.77]
rr = np.random.RandomState(4)
for n in range(24):
    bell(pent[n % 7] * 2, 28.4 + n * 0.12, 0.025, 1.8, pan=rr.uniform(-0.9, 0.9))

# "seven of you": the colours come on, one chord
for k, f in enumerate((220.0, 277.18, 329.63, 440.0, 554.37, 659.25)):
    bell(f, 32.4 + k * 0.12, 0.1, 5.0, pan=(k - 2.5) / 3)

# ---- the voice (dry: no echo, no reverb)
mix_v = np.zeros(N)
for name, start, rate, text in VOICE:
    subprocess.run(["say", "-v", "Daniel", "-r", str(rate), "-o", f"/tmp/s2d/{name}.aiff", text], check=True)
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", f"/tmp/s2d/{name}.aiff", "-af",
         "aresample=44100,asetrate=44100*0.90,aresample=44100,atempo=1.0/0.90,lowpass=f=5200,highpass=f=70",
         f"/tmp/s2d/{name}.wav"],
        check=True,
    )
    with wave.open(f"/tmp/s2d/{name}.wav") as w:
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
with wave.open("/tmp/s2d/scene4.wav", "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/s2d/scene4.wav", "-codec:a", "libmp3lame", "-b:a", "192k", "exports/story2/scene-04-audio.mp3"], check=True)
print("wrote exports/story2/scene-04-audio.mp3")
