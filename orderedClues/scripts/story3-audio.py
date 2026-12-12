#!/usr/bin/env python3
"""
Sound for the third film, "The Last Contingency": the guide voice from story3-voice.py under a score made of
drones, bells, heartbeats, whispers and a serpent's hiss, each placed on the moment its picture happens
(the times are read from src/story3/cues.json, the same sheet the scenes follow).

  /tmp/pgv/bin/python scripts/story3-voice.py     # first: writes the voice and the cue sheet
  /tmp/pgv/bin/python scripts/story3-audio.py     # then:  writes public/story3/film.mp3
"""
import json
import os
import subprocess
import wave

import numpy as np

TEAMS = int(os.environ.get("TEAMS", "7"))  # 8: the eight-team telling
SR = 44100
cues = json.load(open("src/story3/cues.json" if TEAMS == 7 else "src/story3/cues8.json"))
FR = 7 * TEAMS  # Fragments in all
TOTAL = cues["total"] + 0.5
N = int(SR * TOTAL)
L = np.zeros(N)
R = np.zeros(N)
rs = np.random.RandomState(3)
S = {s["n"]: s["start"] for s in cues["scenes"]}


def line(name):
    c = cues["lines"][name]
    return S[c["scene"]] + c["at"]


def tt(d):
    return np.arange(int(d * SR)) / SR


def add(sig, start, pan=0.0, gain=1.0):
    i = int(start * SR)
    if i >= N or i < 0:
        return
    sig = sig[: N - i]
    L[i : i + len(sig)] += sig * gain * (1 - max(pan, 0))
    R[i : i + len(sig)] += sig * gain * (1 + min(pan, 0))


def bell(f, start, gain=0.14, decay=3.0, pan=0.0):
    t = tt(decay * 1.6)
    sig = np.zeros_like(t)
    for ratio, amp, dec in ((1, 1.0, 1.0), (2.76, 0.5, 0.7), (5.4, 0.25, 0.45), (8.93, 0.12, 0.3)):
        sig += amp * np.sin(2 * np.pi * f * ratio * t) * np.exp(-t / (decay * dec * 0.45))
    add(sig * np.minimum(t / 0.004, 1) * gain, start, pan)


def thump(start, gain=0.6, f=52.0, dur=1.2):
    t = tt(dur)
    add(np.sin(2 * np.pi * (f + 40 * np.exp(-t * 18)) * t) * np.exp(-t * 4.2) * gain, start, 0.0)


def crack(start, gain=0.5):
    t = tt(0.35)
    add((rs.randn(len(t)) * np.exp(-t * 22) + 0.5 * np.sin(2 * np.pi * 2300 * t) * np.exp(-t * 40)) * gain, start, 0.0)


def pad(freqs, start, dur, gain=0.05, fade=3.0):
    t = tt(dur)
    sig = np.zeros_like(t)
    for f in freqs:
        for det in (-0.35, 0.0, 0.4):
            for h, w in ((1, 1.0), (2, 0.3), (3, 0.12)):
                sig += w * np.sin(2 * np.pi * (f + det) * h * t + rs.rand() * 6.28)
    e = np.clip(np.minimum(t / fade, 1) * np.minimum((dur - t) / fade, 1), 0, 1) ** 1.5
    add(sig * e * gain / (len(freqs) * 3), start, 0.0)


def smooth(x, n):
    return np.convolve(x, np.ones(n) / n, mode="same")


def hiss(start, dur, gain=0.22, pan=0.0):
    """a serpent's hiss: bright noise that swells and falls"""
    t = tt(dur)
    n = rs.randn(len(t))
    n = n - smooth(n, 6)  # keep only the high end
    env = np.sin(np.pi * t / dur) ** 2
    add(n * env * gain, start, pan)


def whisper(start, dur, gain=0.12, pan=0.0):
    """many half-heard voices: band-passed noise chopped into syllables"""
    t = tt(dur)
    n = smooth(rs.randn(len(t)), 5) - smooth(rs.randn(len(t)), 40)
    syl = np.abs(smooth(rs.randn(len(t)), int(SR * 0.09))) * 14
    env = np.minimum(syl, 1) * np.sin(np.pi * t / dur) ** 1.5
    add(n * env * gain, start, pan)


def rush(start, dur, gain=0.3, pan=0.0):
    t = tt(dur)
    add(smooth(rs.randn(len(t)), 40) * np.sin(np.pi * t / dur) ** 2 * gain, start, pan)


def heartbeat(start, beats, gap=1.1, gain=0.4):
    for k in range(beats):
        thump(start + k * gap, gain, 50)
        thump(start + k * gap + 0.28, gain * 0.55, 46)


def m(name, word):
    """the global time of a spoken word (see MARKS in story3-voice.py)"""
    return line(name) + cues["lines"][name]["marks"][word]


