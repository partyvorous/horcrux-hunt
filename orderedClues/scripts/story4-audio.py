#!/usr/bin/env python3
"""
Sound for the fourth film, "The Final Horcrux": Voldemort's voice (story4-voice.py) under a score made of drones,
whispers, hisses, heartbeats and bells, each placed on the word its picture hangs on
(times come from src/story4/cues.json, the same sheet the scenes follow).

  /tmp/kvenv/bin/python scripts/story4-voice.py     # first: writes the voice and the cue sheet
  /tmp/kvenv/bin/python scripts/story4-audio.py     # then:  writes public/story4/film.mp3
"""
import json
import os
import subprocess
import wave

import numpy as np

TEAMS = int(os.environ.get("TEAMS", "8"))  # the teams on the banners (the sound barely depends on it)
SR = 44100
cues = json.load(open("src/story4/cues.json"))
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


# ---------------------------------------------------------------- scene 1: He Returns
pad([55, 58.3, 82.4], S[1], cues["scenes"][0]["seconds"], 0.9, 4)                      # a low, narrow, uneasy drone
whisper(m("hello", "far") - 3.0, 5.0, 0.16, pan=-0.4)
whisper(m("hello", "far") - 2.6, 5.0, 0.14, pan=0.4)
hiss(m("hello", "far") - 0.8, 2.2, 0.16, pan=0.2)
thump(m("hello", "far") - 0.4, 0.6, 42, 2.2)                                            # the eyes open
for i in range(7):                                                                       # the collected Anchors catch the light
    bell((293.7, 329.6, 370.0, 440.0, 493.9, 554.4, 659.3)[i], m("some", "gathered") + i * 0.14, 0.06, 2.4, pan=(i - 3) / 4)
pad([61.7, 65.4, 92.5], m("some", "others") - 0.3, 5, 0.8, 1.5)                          # "Others... have not."
thump(m("matters", "matters"), 0.85, 38, 2.6)
hiss(m("matters", "matters") - 0.2, 2.0, 0.2)

# ---------------------------------------------------------------- scene 2: What Remains
pad([55, 77.8, 110], S[2], cues["scenes"][1]["seconds"], 0.9, 4)
for i in range(7):                                                                       # the Anchors he felt, one by one
    bell((293.7, 329.6, 370.0, 440.0, 493.9, 554.4, 659.3)[i], m("felt", "destroyed") + 0.1 + i * 0.28, 0.07, 2.2, pan=(i - 3) / 4)
for i in range(7):                                                                       # ...breaking
    c = m("felt", "felt") + i * 0.12
    crack(c, 0.3)
thump(m("felt", "felt"), 0.9, 36, 2.6)
rush(m("felt", "fragment"), 3.6, 0.28)                                                   # Fragments torn out
whisper(m("felt", "fragment"), 3.8, 0.2, pan=0.3)
hiss(m("felt", "torn") - 0.4, 2.4, 0.2, pan=-0.3)
pad([55, 82.4, 110, 164.8], m("yet", "endure") - 0.3, 8, 0.9, 2)                         # he endures
bell(1760.0, m("yet", "last"), 0.1, 5.0)                                                  # one point of light
heartbeat(m("yet", "last") + 0.4, 6, 1.1, 0.35)
for i in range(7):
    bell(196.0 * (1 + i * 0.07), m("yet", "vessel") + i * 0.1, 0.04, 2.6, pan=(i - 3) / 4)

# ---------------------------------------------------------------- scene 3: The Reveal
pad([49.0, 73.4, 98.0], S[3], cues["scenes"][2]["seconds"], 0.8, 3)
bell(659.3, m("one", "more"), 0.1, 4.0)                                                   # the empty ring
pad([61.7, 65.4, 92.5], m("one", "never") - 0.2, 5, 0.7, 1.5)
for b in (0, 1.05, 2.2):                                                                  # "It breathes": three heartbeats
    thump(m("walks", "breathes") + b, 0.85, 46, 1.2)
    thump(m("walks", "breathes") + b + 0.28, 0.5, 42, 0.9)
for k in range(10):                                                                       # "It walks among you": soft steps
    thump(m("walks", "walks") + k * 0.5, 0.1, 90, 0.25)
whisper(m("walks", "walks"), 3.5, 0.14, pan=-0.3)
rush(m("harry", "harry") - 0.8, 1.2, 0.3)
bell(1568.0, m("harry", "harry") + 0.1, 0.12, 4.0)                                        # the glasses catch the light
thump(m("harry", "potter") - 0.05, 1.0, 40, 2.8)                                          # the scar
crack(m("harry", "potter") - 0.05, 0.6)
crack(m("harry", "potter") + 0.05, 0.4)
rush(m("harry", "potter"), 2.0, 0.4)
pad([110, 164.8, 220, 277.2], m("harry", "potter") + 0.2, 6, 0.9, 1.5)

