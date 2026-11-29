"""Run the Spatial Experience 3.1 desktop matrix in GPU-backed Chrome and Edge."""
import argparse
import base64
from collections import Counter
import io
import json
import math
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.request

import websocket

from PIL import Image, ImageChops

from qa_v30_full import Browser, CHROME, FFMPEG, TARGETS, hero_geometry, nihao_regression

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "qa" / "v31"
NOTES = ("note-readwise-breakdown", "note-granola-review", "note-cursor-workflow",
         "note-ima-breakdown", "note-notebooklm-breakdown", "note-perplexity-review")
WRITING = ("essay-chat-to-workbench", "essay-agent-trust", "research-vibe-coding",
           *(f"thought-{n:02d}" for n in range(1, 7)))
CUTAWAYS = {
    "notes": ([-1.75, 9.8, -19.05], [-5.0, 1.15, -21.85], 35),
    "courtyard": ([12.3, 9.3, -13.05], [5.7, 0.75, -17.20], 44),
}


def shot(browser, folder, name):
    path = folder / (name + ".png")
    path.write_bytes(browser.shot_bytes("png"))
    print("  " + str(path.relative_to(OUT)), flush=True)
    return path


def state_is(browser, mode):
    browser.wait_js(f"__rizetQA.state().mode === '{mode}' && !__rizetQA.state().transitioning")


def render_cutaways():
    s = Browser(900, 600, CHROME)
    try:
        s.navigate()
        s.ev("""document.querySelectorAll('body > :not(#view)').forEach(el => { el.hidden = true; el.style.display = 'none'; })""")
        for room, (pos, look, fov) in CUTAWAYS.items():
            s.ev(f"__rizetQA.setCustomCutawayView({json.dumps(pos)},{json.dumps(look)},{fov})")
            time.sleep(0.28)
            (ROOT / "assets" / "spaces" / f"cutaway-{room}.png").write_bytes(s.shot_bytes("png"))
        assert not s.errors and not s.not_found, (s.errors, s.not_found)
    finally:
        s.close()


def gpu_name(s):
    return s.ev("""(() => {
      const canvas = document.querySelector('#view');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      const ext = gl?.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '';
    })()""")