# ---------------------------------------------------------------- scene 1: the war is over
pad([55, 82.4, 110], S[1], cues["scenes"][0]["seconds"], 0.9, 4)                     # a low, mournful drone
pad([110, 164.8, 220, 277.2], m("sleeps", "sleeps") - 1.8, 7, 0.55, 2.5)            # dawn: it warms for a moment
for k, f in enumerate((220.0, 261.6, 329.6, 392.0, 440.0, 523.3, 659.3)):           # seven Horcruxes, going out
    c = m("dead", "destroyed") - 0.1 + k * 0.2
    bell(f, c, 0.1, 2.4, pan=(k - 3) / 4)
    crack(c, 0.08)
pad([98.0, 138.6, 185.0], line("touching") - 1.0, 8, 0.9, 1.5)                       # then cold: a tritone
whisper(line("touching") + 0.4, 3.0, 0.14, pan=-0.4)
hiss(line("touching") + 0.4, 3.4, 0.16, pan=0.3)

# ---------------------------------------------------------------- scene 2: the last contingency
pad([55, 82.4, 110, 130.8], S[2], cues["scenes"][1]["seconds"], 0.9, 4)
for k in range(4):
    bell(880 * (1 + k * 0.25), S[2] + 3.4 + k * 0.5, 0.04, 3.0, pan=(k - 1.5) / 3)  # silver of the basin
rush(S[2] + 5.6, 2.2, 0.35)                                                           # the dive
bell(1318.5, S[2] + 6.9, 0.12, 5.0)
heartbeat(S[2] + 9.0, 8, 1.2, 0.35)                                                   # the memory's pulse
for i in range(7):                                                                    # the Anchors are called, one by one
    bell((293.7, 329.6, 370.0, 440.0, 493.9, 554.4, 659.3)[i], m("prepared", "destroy") - 0.8 + i * 0.4, 0.07, 2.6, pan=(i - 3) / 4)
for i in range(7):                                                                    # ...and each one breaks into seven
    c = m("split", "split") + i * 0.5
    crack(c, 0.3)
    for k in range(TEAMS):
        bell(1046.5 * (1 + (k % 5) * 0.12), c + 0.1 + k * 0.05, 0.022, 1.6, pan=rs.uniform(-0.9, 0.9))
rush(m("split", "split") - 0.2, 4.0, 0.2)
thump(line("fortynine") + 0.2, 0.4, 55)
for i in range(7):
    bell(392.0 * (1 + i * 0.09), line("fortynine") + 0.5 + i * 0.16, 0.04, 2.4, pan=(i - 3) / 4)