# ---------------------------------------------------------------- scene 4: The Sacrifice
D4 = cues["scenes"][3]["seconds"]
pad([55, 77.8, 110], S[4], D4, 0.9, 4)
for k in range(TEAMS):                                                                    # "one of you will become him"
    bell(880.0 * (1 + k * 0.06), m("every", "become") + 0.1 + k * 0.18, 0.05, 2.4, pan=(k - (TEAMS - 1) / 2) / 4)
thump(m("sacrifice", "sacrifice"), 0.7, 40, 2.4)
whisper(m("sacrifice", "sacrifice"), 5.0, 0.18, pan=0.3)
rush(m("sacrifice", "harrypotter") - 0.2, 2.6, 0.3)                                       # the beams rise
for k in range(TEAMS):
    bell(523.3 * (1 + k * 0.05), m("sacrifice", "complete") + 0.2 + k * 0.12, 0.05, 2.0, pan=(k - (TEAMS - 1) / 2) / 4)
thump(m("winners", "give"), 0.8, 38, 2.4)                                                 # given
hiss(m("winners", "give") - 0.3, 2.2, 0.2)
for k, f in enumerate((587.3, 740.0, 880.0, 1174.7)):                                     # the winners' light, from which they are absent
    bell(f, m("winners", "winners") + k * 0.12, 0.07, 4.0, pan=(k - 1.5) / 3)
for k in range(3):
    thump(m("winners", "even") + k * 0.7, 0.3, 50, 0.9)

# ---------------------------------------------------------------- scene 5: The Temptation
pad([41.2, 61.7, 82.4], S[5], cues["scenes"][4]["seconds"] - 8, 1.0, 4)
whisper(m("death", "serve") - 0.5, 4.0, 0.14, pan=-0.3)
thump(m("death", "serve") + 0.5, 0.35, 56, 0.8)                                           # a mask flickers on
whisper(m("death", "whatif"), 3.0, 0.2, pan=0.3)
thump(m("death", "deatheater"), 0.85, 38, 2.4)                                            # "a Death Eater?"
hiss(m("death", "deatheater") - 0.2, 2.0, 0.2)
for k, f in enumerate((987.8, 740.0, 587.3, 440.0, 329.6)):                               # the traitor dissolves
    bell(f, m("traitor", "traitor") + 0.3 + k * 0.2, 0.05, 2.2, pan=(k - 2) / 3)
pad([110, 164.8, 220, 277.2], m("traitor", "completed") - 0.2, 4, 0.7, 1.2)               # warm: the hunt completed
rush(m("traitor", "or") - 0.2, 1.2, 0.3)                                                  # ...rewound
for k, f in enumerate((293.7, 261.6, 233.1, 196.0)):                                      # a friend lost
    bell(f, m("traitor", "friend") + 0.2 + k * 0.3, 0.07, 3.0)
hiss(m("traitor", "remains") - 0.3, 2.4, 0.2, pan=0.3)
thump(m("traitor", "remains"), 0.6, 40, 2.0)
heartbeat(m("choose", "choose") + 0.3, 5, 1.1, 0.4)                                       # choose wisely
whisper(m("choose", "choose"), 3.0, 0.16, pan=-0.2)
thump(m("price", "price"), 0.9, 36, 2.8)                                                  # the Dark Mark and the scar
whisper(m("price", "price") - 0.5, 5.0, 0.2, pan=0.2)
c = m("price", "collect")
crack(c, 0.6)
thump(c, 1.0, 34, 3.0)
rush(c - 0.1, 1.2, 0.4)
tt0 = line("price") + 8.2                                                                 # the title
thump(tt0, 0.9, 34, 3.2)
for k, fq in enumerate((98.0, 146.8, 196.0, 293.7, 392.0, 587.3)):
    bell(fq, tt0 + 0.05 + k * 0.1, 0.1, 7.0, pan=(k - 2.5) / 3)
pad([98, 147, 196, 294], tt0 + 1.0, 8, 0.7, 2.5)

# ---------------------------------------------------------------- the voice, and the mix
voice = np.load("/tmp/s4/voice.npy")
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
os.makedirs("public/story4", exist_ok=True)
wav = "/tmp/s4/film.wav"
with wave.open(wav, "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((out * 32767).astype(np.int16).tobytes())
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav, "-b:a", "192k", "public/story4/film.mp3"], check=True)
print("wrote public/story4/film.mp3", round(TOTAL, 1), "s")