def canvas_transparency(s, hero_path):
    bounds = s.ev("""document.querySelector('#heroHostCanvas').getBoundingClientRect().toJSON()""")
    bg = s.ev("""getComputedStyle(document.querySelector('#heroHostCanvas')).backgroundColor""")
    assert bg == "rgba(0, 0, 0, 0)", bg
    # Compare each visible corner against the same composite with only the portrait hidden.
    s.ev("document.querySelector('#heroHostCanvas').style.visibility = 'hidden'")
    try:
        background = Image.open(io.BytesIO(s.shot_bytes("png"))).convert("RGB")
        s.ev("document.querySelector('.collage-title h1').style.visibility = 'hidden'")
        bare_paper = Image.open(io.BytesIO(s.shot_bytes("png"))).convert("RGB")
    finally:
        s.ev("""document.querySelector('#heroHostCanvas').style.visibility = '';
            document.querySelector('.collage-title h1').style.visibility = '';""")
    source = Image.open(hero_path).convert("RGB")
    xmin, xmax = max(0, math.ceil(bounds["left"])), min(s.w, math.floor(bounds["right"]))
    ymin, ymax = max(0, math.ceil(bounds["top"])), min(s.h, math.floor(bounds["bottom"]))
    patches = {}
    for name, x, y in (("TL", xmin + 2, ymin + 2), ("TR", xmax - 10, ymin + 2),
                       ("BL", xmin + 2, ymax - 10), ("BR", xmax - 10, ymax - 10)):
        rect = (x, y, x + 8, y + 8)
        sample = source.crop(rect)
        difference = max(v[1] for v in ImageChops.difference(sample, background.crop(rect)).getextrema())
        white = sum(sample.getpixel((col, row)) == (255, 255, 255)
                    for row in range(8) for col in range(8))
        assert difference <= 2 and white == 0, (name, rect, difference, white)
        patches[name] = {"rect": rect, "rgbDeltaMax": difference, "white": white,
                         "centerRgb": source.getpixel((x + 4, y + 4))}
    title_rects = s.ev("""[...document.querySelectorAll('.collage-title h1 span')].map(span => {
      const range = document.createRange(); range.selectNodeContents(span);
      return range.getBoundingClientRect().toJSON();
    })""")
    title_delta = 0
    for rect in title_rects:
        box = tuple(round(rect[k]) for k in ("left", "top", "right", "bottom"))
        glyphs = ImageChops.difference(background.crop(box), bare_paper.crop(box)).convert("L")
        glyph_mask = glyphs.point(lambda intensity: 255 if intensity > 18 else 0)
        assert glyph_mask.getbbox() is not None, box
        delta = ImageChops.difference(source.crop(box), background.crop(box))
        exposed_glyphs = Image.composite(delta, Image.new("RGB", delta.size), glyph_mask)
        title_delta = max(title_delta, *(v[1] for v in exposed_glyphs.getextrema()))
    assert title_delta <= 2, title_delta

    # The bottom of the portrait is intentionally clipped by the viewport.
    # Inspect the four actual framebuffer corners as well as the four visible patches.
    corners = s.ev("""new Promise(resolve => requestAnimationFrame(() => {
      const canvas = document.querySelector('#heroHostCanvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      const { drawingBufferWidth: w, drawingBufferHeight: h } = gl;
      const pixel = new Uint8Array(3 * 3 * 4);
      const result = [[0,0], [w-3,0], [0,h-3], [w-3,h-3]].map(([x,y]) => {
        gl.readPixels(x,y,3,3,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        return Math.max(...pixel);
      });
      resolve({ result, alpha: gl.getContextAttributes(), error: gl.getError() });
    }))""")
    assert corners["result"] == [0, 0, 0, 0] and corners["error"] == 0, corners
    assert corners["alpha"]["alpha"] and corners["alpha"]["premultipliedAlpha"] and corners["alpha"]["antialias"], corners
    return {"screenshotCorners": patches, "maxFramebufferRgba": corners["result"], "titlePixelDelta": title_delta}


def observe_frames(s, name, condition):
    s.ev(f"""(() => {{
      window.{name} = [];
      const until = performance.now() + 2600;
      const collect = () => {{
        const state = __rizetQA.state();
        if ({condition}) {{
          window.{name}.push({{t: performance.now(), camera: state.camera,
              flight: state.entranceFlight, door: state.entranceDoors.angleDeg,
              split: state.heroCollage.splitAmount, bubble: state.heroSpeechOpacity,
              reveal: state.heroCollage.reveal, host: state.heroCollage.visible}});
        }}
        if (performance.now() < until) requestAnimationFrame(collect);
      }};
      requestAnimationFrame(collect);
    }})()""")


def try_flight(s, folder):
    observe_frames(s, "v31Descent", "state.camState === 'DoorstepDescent'")
    door = s.ev("__rizetQA.projectEntranceDoor()")
    assert door, "Overview entrance must be pickable"
    s.move(door["x"], door["y"])
    s.wait_js("__rizetQA.state().entranceDoorHovered")
    s.click(door["x"], door["y"])
    state_is(s, "doorstep")
    s.move(s.w / 2, s.h - 45)
    s.wait_js("__rizetQA.state().entranceDoors.angleDeg === 8")
    settled = s.state()["camera"]
    assert math.dist([0, 1.64, 3.75], settled) < 0.04, settled
    descent = s.ev("v31Descent")
    assert len(descent) > 25 and min(f["camera"][2] for f in descent) >= 3.74, descent[-3:]
    shot(s, folder, "02-doorstep-pause")
    s.move(*s.center("#doorstepEnter"))
    s.wait_js("__rizetQA.state().entranceDoors.angleDeg === 13")
    observe_frames(s, "v31Flight", "state.entranceFlight !== null")
    s.press("#doorstepEnter")
    s.wait_js("""(() => {const a=__rizetQA.state(); return a.entranceFlight > .66
          && a.entranceFlight < .94 && a.entranceDoors.angleDeg === 78 && a.heroCollage.visible;})()""")
    shot(s, folder, "03-door-open-host-waiting")
    state_is(s, "guided")
    s.wait_js("__rizetQA.state().heroCollage.reveal === 1 && __rizetQA.state().heroCollage.visible")
    frames = s.ev("v31Flight")
    seen = [f for f in frames if f["host"] and 0.045 < f["reveal"] < 0.95]
    assert len(frames) > 27 and seen, (len(frames), seen)
    assert min(f["flight"] for f in frames if f["host"]) >= 0.4
    assert max(abs(f["camera"][0]) for f in frames if f["camera"][2] < 2.5) < 0.005
    assert all(f["door"] >= 76 for f in frames if f["camera"][2] < -0.55)
    assert math.dist(s.state()["camera"], [0, 1.62, -1.55]) < 0.025
    return {"descentMs": round(descent[-1]["t"] - descent[0]["t"]), "openFlightMs": round(frames[-1]["t"] - frames[0]["t"]),
            "firstHostAt": round(min(f["flight"] for f in frames if f["host"]), 3), "doorAngles": [8, 13, 78]}