for k in range(FR):                                                                   # all the Fragments, landing in rows
    bell((659.3, 740.0, 830.6, 987.8, 1108.7, 1318.5, 1480.0)[k // TEAMS], m("fortynine", "fragments") + (k // TEAMS) * 0.12 + (k % TEAMS) * 0.1, 0.014, 1.6, pan=rs.uniform(-0.9, 0.9))
thump(m("fortynine", "n49") + 0.1, 0.55, 48)                                         # "49"
pad([55, 77.8, 110], m("fortynine", "waiting") - 1.0, 6, 0.8, 2)
whisper(m("fortynine", "waiting"), 4.0, 0.12, pan=0.3)

# ---------------------------------------------------------------- scene 3: seven teams
pad([73.4, 110, 146.8], S[3], cues["scenes"][2]["seconds"], 0.8, 3)
for k, f in enumerate((196.0, 220.0, 246.9, 261.6, 293.7, 329.6, 392.0, 440.0)[:TEAMS]):  # a bell for each banner
    c = line("ministry") + 3.4 + k * 0.38 + 0.55
    bell(f, c, 0.12, 3.2, pan=(k - 3) / 4)
    thump(c, 0.16, 70, 0.5)
for i in range(7):
    bell(523.3 * (1 + i * 0.06), line("same") + 0.4 + i * 0.4, 0.03, 1.8, pan=(i - 3) / 4)      # rows of Anchors
for i in range(7):
    bell(880.0 * (1 + i * 0.05), m("same", "but") + 0.3 + i * 0.12, 0.03, 1.8, pan=0.0)         # the Fragments
brk = m("once", "once") + 0.3
bell(1174.7, brk, 0.18, 4.5)                                                          # the seal breaks...
crack(brk, 0.2)
thump(brk + 0.8, 0.6, 46, 1.6)                                                        # ...and closes for good
whisper(brk + 1.6, 4.5, 0.12, pan=-0.3)

# ---------------------------------------------------------------- scene 4: the enemy within
D4 = cues["scenes"][3]["seconds"]
pad([41.2, 61.7, 82.4], line("tell") - 0.5, S[4] + D4 - line("tell"), 1.0, 4)
heartbeat(line("tell") + 3.0, 6, 1.3, 0.3)
c = line("loyalty")
thump(m("loyalty", "loyalty") + 0.4, 0.7, 40, 2.2)
whisper(c + 0.2, 6.0, 0.22, pan=-0.4)
whisper(c + 0.4, 6.0, 0.2, pan=0.4)
hiss(m("loyalty", "die") - 0.4, 2.2, 0.22, pan=0.0)
pad([55, 58.3, 82.4, 87.3], c + 1.0, 18, 0.7, 3)                                      # a narrow, uneasy cluster
for k in range(TEAMS):                                                                # masks flicker on: "those who still serve him"
    thump(m("everyteam", "serve") - 0.4 + k * 0.2, 0.3, 60, 0.7)
    bell(311.1 * (1 + k * 0.03), m("everyteam", "serve") - 0.4 + k * 0.2, 0.05, 1.8, pan=(k - 3) / 4)
thump(m("everyteam", "death") - 0.2, 0.85, 38, 2.6)                                   # "Death Eaters."
hiss(m("everyteam", "death"), 2.4, 0.18, pan=-0.3)
whisper(m("everyteam", "death") - 0.2, 4.0, 0.2)
for k in range(TEAMS):                                                                # "hiding among you": all of them show
    thump(m("everyteam", "each") + 0.1 + k * 0.12, 0.25, 58, 0.8)
for w in ("smiling", "helping", "waiting"):                                           # ...then hide, with a slow pulse each
    thump(m("everyteam", w) + 0.2, 0.3, 52, 0.9)
    hiss(m("everyteam", w), 1.4, 0.1, pan=0.4)
n = line("notknow")
for k in range(5):
    thump(n + 1.5 + k * 0.8, 0.35, 48)
whisper(n + 1.0, 4.5, 0.2)
h = line("hosts")
pad([110, 164.8, 220, 277.2], h - 0.5, 9.5, 0.7, 2.5)                                 # warmth returns
for k, f in enumerate((440.0, 554.4, 659.3, 880.0)):
    bell(f, h + 0.6 + k * 0.3, 0.07, 4.0, pan=(k - 1.5) / 3)

# ---------------------------------------------------------------- scene 5: the final warning
pad([73.4, 110, 146.8, 220], S[5], 24, 0.9, 3)
for k in range(4):
    bell(587.3 * (1 + k * 0.125), line("trust") + 1.5 + k * 0.7, 0.04, 3.4, pan=(k - 1.5) / 3)
f = m("fail", "fail")
pad([73.4, 77.8, 110, 116.5], f + 0.2, 10, 1.0, 2)
crack(f + 0.4, 0.45)
crack(f + 0.7, 0.35)
crack(f + 1.1, 0.4)
hiss(f + 0.9, 2.0, 0.2)
thump(f + 1.0, 0.7, 42, 2.0)
b = line("begin")
for k in range(TEAMS):
    rush(b - 0.1 + k * 0.1, 1.8, 0.2, pan=(k - (TEAMS - 1) / 2) / 4)                  # the banners rise
d = cues["lines"]["begin"]["dur"]
crack(b + d - 0.4, 0.5)                                                               # the cut to black, as "Begin." ends
tt0 = b + d + 0.5                                                                    # the title strikes in the silence after it
thump(tt0, 0.9, 36, 3.0)
for k, fq in enumerate((110.0, 164.8, 220.0, 329.6, 440.0, 659.3)):
    bell(fq, tt0 + 0.05 + k * 0.1, 0.1, 7.0, pan=(k - 2.5) / 3)
pad([110, 165, 220, 330], tt0 + 1.0, 8, 0.8, 2.5)                                     # sunrise

# ---------------------------------------------------------------- the voice, and the mix
voice = np.load("/tmp/s3/voice.npy" if TEAMS == 7 else "/tmp/s3-8/voice.npy")
v = np.zeros(N)
v[: min(N, len(voice))] = voice[:N]
music = np.stack([L, R], axis=1)
music /= max(np.max(np.abs(music)), 1e-6)
# the score steps back while Snape speaks, so every word is clean and nothing smears behind it
env = np.convolve(np.abs(v), np.ones(int(SR * 0.35)) / int(SR * 0.35), mode="same")
duck = 1 - 0.5 * np.clip(env / 0.08, 0, 1)
duck = np.convolve(duck, np.ones(int(SR * 0.25)) / int(SR * 0.25), mode="same")
music *= duck[:, None]
out = music * 0.6 + np.stack([v, v], axis=1) * 0.95
out *= np.minimum(np.arange(N) / (SR * 0.5), 1)[:, None] * np.minimum((N - np.arange(N)) / (SR * 2.0), 1)[:, None]
out /= max(np.max(np.abs(out)), 1e-6) / 0.9
os.makedirs("public/story3", exist_ok=True)
wav = "/tmp/s3/film.wav" if TEAMS == 7 else "/tmp/s3-8/film.wav"
with wave.open(wav, "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((out * 32767).astype(np.int16).tobytes())
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-b:a", "192k", "public/story3/film.mp3" if TEAMS == 7 else "public/story3/film8.mp3"], check=True)
print("wrote public/story3/film.mp3", round(TOTAL, 1), "s")
