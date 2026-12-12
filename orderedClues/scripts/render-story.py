#!/usr/bin/env python3
"""
Exports the opening story as slides (PNG), animated avatars (GIF) and a video (MP4).

It drives headless Chrome through the DevTools protocol: the story page is a pure function of time, so
for every frame the script sets the clock, waits for the paint and takes a screenshot. ffmpeg then
assembles the video and GIFs. Needs the dev server running, Google Chrome, ffmpeg and `websockets`:

  pip install websockets
  npm run dev                                   # in another terminal
  python3 scripts/render-story.py slides        # exports/story/slides/*.png
  python3 scripts/render-story.py avatars       # exports/story/avatars/*.gif
  python3 scripts/render-story.py video         # exports/story/horcrux-story.mp4 (with the music)
  python3 scripts/render-story.py all

Options: --base http://localhost:5174  --width 1920 --height 1080  --fps 24
"""
import argparse
import asyncio
import base64
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request

import websockets

CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
OUT = "exports/story"
TOTAL = 182.0

# a still for each beat of the story: (file name, second)
SLIDES = [
    ("01-title", 9.0),
    ("02-you-were-told-it-was-over", 18.0),
    ("03-seven-horcruxes", 27.3),
    ("04-seven-vessels-destroyed", 35.5),
    ("05-he-never-believed-in-luck", 44.5),
    ("06-he-believed-in-numbers", 50.5),
    ("07-the-mirror-rite", 63.4),
    ("08-forty-nine-echoes", 73.5),
    ("09-not-bound-to-objects", 85.0),
    ("10-bound-to-places", 96.0),
    ("11-the-city-you-walk-through", 103.5),
    ("12-seven-houses-remain", 115.5),
    ("13-the-seven-wardens", 123.5),
    ("14-seven-potters", 131.5),
    ("15-his-followers-never-left", 138.0),
    ("16-a-death-eater-among-you", 147.0),
    ("17-stay-together-he-is-watching", 155.0),
    ("18-the-first-echo-is-waking", 171.0),
    ("19-find-it", 177.0),
]

# looping avatar clips: (file name, query string, seconds in the loop)
HOUSE_COLORS = ["4aa8ff", "ffd23f", "37e07f", "ff9a2e", "b45cff", "6fe3ff", "ff3b4a"]
AVATARS = [(f"warden-{r}", f"avatar=warden&c={c}", 4) for r, c in zip(["I", "II", "III", "IV", "V", "VI", "VII"], HOUSE_COLORS)] + [
    ("wardens-all-seven", "avatar=row", 4),
    ("death-eater", "avatar=death", 4),
    ("dark-lord-shadow", "avatar=dark", 4),
    ("snape-behind-the-curtain", "avatar=snape", 6),
]


class Page:
    """a minimal DevTools protocol client for one browser tab"""

    def __init__(self, ws):
        self.ws = ws
        self.n = 0

    async def call(self, method, **params):
        self.n += 1
        mid = self.n
        await self.ws.send(json.dumps({"id": mid, "method": method, "params": params}))
        while True:
            msg = json.loads(await self.ws.recv())
            if msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError(f"{method}: {msg['error']}")
                return msg.get("result", {})

    async def set_t(self, t):
        await self.call("Runtime.evaluate", expression=f"window.__setT({t})", awaitPromise=True)

    async def shot(self, path, fmt="png", quality=92):
        r = await self.call("Page.captureScreenshot", format=fmt, quality=quality) if fmt == "jpeg" else await self.call("Page.captureScreenshot", format=fmt)
        with open(path, "wb") as f:
            f.write(base64.b64decode(r["data"]))