def overview_motion(s):
    s.move(s.w / 2, s.h * 0.60)
    time.sleep(0.45)
    shifts = []
    for x in (s.w * 0.31, s.w - 10):
        s.move(x, s.h * 0.66)
        time.sleep(0.59)
        angles = s.state()["orbit"]
        shifts.append(math.degrees(angles["az"] - angles["baseAz"]))
        assert abs(math.degrees(angles["el"] - angles["baseEl"])) <= 2.6, angles
    assert 3.3 < max(map(abs, shifts)) <= 5.5, shifts
    x, y = s.w * 0.68, s.h * 0.75
    s.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": x, "y": y, "button": "left", "buttons": 1})
    for dx in (29, 60, 88):
        s.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x - dx, "y": y + 4,
                                             "button": "left", "buttons": 1})
    s.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": x - 88, "y": y + 4, "button": "left"})
    assert math.degrees(abs(s.state()["orbit"]["baseAz"] - 0.62)) > 15
    s.ev("__rizetQA.setOrbit(0.62,0.52)")
    s.move(s.w / 2, s.h * 0.50)
    return [round(a, 3) for a in shifts]


def corridor_motion(s, folder):
    s.wheel(210)
    s.wait_js("""(() => { const a=__rizetQA.state();
      return a.heroCollage.splitAmount >= 0.405 && a.heroCollage.splitAmount < 0.75 && a.heroSpeechOpacity === 0;
    })()""")
    shot(s, folder, "05-hero-unfold-mid")
    s.wheel(500)
    s.wait_js("__rizetQA.state().doorFocus.roomId === 'lab' && __rizetQA.state().doorFocus.previewVisible")
    time.sleep(1.05)
    before = s.state()
    assert 21 < before["doorFocus"]["doorAngleDeg"] < 26, before["doorFocus"]
    observations = []
    for x in (s.w * 0.73, s.w * 0.22, s.w * 0.81):
        s.move(x, s.h * 0.77)
        time.sleep(0.59)
        a = s.state()
        observations.append(a)
        assert abs(a["corridorParallax"][0]) <= 0.141 and abs(a["corridorParallax"][1]) <= 0.061
    time.sleep(2.28)
    after = s.state()
    yaw = lambda state: math.degrees(math.atan2(state["direction"][0], -state["direction"][2]))
    scope = [yaw(a) for a in observations + [after]]
    assert max(scope) - min(scope) < 1.8, scope
    assert abs(yaw(after)) <= 9, scope
    fps = s.fps()

    # Hover the physical leaf where available. The card remains a separate screen target.
    point = s.ev("__rizetQA.projectDoor('lab')")
    assert point, "Lab leaf is outside the tracked viewpoint"
    s.move(point["x"], point["y"])
    s.wait_js("__rizetQA.state().hoveredDoor === 'lab'")
    s.wait_js("__rizetQA.state().doorFocus.doorAngleDeg >= 36")
    time.sleep(0.24)
    door = s.state()["doorFocus"]
    assert door["state"] == "HOVERED" and 36 <= door["doorAngleDeg"] <= 44, door
    assert 5.4 <= door["handleAngleDeg"] <= 6.2, door
    assert s.ev("getComputedStyle(document.querySelector('#doorPreview')).transform") == "matrix(1, 0, 0, 1, 0, 0)"
    assert s.ev("document.querySelector('#dpCode').textContent") == "01 / LAB & WORKS"
    assert s.ev("document.querySelector('#dpEnterBtn').textContent.trim()") == "点击推门进入 →"
    rect = door["previewRect"]
    assert 0 < rect["left"] < rect["right"] < s.w and 0 < rect["top"] < rect["bottom"] < s.h, rect
    shot(s, folder, "06-corridor-door-open-card")
    return {"approachDeg": before["doorFocus"]["doorAngleDeg"], "hoverDeg": door["doorAngleDeg"],
            "handleDeg": round(door["handleAngleDeg"], 2), "corridorYawDegrees": [round(y, 3) for y in scope],
            "steadyGlanceX": round(after["doorGlanceX"], 4), "fps": fps}


