#!/usr/bin/env python3
"""
Sound for scene 1 of the second film: a guide voice (a stand-in for Snape's narration, made with the
macOS `say` voice and lowered in pitch), a clock that ticks until the count reaches seven, bells for
each star, a low drone and a heartbeat. The final narration is meant to be recorded properly; this
track only lets you judge pacing and mood.

  /path/to/python3 scripts/story2-audio.py      # needs numpy, ffmpeg and macOS `say`
"""
import subprocess
import wave

import numpy as np

SR = 44100
TOTAL = 56.0
N = int(SR * TOTAL)
L = np.zeros(N)
R = np.zeros(N)
rs = np.random.RandomState(5)

# (file, start second, speaking rate, text)
VOICE = [
    ("a", 2.8, 92, "Sit down. [[slnc 500]] Be quiet."),
    ("b", 7.0, 92, "Count with me."),
    ("n1", 10.0, 80, "One."),
    ("n2", 11.8, 80, "Two."),
    ("n3", 13.6, 80, "Three."),
    ("n4", 15.4, 80, "Four."),
    ("n5", 17.2, 80, "Five."),
    ("n6", 19.0, 80, "Six."),
    ("n7", 20.9, 70, "Seven."),
    ("c", 24.5, 96, "Seven. The most powerfully magical number. [[slnc 350]] Or so a fat old Potions master once told a boy who asked too many questions."),
    ("d", 36.0, 96, "The whole wizarding world learned to count that way. [[slnc 300]] Seven fragments. [[slnc 250]] Seven vessels. [[slnc 250]] Seven victories."),
    ("e", 46.8, 88, "Then they stopped counting."),
    ("f", 50.5, 80, "That. [[slnc 600]] Was the mistake."),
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


def tick(start, gain=0.35, f=1900):
    t = tt(0.09)
    sig = (np.sin(2 * np.pi * f * t) + 0.6 * rs.randn(len(t))) * np.exp(-t * 70)
    add(sig * gain, start, 0.15 if int(start * 2) % 2 else -0.15)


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


# the clock: a tick every second until the count ends at "Seven"
k = 0.5
while k < 21.4:
    tick(k)
    k += 1.0

# the room: a barely audible drone, swelling a little when the stars finish, then under the explanation
pad([55, 82.4, 110], 0, 56, 0.9, 6)
pad([110, 164.8, 220], 21.0, 20, 0.55, 3)
pad([98, 146.8, 196], 36.0, 14, 0.5, 3)

# a bell for each star, rising through A minor
for t0, f in zip([10.0, 11.8, 13.6, 15.4, 17.2, 19.0, 20.9], [220.0, 261.63, 293.66, 329.63, 392.0, 440.0, 523.25]):
    bell(f, t0, 0.15, 3.2, pan=(t0 - 15) / 12)
for f in (110.0, 164.81, 220.0, 329.63):
    bell(f, 20.95, 0.14, 7.0)  # "seven": the whole chord at once

# the word cues, softly
for t0, f in ((40.4, 220.0), (42.1, 246.94), (43.8, 261.63)):
    bell(f, t0, 0.09, 2.5)
# the stars go out, last first
for i in range(7):
    bell(440.0 * 2 ** (-i / 12.0), 46.8 + (6 - i) * 0.28, 0.05, 1.2)

# the heartbeat at "the mistake"
thump(53.35, 0.9)
thump(53.7, 0.55, 46)

# ---- the voice
mix_v = np.zeros(N)
for name, start, rate, text in VOICE:
    subprocess.run(["say", "-v", "Daniel", "-r", str(rate), "-o", f"/tmp/s2/{name}.aiff", text], check=True)
    subprocess.run(
        ["ffmpeg", "-y", "-loglevel", "error", "-i", f"/tmp/s2/{name}.aiff", "-af",
         "aresample=44100,asetrate=44100*0.90,aresample=44100,atempo=1.0/0.90,lowpass=f=5200,highpass=f=70",
         f"/tmp/s2/{name}.wav"],
        check=True,
    )
    with wave.open(f"/tmp/s2/{name}.wav") as w:
        v = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(float) / 32768
        if w.getnchannels() == 2:
            v = v[::2]
    i = int(start * SR)
    mix_v[i : i + len(v)] += v[: N - i]
mix_v /= max(np.max(np.abs(mix_v)), 1e-6)

music = np.stack([L, R], axis=1)
music /= max(np.max(np.abs(music)), 1e-6)
out = music * 0.55 + np.stack([mix_v, mix_v], axis=1) * 0.95
out *= np.minimum(np.arange(N) / (SR * 0.3), 1)[:, None] * np.minimum((N - np.arange(N)) / (SR * 0.5), 1)[:, None]
out /= max(np.max(np.abs(out)), 1e-6) / 0.9
pcm = (out * 32767).astype(np.int16)
with wave.open("/tmp/s2/scene1.wav", "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/s2/scene1.wav", "-codec:a", "libmp3lame", "-b:a", "192k", "exports/story2/scene-01-audio.mp3"], check=True)
print("wrote exports/story2/scene-01-audio.mp3")
