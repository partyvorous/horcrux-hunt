#!/usr/bin/env python3
"""
Synthesises the soundtrack for the opening story (public/story/music.mp3). No samples, no downloads:
pads, bells, heartbeats and risers are generated here and timed to the scenes in
src/story/Cinematic.tsx. Needs numpy and ffmpeg.

  pip install numpy
  python3 scripts/make-story-music.py
"""
import subprocess
import wave

import numpy as np

SR = 44100
TOTAL = 182.0
N = int(SR * TOTAL)
rs = np.random.RandomState(7)
L = np.zeros(N)
R = np.zeros(N)


def add(sig, start, pan=0.0, gain=1.0):
    """mix a mono signal in at `start` seconds, panned -1 (left) .. 1 (right)"""
    i = int(start * SR)
    if i >= N:
        return
    sig = sig[: N - i]
    L[i : i + len(sig)] += sig * gain * (1 - max(pan, 0))
    R[i : i + len(sig)] += sig * gain * (1 + min(pan, 0))


def tt(d):
    return np.arange(int(d * SR)) / SR


def env(d, a, r):
    t = tt(d)
    e = np.minimum(t / max(a, 1e-3), 1) * np.minimum((d - t) / max(r, 1e-3), 1)
    return np.clip(e, 0, 1) ** 1.5


def pad(freqs, start, dur, gain=0.05, fade=3.0, bright=1.0):
    """a slow, warm chord: a few detuned partials per note with a gentle shimmer"""
    t = tt(dur)
    sig = np.zeros_like(t)
    for f in freqs:
        for det, amp in ((-0.35, 1.0), (0.0, 1.0), (0.4, 0.8)):
            for h, w in ((1, 1.0), (2, 0.35 * bright), (3, 0.16 * bright), (4, 0.06 * bright)):
                sig += amp * w * np.sin(2 * np.pi * (f + det) * h * t + rs.rand() * 6.28)
    sig *= 1 + 0.12 * np.sin(2 * np.pi * 0.17 * t + rs.rand() * 6.28)
    add(sig * env(dur, fade, fade) * gain / (len(freqs) * 2), start, 0.0)
    # a wider copy, slightly late, for width
    add(np.roll(sig, int(0.013 * SR)) * env(dur, fade, fade) * gain / (len(freqs) * 3), start, 0.6)


def bell(f, start, gain=0.12, decay=3.0, pan=0.0):
    t = tt(decay * 1.6)
    sig = np.zeros_like(t)
    for ratio, amp, dec in ((1, 1.0, 1.0), (2.76, 0.5, 0.7), (5.4, 0.25, 0.45), (8.93, 0.12, 0.3)):
        sig += amp * np.sin(2 * np.pi * f * ratio * t) * np.exp(-t / (decay * dec * 0.45))
    sig *= np.minimum(t / 0.004, 1)
    add(sig * gain, start, pan)


def thump(start, gain=0.5, f=52.0, dur=1.2):
    t = tt(dur)
    sig = np.sin(2 * np.pi * (f + 40 * np.exp(-t * 18)) * t) * np.exp(-t * 4.2)
    add(sig * gain, start, 0.0)


def boom(start, gain=0.7):
    t = tt(4.0)
    sig = np.sin(2 * np.pi * (34 + 60 * np.exp(-t * 6)) * t) * np.exp(-t * 1.1)
    noise = np.convolve(rs.randn(len(t)), np.ones(40) / 40, mode="same") * np.exp(-t * 3)
    add((sig + 0.5 * noise) * gain, start, 0.0)


def riser(start, dur, gain=0.12, lo=180, hi=2400):
    t = tt(dur)
    f = lo * (hi / lo) ** (t / dur)
    sig = np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.5 * np.sin(2 * np.pi * np.cumsum(f * 1.5) / SR)
    noise = np.convolve(rs.randn(len(t)), np.ones(8) / 8, mode="same")
    amp = (t / dur) ** 2.2
    add((0.6 * sig + 0.5 * noise) * amp * gain, start, 0.0)


def heartbeat(start, end, bpm=58, gain=0.35):
    t = start
    while t < end:
        thump(t, gain)
        thump(t + 0.32, gain * 0.7, f=46)
        t += 60.0 / bpm


N_ = {"C2": 65.41, "D2": 73.42, "E2": 82.41, "F2": 87.31, "G2": 98.0, "A2": 110.0, "Bb2": 116.54, "B2": 123.47,
      "C3": 130.81, "D3": 146.83, "E3": 164.81, "F3": 174.61, "G3": 196.0, "Gs3": 207.65, "A3": 220.0, "Bb3": 233.08,
      "B3": 246.94, "C4": 261.63, "Cs4": 277.18, "D4": 293.66, "E4": 329.63, "F4": 349.23, "G4": 392.0, "A4": 440.0,
      "B4": 493.88, "C5": 523.25, "D5": 587.33, "E5": 659.25, "G5": 783.99, "A5": 880.0, "C6": 1046.5, "E6": 1318.5}
n = lambda *names: [N_[x] for x in names]  # noqa: E731