def verify_seam(s, room, side, expected_cutaway=None):
    s.move(*s.center(f".spaces-map-room[data-room={room}]"))
    s.wait_js(f"document.querySelector('.spaces-layout').dataset.side === '{side}'")
    s.wait_js("document.querySelector('#spacesSelectedPanel').getAnimations().length === 0")
    layout = s.ev("""(() => {
      const layout = document.querySelector('.spaces-layout');
      const rect = selector => document.querySelector(selector).getBoundingClientRect().toJSON();
      const css = getComputedStyle(layout);
      const left = ['about','notes','lab'].map(room => rect('.spaces-map-room[data-room=' + room + ']'));
      return { center: rect('.spaces-paper'), card: rect('#spacesSelectedPanel'),
        bridge: rect('#spacesSeamBridge'), left, pad: Number(css.getPropertyValue('--map-pad-ratio')),
        wipe: getComputedStyle(document.querySelector('.spaces-map-room[aria-pressed=true] .spaces-vignette-color')).clipPath,
        cutaway: document.querySelector('#spacesCutawayImg').currentSrc };
    })()""")
    center, card = layout["center"], layout["card"]
    assert all(0 <= r["left"] < r["right"] <= s.w and 0 <= r["top"] < r["bottom"] <= s.h for r in (center, card)), layout
    scale = center["width"] / 760
    with Image.open(ROOT / "assets/map-v31/spaces-map-center.png") as main, Image.open(
        ROOT / "assets" / "map-v31" / f"spaces-card-{side}.png"
    ) as paper:
        center_alpha = main.getchannel("A")
        card_alpha = paper.getchannel("A")
        gaps = []
        for y in range(95, 675, 10):
            cy = round((card["top"] - center["top"]) / scale) + y
            a = [x for x in range(main.width) if center_alpha.getpixel((x, cy)) > 127]
            b = [x for x in range(paper.width) if card_alpha.getpixel((x, y)) > 127]
            if side == "left":
                gaps.append(center["left"] + a[0] * scale - (card["left"] + (b[-1] + 1) * scale))
            else:
                gaps.append(card["left"] + b[0] * scale - (center["left"] + (a[-1] + 1) * scale))
    assert 10 <= min(gaps) and max(gaps) <= 12, (min(gaps), max(gaps))
    assert all(b["top"] - a["bottom"] >= 12 for a, b in zip(layout["left"], layout["left"][1:])), layout
    s.wait_js("getComputedStyle(document.querySelector('.spaces-map-room[aria-pressed=true] .spaces-vignette-color')).clipPath === 'inset(0px)'")
    assert (expected_cutaway or f"cutaway-{room}.png?v=31") in layout["cutaway"], layout
    bridge = layout["bridge"]
    s.move((bridge["left"] + bridge["right"]) / 2, (bridge["top"] + bridge["bottom"]) / 2)
    time.sleep(0.28)
    assert s.ev("!document.querySelector('#spacesSelectedPanel').hidden"), "The seam lost its hovered room"
    s.move(*s.center("#spacesEnterBtn"))
    time.sleep(0.28)
    assert s.ev("!document.querySelector('#spacesSelectedPanel').hidden"), "The side paper lost its hovered room"
    return {"gapPx": [round(min(gaps), 3), round(max(gaps), 3)], "cardBounds": [round(card["left"]), round(card["right"])]}