async def open_page(port, width, height, transparent=False):
    tab = json.load(urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{port}/json/new?about:blank", method="PUT")))
    ws = await websockets.connect(tab["webSocketDebuggerUrl"], max_size=64 * 1024 * 1024)
    page = Page(ws)
    await page.call("Page.enable")
    await page.call("Runtime.enable")
    await page.call("Page.bringToFront")
    await page.call("Emulation.setDeviceMetricsOverride", width=width, height=height, deviceScaleFactor=1, mobile=False)
    if transparent:
        await page.call("Emulation.setDefaultBackgroundColorOverride", color={"r": 0, "g": 0, "b": 0, "a": 0})
    return page


async def goto(page, url, wait_for="typeof window.__setT === 'function'", settle=2.5):
    await page.call("Page.navigate", url=url)
    for _ in range(100):
        r = await page.call("Runtime.evaluate", expression=wait_for, returnByValue=True)
        if r.get("result", {}).get("value") is True:
            break
        await asyncio.sleep(0.2)
    else:
        raise RuntimeError(f"the page never became ready: {url}")
    await asyncio.sleep(settle)  # lets the map tiles draw


def start_chrome(port, width, height):
    profile = "/tmp/chrome-story-profile"
    shutil.rmtree(profile, ignore_errors=True)
    proc = subprocess.Popen(
        [CHROME, "--headless=new", f"--remote-debugging-port={port}", f"--window-size={width},{height}", "--hide-scrollbars",
         "--disable-gpu", "--no-first-run", f"--user-data-dir={profile}", "about:blank"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    for _ in range(60):
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{port}/json/version", timeout=1)
            return proc
        except Exception:
            time.sleep(0.25)
    proc.kill()
    raise RuntimeError("Chrome did not start")


async def do_slides(a, port):
    os.makedirs(f"{OUT}/slides", exist_ok=True)
    page = await open_page(port, a.width, a.height)
    await goto(page, f"{a.base}/story?render")
    for name, t in SLIDES:
        await page.set_t(t)
        await page.shot(f"{OUT}/slides/{name}.png")
        print("slide", name, flush=True)


async def do_avatars(a, port):
    os.makedirs(f"{OUT}/avatars", exist_ok=True)
    fps = 20
    for name, query, secs in AVATARS:
        page = await open_page(port, 600 if "row" not in query else 1400, 800 if "row" not in query else 500, transparent=True)
        await goto(page, f"{a.base}/story?{query}", settle=0.8)
        frames = f"/tmp/avatar-{name}"
        shutil.rmtree(frames, ignore_errors=True)
        os.makedirs(frames)
        for i in range(secs * fps):
            await page.set_t(i / fps)
            await page.shot(f"{frames}/{i:04d}.png")
        gif = f"{OUT}/avatars/{name}.gif"
        subprocess.run(
            ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps), "-i", f"{frames}/%04d.png",
             "-vf", "split[a][b];[a]palettegen=reserve_transparent=1:stats_mode=full[p];[b][p]paletteuse=alpha_threshold=96:dither=bayer:bayer_scale=4",
             "-loop", "0", gif],
            check=True,
        )
        # a plain PNG of the first frame, handy for slides that do not need movement
        shutil.copy(f"{frames}/0000.png", f"{OUT}/avatars/{name}.png")
        shutil.rmtree(frames, ignore_errors=True)
        await page.ws.close()
        print("avatar", name, flush=True)


async def do_video(a, port):
    frames = "/tmp/story-frames"
    shutil.rmtree(frames, ignore_errors=True)
    os.makedirs(frames)
    page = await open_page(port, a.width, a.height)
    await goto(page, f"{a.base}/story?render")
    total = int(TOTAL * a.fps)
    started = time.time()
    for i in range(total):
        await page.set_t(i / a.fps)
        await page.shot(f"{frames}/{i:05d}.jpg", fmt="jpeg", quality=93)
        if i % 120 == 0:
            done = i / total
            eta = (time.time() - started) / max(done, 1e-6) * (1 - done) if i else 0
            print(f"frame {i}/{total}  ({done:.0%}, about {eta / 60:.1f} min left)", flush=True)
    out = f"{OUT}/horcrux-story.mp4"
    os.makedirs(OUT, exist_ok=True)
    music = "public/story/music.mp3"
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(a.fps), "-i", f"{frames}/%05d.jpg"]
    if os.path.exists(music):
        cmd += ["-i", music]
    cmd += ["-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p"]
    if os.path.exists(music):
        cmd += ["-c:a", "aac", "-b:a", "192k", "-shortest"]
    cmd += ["-movflags", "+faststart", out]
    subprocess.run(cmd, check=True)
    shutil.rmtree(frames, ignore_errors=True)
    print("video", out)


async def do_scene(a, port):
    """one scene of the second film: key stills and a clip with its audio, for review"""
    out = f"exports/story{a.film}"
    os.makedirs(f"{out}/stills", exist_ok=True)
    frames = "/tmp/scene-frames"
    shutil.rmtree(frames, ignore_errors=True)
    os.makedirs(frames)
    page = await open_page(port, a.width, a.height)
    await goto(page, f"{a.base}/story?render&film={a.film}" + (f"&scene={a.scene}" if a.scene else "") + (f"&teams={a.teams}" if a.teams else ""))
    for t in [float(x) for x in a.stills.split(",") if x]:
        await page.set_t(t)
        await page.shot(f"{out}/stills/{a.name}-{t:05.1f}s.png")
    total = int(a.seconds * a.fps)
    if total == 0:
        return
    for i in range(total):
        await page.set_t(i / a.fps)
        await page.shot(f"{frames}/{i:05d}.jpg", fmt="jpeg", quality=93)
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(a.fps), "-i", f"{frames}/%05d.jpg"]
    if a.audio:
        cmd += ["-i", a.audio]
    cmd += ["-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p"]
    if a.audio:
        cmd += ["-c:a", "aac", "-b:a", "192k", "-shortest"]
    cmd += ["-movflags", "+faststart", f"{out}/{a.name}.mp4"]
    subprocess.run(cmd, check=True)
    shutil.rmtree(frames, ignore_errors=True)
    print("scene", f"{out}/{a.name}.mp4")


async def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["slides", "avatars", "video", "all", "scene"])
    ap.add_argument("--base", default="http://localhost:5174")
    ap.add_argument("--width", type=int, default=1920)
    ap.add_argument("--height", type=int, default=1080)
    ap.add_argument("--fps", type=int, default=24)
    ap.add_argument("--film", default="2", help="scene mode: which film (story2)")
    ap.add_argument("--seconds", type=float, default=56)
    ap.add_argument("--scene", default="", help="scene mode: show only this scene of the film, from its own 0:00")
    ap.add_argument("--teams", default="", help="third film: 8 for the eight-team telling (56 Fragments)")
    ap.add_argument("--name", default="scene-01")
    ap.add_argument("--stills", default="")
    ap.add_argument("--audio", default="")
    a = ap.parse_args()
    port = 9333
    chrome = start_chrome(port, a.width, a.height)
    try:
        if a.what in ("slides", "all"):
            await do_slides(a, port)
        if a.what in ("avatars", "all"):
            await do_avatars(a, port)
        if a.what == "scene":
            await do_scene(a, port)
        if a.what in ("video", "all"):
            await do_video(a, port)
    finally:
        chrome.kill()


if __name__ == "__main__":
    asyncio.run(main())
    sys.exit(0)