# ---- the chords: the score follows the story ------------------------------------------------
pad(n("A2", "E3", "A3", "C4"), 0.0, 42, 0.07, 4)                       # night, after the war
pad(n("F2", "C3", "F3", "A3"), 38, 15, 0.07, 3)                        # he believed in numbers
pad(n("D2", "A2", "D3", "F3"), 50, 13, 0.07, 3)
pad(n("A2", "E3", "A3", "C4"), 61, 9.5, 0.09, 1.5, 1.4)                # the Mirror Rite
pad(n("E2", "B2", "E3", "Gs3"), 69.5, 8, 0.09, 1.5, 1.4)
pad(n("D2", "A2", "D3", "F3", "A3"), 76, 17, 0.07, 3, 0.8)             # the map
pad(n("Bb2", "F3", "Bb3", "D4"), 91, 16, 0.07, 3, 0.8)
pad(n("C3", "G3", "C4", "E4"), 105, 15, 0.08, 3, 1.2)                  # the Seven Wardens
pad(n("G2", "D3", "G3", "B3"), 118, 15, 0.08, 3, 1.2)
pad(n("A2", "Bb2", "E3", "A3"), 131, 20, 0.07, 3, 0.7)                # a Death Eater among you
pad(n("D2", "A2", "D3", "F3"), 150, 12, 0.08, 2, 0.9)
pad(n("A2", "E3", "A3", "C4"), 160, 9, 0.09, 2, 1.1)                  # the first echo
pad(n("A2", "E3", "A3", "Cs4", "E4"), 167.5, 15, 0.11, 1.0, 1.6)

# ---- title and the seven vessels --------------------------------------------------------------
for k, f in enumerate(n("A3", "E4", "A4", "C5")):
    bell(f, 3.5 + k * 0.35, 0.10, 3.5, pan=(k - 1.5) * 0.3)
for i, f in enumerate(n("E4", "A4", "C5", "D5", "E5", "G5", "A5")):      # each vessel appears
    bell(f, 16 + i * 1.7, 0.09, 3.0, pan=(i - 3) * 0.25)
for i in range(7):                                                      # and is destroyed
    t0 = 27.5 + i * 0.95
    thump(t0 + 0.5, 0.45)
    bell(N_["A2"] * 2 ** (i / 12), t0 + 0.55, 0.13, 2.0)
for k in range(5):
    bell(N_["A3"], 34 + k * 0.001, 0.0)
bell(N_["E3"], 34.5, 0.12, 5.0)

# ---- numbers, and the Mirror Rite -------------------------------------------------------------
heartbeat(41, 62, 54, 0.30)
bell(N_["F3"], 41.2, 0.12, 4.5)
riser(54, 8, 0.16)
boom(62.0, 0.75)
for i in range(7):
    for j in range(7):
        t0 = 62.4 + j * 0.45 + i * 0.07
        f = n("A4", "B4", "C5", "E5", "G5", "A5", "C6")[(i + j) % 7]
        bell(f, t0, 0.045, 1.6, pan=(i - 3) * 0.28)
bell(N_["A3"], 70.5, 0.14, 5)
bell(N_["E4"], 71.0, 0.12, 5)

# ---- the places -------------------------------------------------------------------------------
pent = n("D4", "F4", "G4", "A4", "C5", "D5", "F4")
rs2 = np.random.RandomState(3)
for k in range(49):
    land = 86.5 + ((k * 0.29) % 14)
    bell(pent[k % 7] * (2 if k % 3 == 0 else 1), land, 0.05, 2.2, pan=rs2.uniform(-0.8, 0.8))

# ---- the Wardens -------------------------------------------------------------------------------
for i, f in enumerate(n("C4", "E4", "G4", "C5", "E5", "G5", "C6")):
    bell(f, 110 + i * 0.9, 0.08, 3.0, pan=(i - 3) * 0.25)
for k, f in enumerate(n("G3", "B3", "D4", "G4", "B4", "D5")):
    bell(f, 118.5 + k * 0.5, 0.06, 3.0)

# ---- the Death Eater, and the one who watches ----------------------------------------------------
heartbeat(133, 160, 50, 0.38)
riser(138, 6, 0.10, 90, 600)
bell(N_["Bb2"] * 2, 141.2, 0.10, 4.0)
bell(N_["E3"] * 2, 141.6, 0.10, 4.0)
box = n("E5", "G5", "A5", "G5", "E5", "D5", "E5", "A4")                  # a small music-box tune
for k in range(16):
    bell(box[k % 8], 148.5 + k * 0.55, 0.06, 1.8, pan=0.5)

# ---- the first echo ------------------------------------------------------------------------------
riser(160, 8.2, 0.20, 140, 3200)
boom(168.0, 0.8)
for k, f in enumerate(n("A3", "E4", "A4", "Cs4", "E5", "A5")):
    bell(f * (1 if f > 300 else 1), 168 + k * 0.18, 0.11, 6.0, pan=(k - 2.5) * 0.3)
bell(N_["A5"], 174.5, 0.09, 6.0)

# ---- finish --------------------------------------------------------------------------------------
mix = np.stack([L, R], axis=1)
fade_in = np.minimum(np.arange(N) / (SR * 1.5), 1)
fade_out = np.minimum((N - np.arange(N)) / (SR * 3.0), 1)
mix *= (fade_in * fade_out)[:, None]
mix /= np.max(np.abs(mix)) / 0.85
pcm = (mix * 32767).astype(np.int16)
with wave.open("/tmp/story-music.wav", "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())

subprocess.run(
    [
        "ffmpeg", "-y", "-loglevel", "error", "-i", "/tmp/story-music.wav",
        # a little hall around everything, then even out the level
        "-af", "aecho=0.8:0.85:80|230|470:0.35|0.28|0.2,loudnorm=I=-18:TP=-2:LRA=9",
        "-t", str(TOTAL), "-codec:a", "libmp3lame", "-b:a", "160k", "public/story/music.mp3",
    ],
    check=True,
)
print("wrote public/story/music.mp3")