def open_map(s):
    s.press("#spacesBtn")
    s.wait_js("""!document.querySelector('#spacesOverlay').hidden &&
        document.querySelector('.spaces-layout').getAnimations().every(a => a.playState === 'finished')""")


def check_shared_element(s):
    target = "note-granola-review"
    start = s.state()["camera"]
    point = s.ev(f"__rizetQA.projectExhibit('{target}')")
    assert point, target
    s.move(point["x"], point["y"])
    s.click(point["x"], point["y"])
    s.wait_js(f"__rizetQA.state().reading && __rizetQA.state().activeReaderContentId === '{target}'")
    s.wait_js("__rizetQA.state().sharedTransitionActive")
    s.wait_js("!__rizetQA.state().sharedTransitionActive")
    s.press("#readerClose")
    s.wait_js("__rizetQA.state().reverseSharedPlayed > 0 && !__rizetQA.state().sharedTransitionActive")
    s.wait_room("notes")
    drift = round(math.dist(start, s.state()["camera"]), 4)
    assert drift < 0.08, drift
    return drift


def regression_modes(s):
    s.press("#modeExplore")
    state_is(s, "explore")
    if s.ev("Boolean(document.pointerLockElement)"):
        s.escape()
        s.wait_js("!document.pointerLockElement")
    s.press("#modeGuided")
    state_is(s, "room")
    s.press("#home")
    state_is(s, "overview")
    s.wheel(155)
    state_is(s, "doorstep")
    s.wheel(-155)
    state_is(s, "overview")
    s.press("#heroPrimaryAction")
    state_is(s, "doorstep")
    s.wheel(155)
    state_is(s, "guided")
    return True


def reduced_motion(s):
    s.navigate(reduced=True)
    s.press("#heroPrimaryAction")
    state_is(s, "doorstep")
    s.press("#doorstepEnter")
    s.wait_js("__rizetQA.state().heroCollage.visible && __rizetQA.state().heroCollage.reveal === 1")
    assert s.ev("getComputedStyle(document.querySelector('.collage-title')).transform") == "none"
    open_map(s)
    s.press(".spaces-map-room[data-room=notes]")
    s.wait_js("__rizetQA.state().paperTransitionActive")
    assert s.ev("document.querySelector('#paperTransition').getAnimations()[0]?.effect.getTiming().duration") == 125
    s.wait_room("notes")
    return {"paint": 1, "paperFadeMs": 250}


def matrix(target):
    folder = OUT / target
    folder.mkdir(exist_ok=True, parents=True)
    s = Browser(*TARGETS[target])
    metrics = {"viewport": [s.w, s.h], "fps": {}}
    try:
        metrics["readyMs"] = s.navigate()
        metrics["bootMs"] = s.state()["bootMs"]
        metrics["renderer"] = gpu_name(s)
        assert "Direct3D11" in metrics["renderer"] and "SwiftShader" not in metrics["renderer"], metrics["renderer"]
        assert s.ev("""!document.querySelector('#overviewBackBtn') &&
            !document.querySelector('.topbar').textContent.includes('Spatial Experience 3.0')""")
        metrics["overviewYawDegrees"] = overview_motion(s)
        shot(s, folder, "01-overview")
        metrics["fps"]["overview"] = s.fps()
        metrics["entry"] = try_flight(s, folder)
        metrics["heroGeometry"] = hero_geometry(s)
        assert metrics["heroGeometry"]["noTextClip"] and metrics["heroGeometry"]["navigationClear"], metrics["heroGeometry"]
        hero = shot(s, folder, "04-hero-collage-" + target)
        metrics["heroAlpha"] = canvas_transparency(s, hero)
        metrics["fps"]["hero"] = s.fps()
        metrics["corridor"] = corridor_motion(s, folder)
        metrics["fps"]["corridor"] = metrics["corridor"]["fps"]
        s.press("#dpEnterBtn")
        s.wait_js("__rizetQA.state().doors.some(d => d.id === 'lab' && d.z === -10 && d.deg >= 104)")
        s.wait_room("lab")
        s.press("#roomBack")
        state_is(s, "guided")
        s.wait_js("__rizetQA.state().doorFocus.previewVisible")
        open_map(s)
        metrics["leftSeam"] = verify_seam(s, "notes", "left")
        shot(s, folder, "07-spaces-hover-left-seam")
        metrics["rightSeam"] = verify_seam(s, "courtyard", "right")
        shot(s, folder, "08-spaces-hover-right-seam")
        s.press(".spaces-map-room[data-room=notes]")
        s.wait_js("__rizetQA.state().paperTransitionActive")
        s.wait_room("notes")
        assert set(NOTES) <= set(s.state()["activeExhibits"])
        s.move(s.w / 2, s.h / 2)
        shot(s, folder, "09-notes-v31")
        metrics["fps"]["notes"] = s.fps()
        metrics["sharedRestoreDriftM"] = check_shared_element(s)
        nihao_regression(s)
        metrics["nihaoLightbox"] = True

        open_map(s)
        verify_seam(s, "courtyard", "right")
        s.press("#spacesEnterBtn")
        s.wait_room("courtyard")
        assert set(WRITING) <= set(s.state()["activeExhibits"])
        s.move(s.w / 2, s.h / 2)
        shot(s, folder, "10-writing-v31-promenade")
        metrics["fps"]["writing"] = s.fps()
        stops = [s.state()["camera"]]
        for stop in (1, 2, 3):
            s.press(f".courtyard-guide-dot[data-room-stop='{stop}']")
            s.wait_js(f"!__rizetQA.state().transitioning && __rizetQA.state().courtyardGuide?.index === {stop}")
            stops.append(s.state()["camera"])
            if stop == 2:
                shot(s, folder, "11-writing-v31-mid")
        assert all(abs(a[0] - b[0]) < .015 and a[2] - b[2] > 1.0 for a, b in zip(stops, stops[1:])), stops
        metrics["writingStops"] = stops

        open_map(s)
        s.press(".spaces-map-room[data-room=about]")
        s.wait_room("about")
        s.move(s.w / 2, s.h / 2)
        shot(s, folder, "12-about-v30")
        metrics["fps"]["about"] = s.fps()
        metrics["modeSwitch"] = regression_modes(s)
        metrics["reducedMotion"] = reduced_motion(s)
        metrics["errors"] = dict(Counter(kind for kind, _ in s.errors))
        metrics["notFound"] = len(s.not_found)
        assert not s.errors and not s.not_found, (s.errors, sorted(s.not_found))
        assert min(value["fps"] for value in metrics["fps"].values()) >= 50, metrics["fps"]
    finally:
        s.close()
        (OUT / (target + "-metrics.json")).write_text(json.dumps(metrics, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for path in folder.glob("*.png"):
        if target == "1440" or path.name.startswith("04-hero"):
            shutil.copyfile(path, OUT / path.name)
    print("PASS " + target + ": " + json.dumps({k: v["fps"] for k, v in metrics["fps"].items()}), flush=True)


class Screencast:
    """Receive compositor frames on a separate CDP connection while driving the page."""

    def __init__(self, browser, folder):
        self.frames = []
        self.folder = folder
        self.error = None
        self.active = threading.Event()
        port_file = Path(browser.profile.name) / "DevToolsActivePort"
        port = port_file.read_text(encoding="utf-8").splitlines()[0]
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/json/list", timeout=5) as response:
            target = next(tab for tab in json.load(response) if tab["type"] == "page")
        self.ws = websocket.create_connection(target["webSocketDebuggerUrl"], timeout=0.3, suppress_origin=True)
        self.ws.send(json.dumps({"id": 1, "method": "Page.startScreencast", "params": {
            "format": "jpeg", "quality": 89, "maxWidth": browser.w, "maxHeight": browser.h, "everyNthFrame": 1,
        }}))
        self.active.set()
        self.worker = threading.Thread(target=self.receive)
        self.worker.start()

    def receive(self):
        request_id = 1
        try:
            while self.active.is_set():
                try:
                    event = json.loads(self.ws.recv())
                except websocket.WebSocketTimeoutException:
                    continue
                if event.get("id") == 1 and "error" in event:
                    raise RuntimeError(event["error"])
                if event.get("method") != "Page.screencastFrame":
                    continue
                frame = event["params"]
                request_id += 1
                self.ws.send(json.dumps({"id": request_id, "method": "Page.screencastFrameAck",
                                         "params": {"sessionId": frame["sessionId"]}}))
                stamp = frame["metadata"].get("timestamp", time.time())
                name = f"{len(self.frames):04d}.jpg"
                (self.folder / name).write_bytes(base64.b64decode(frame["data"]))
                self.frames.append((stamp, name))
        except Exception as error:
            self.error = error

    def stop(self):
        self.active.clear()
        self.worker.join(timeout=4)
        self.ws.close()
        if self.error:
            raise self.error
        if self.worker.is_alive():
            raise RuntimeError("CDP screencast did not stop")
        return self.frames


def video():
    s = Browser(1440, 900, CHROME)
    with tempfile.TemporaryDirectory(prefix="rizet-v31-video-") as temp:
        frames = Path(temp)
        recorder = None
        capture = time.sleep
        try:
            s.navigate()
            recorder = Screencast(s, frames)
            capture(1.4)
            s.press("#heroPrimaryAction")
            capture(2.25)
            s.move(*s.center("#doorstepEnter"))
            capture(.62)
            s.press("#doorstepEnter")
            capture(2.65)
            s.wheel(210)
            capture(.82)
            s.wheel(500)
            capture(1.8)
            s.move(*s.center("#dpEnterBtn"))
            capture(1.15)
            s.press("#spacesBtn")
            capture(.79)
            s.move(*s.center(".spaces-map-room[data-room=notes]"))
            capture(1.13)
            s.move(*s.center(".spaces-map-room[data-room=courtyard]"))
            capture(1.13)
            s.move(*s.center(".spaces-map-room[data-room=notes]"))
            capture(.68)
            s.press("#spacesEnterBtn")
            capture(2.5)
            s.wait_room("notes")
            s.press(".courtyard-guide-dot[data-room-stop='2']")
            capture(1.45)
            s.press("#spacesBtn")
            capture(.75)
            s.move(*s.center(".spaces-map-room[data-room=courtyard]"))
            capture(.68)
            s.press(".spaces-map-room[data-room=courtyard]")
            capture(2.15)
            s.wait_room("courtyard")
            for stop in (1, 2, 3):
                s.press(f".courtyard-guide-dot[data-room-stop='{stop}']")
                capture(1.46)
            assert not s.errors and not s.not_found, (s.errors, s.not_found)
        finally:
            try:
                listing = recorder.stop() if recorder else []
            finally:
                s.close()

        assert len(listing) >= 250, f"Only {len(listing)} native browser frames received"
        manifest = frames / "frames.txt"
        durations = (max(0.001, b[0] - a[0]) for a, b in zip(listing, listing[1:]))
        manifest.write_text("".join(f"file '{name}'\nduration {dt:.4f}\n"
                                    for (_, name), dt in zip(listing, durations))
                            + f"file '{listing[-1][1]}'\n", encoding="ascii")
        destination = OUT / "rizet-spatial-3.1-walkthrough.mp4"
        subprocess.run([os.environ.get("RIZET_FFMPEG", FFMPEG), "-hide_banner", "-loglevel", "error", "-y",
                        "-f", "concat", "-safe", "0", "-i", str(manifest), "-r", "30",
                        "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
                        str(destination)], check=True)
        print(f"VIDEO {destination.name} from {len(listing)} browser frames", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", choices=TARGETS, action="append")
    exclusives = parser.add_mutually_exclusive_group()
    exclusives.add_argument("--cutaways-only", action="store_true")
    exclusives.add_argument("--video-only", action="store_true")
    exclusives.add_argument("--no-video", action="store_true")
    args = parser.parse_args()
    OUT.mkdir(exist_ok=True, parents=True)
    if args.cutaways_only:
        render_cutaways()
        return
    if not args.video_only:
        for target in args.target or TARGETS:
            matrix(target)
    if not args.no_video:
        video()


if __name__ == "__main__":
    main()
