"""Exercise the v3.0 spatial experience in real Chrome and Edge CDP sessions."""
import argparse
import base64
import json
import math
import os
from pathlib import Path
import subprocess
import tempfile
import time
import urllib.request

import websocket

from qa_v29_full import CDPSession, CHROME, EDGE, FFMPEG

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "qa" / "v30"
URL = "http://127.0.0.1:8776/"
TARGETS = {
    "1920": (1920, 1080, CHROME),
    "1440": (1440, 900, CHROME),
    "1280": (1280, 800, CHROME),
    "edge1440": (1440, 900, EDGE),
}
ROOMS = ("lab", "courtyard", "notes", "about")


class Browser(CDPSession):
    def __init__(self, width, height, executable):
        self.profile = tempfile.TemporaryDirectory(prefix="rizet-v30-", ignore_cleanup_errors=True)
        self.w, self.h = width, height
        self.seq = 0
        self.errors = []
        self.not_found = set()
        self.requests = set()
        self.proc = subprocess.Popen(
            [
                executable, "--headless=new", "--remote-debugging-port=0",
                "--remote-allow-origins=*", "--no-first-run", "--no-default-browser-check",
                "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader",
                "--use-angle=" + os.environ.get("RIZET_ANGLE", "d3d11"),
                "--disable-renderer-backgrounding", "--disable-background-timer-throttling",
                f"--window-size={width},{height}", f"--user-data-dir={self.profile.name}",
                "about:blank",
            ],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        self.ws = None
        try:
            port_file = Path(self.profile.name) / "DevToolsActivePort"
            for _ in range(180):
                if port_file.is_file():
                    lines = port_file.read_text(encoding="utf-8").splitlines()
                    if lines and lines[0].isdigit():
                        break
                if self.proc.poll() not in (None, 0):
                    raise RuntimeError(f"{executable} exited with code {self.proc.returncode}")
                time.sleep(0.1)
            else:
                raise RuntimeError(f"{executable} did not expose CDP")
            with urllib.request.urlopen(f"http://127.0.0.1:{lines[0]}/json/list", timeout=10) as response:
                page = next(tab for tab in json.load(response) if tab["type"] == "page")
            self.ws = websocket.create_connection(page["webSocketDebuggerUrl"], timeout=45, suppress_origin=True)
            for domain in ("Page", "Runtime", "Network", "Log"):
                self.call(domain + ".enable")
            self.set_viewport(width, height)
        except Exception:
            self.close()
            raise

    def call(self, method, params=None):
        self.seq += 1
        request_id = self.seq
        self.ws.send(json.dumps({"id": request_id, "method": method, "params": params or {}}))
        while True:
            message = json.loads(self.ws.recv())
            event = message.get("method")
            payload = message.get("params", {})
            if event == "Runtime.exceptionThrown":
                details = payload["exceptionDetails"]
                self.errors.append(("exception", details.get("exception", {}).get("description", details.get("text"))))
            elif event == "Runtime.consoleAPICalled" and payload["type"] == "error":
                detail = " ".join(str(arg.get("value", arg.get("description", ""))) for arg in payload["args"])
                self.errors.append(("console.error", detail[:500]))
            elif event == "Log.entryAdded" and payload["entry"]["level"] == "error":
                self.errors.append(("browser.error", payload["entry"]["text"]))
            elif event == "Network.responseReceived":
                response = payload["response"]
                self.requests.add(response["url"])
                if response["status"] == 404:
                    self.not_found.add(response["url"])
            if message.get("id") == request_id:
                if "error" in message:
                    raise RuntimeError(f"CDP {method}: {message['error']}")
                return message.get("result", {})

    def close(self):
        if self.ws is not None:
            try:
                self.ws.settimeout(5)
                self.ws.send(json.dumps({"id": self.seq + 1, "method": "Browser.close"}))
                while self.ws.recv():
                    pass
                self.proc.wait(timeout=5)
            except (OSError, websocket.WebSocketException, subprocess.TimeoutExpired):
                pass
            self.ws.close()
        if self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=8)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait()
        self.profile.cleanup()

    def navigate(self, reduced=False):
        preference = "reduce" if reduced else "no-preference"
        self.call("Emulation.setEmulatedMedia", {"features": [{"name": "prefers-reduced-motion", "value": preference}]})
        started = time.monotonic()
        result = self.call("Page.navigate", {"url": URL})
        assert not result.get("errorText"), result
        self.wait(lambda: self.ev("Boolean(window.__rizetQA?.state().ready)"), timeout=45)
        self.ev("document.fonts.ready.then(() => true)")
        self.wait_js("Number(getComputedStyle(document.querySelector('#loader')).opacity) < 0.015")
        return round((time.monotonic() - started) * 1000)

    def screenshot(self, target, name):
        folder = OUT / target
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / (name + ".png")
        path.write_bytes(self.shot_bytes("png"))
        print(f"  {target}/{path.name}", flush=True)

    def move(self, x, y):
        self.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x, "y": y})

    def escape(self):
        event = {"key": "Escape", "code": "Escape", "windowsVirtualKeyCode": 27}
        self.call("Input.dispatchKeyEvent", {"type": "rawKeyDown", **event})
        self.call("Input.dispatchKeyEvent", {"type": "keyUp", **event})

    def press(self, selector):
        point = self.center(selector)
        self.click(*point)

    def center(self, selector):
        rect = self.ev(f"document.querySelector({json.dumps(selector)})?.getBoundingClientRect().toJSON()")
        assert rect and rect["width"] > 0 and rect["height"] > 0, selector
        return rect["x"] + rect["width"] / 2, rect["y"] + rect["height"] / 2

    def fps(self):
        return self.ev("""new Promise(resolve => {
          requestAnimationFrame(start => {
            let frames = 0, last = start, max = 0;
            function step(now) {
              frames++;
              max = Math.max(max, now - last);
              last = now;
              if (now - start < 1200) requestAnimationFrame(step);
              else resolve({ fps: +(frames * 1000 / (now - start)).toFixed(1), frames, maxFrameMs: +max.toFixed(1) });
            }
            requestAnimationFrame(step);
          });
        })""")

    def wait_js(self, expression, timeout=8):
        self.wait(lambda: self.ev(expression), timeout=timeout)

    def wait_room(self, room):
        self.wait_js(f"""(() => {{
          const s = __rizetQA.state();
          return s.mode === 'room' && s.room === '{room}' && !s.transitioning && !s.paperTransitionActive;
        }})()""")


def at_foyer(s):
    s.wait_js("(() => {const c=__rizetQA.state().heroCollage; return c.visible && c.animatedSplit < 0.01 && c.reveal === 1;})()",
              timeout=16)


def enter_door(s):
    s.wait_js("Boolean(__rizetQA.projectEntranceDoor())")
    point = s.ev("__rizetQA.projectEntranceDoor()")
    s.move(point["x"], point["y"])
    s.wait_js("__rizetQA.state().entranceDoorHovered && document.querySelector('#view').style.cursor === 'pointer'")
    s.click(point["x"], point["y"])


def enter_foyer_again(s):
    s.press("#spacesBtn")
    s.wait_js("document.querySelector('.spaces-paper').getAnimations().every(a => a.playState === 'finished')")
    s.press(".spaces-paper-actions [data-waypoint=entrance]")
    at_foyer(s)


def hero_geometry(s):
    return s.ev("""(() => {
      const q = sel => document.querySelector(sel);
      const box = sel => q(sel).getBoundingClientRect();
      const paper = box('.collage-title'), list = box('.collage-list');
      const nav = box('#island'), top = box('.topbar'), text = box('.collage-positioning');
      const letter = document.createRange();
      letter.selectNodeContents(q('.collage-title h1 span:last-child'));
      const name = letter.getBoundingClientRect();
      const buttonBoxes = [...document.querySelectorAll('.collage-list button')].map(b => b.getBoundingClientRect());
      return {
        leftPaper: [paper.x / innerWidth, paper.y / innerHeight, paper.width / innerWidth, paper.height / innerHeight],
        rightPaper: [list.x / innerWidth, list.y / innerHeight, list.width / innerWidth, list.height / innerHeight],
        host: [box('.collage-host').x / innerWidth, box('.collage-host').y / innerHeight],
        noTextClip: text.right < paper.right && name.right < paper.right
          && buttonBoxes.every(b => b.left >= list.left && b.right <= list.right && b.bottom < nav.top),
        navigationClear: top.bottom < paper.top && top.bottom < box('.collage-speech').top && list.bottom < nav.top,
        components: [...document.querySelectorAll('.collage-list button')].map(b => b.textContent),
      };
    })()""")


def observe_flight(s, folder):
    s.call("Runtime.evaluate", {"expression": """window.v30Flight=[];
      function v30Sample() {
        const s=__rizetQA.state();
        if (s.entranceFlight !== null) v30Flight.push([s.entranceFlight,...s.camera,s.entranceDoors.angleDeg,...s.entranceDoors.tipZ]);
        if (s.mode === 'overview' || s.entranceFlight !== null) requestAnimationFrame(v30Sample);
      }
      requestAnimationFrame(v30Sample)"""})
    enter_door(s)
    s.wait_js("__rizetQA.state().entranceFlight >= 0.48")
    s.screenshot(folder, "02-door-flyin-mid")
    s.wait_js("__rizetQA.state().heroCollage.reveal > 0 && __rizetQA.state().heroCollage.reveal < 0.85")
    at_foyer(s)
    trace = s.ev("v30Flight")
    assert len(trace) >= 20, trace
    midpoint = min(trace, key=lambda k: abs(k[0] - 0.52))
    assert math.dist(midpoint[1:4], (0, 1.72, 3.95)) < 0.18, midpoint
    assert all(z > 0.2 or y > 4.5 for t, x, y, z, *_ in trace if t < 0.52), trace
    assert all(abs(x) < 0.01 and 1.60 < y < 1.73 for t, x, y, z, *_ in trace if t > 0.52), trace
    assert all(angle >= 76 for _, _, _, z, angle, *_ in trace if -0.95 <= z <= -0.49), trace
    assert trace[0][4] == 0 and trace[-1][4] == 78
    assert all(max(left_z, right_z) < -0.76 for _, _, _, _, angle, left_z, right_z in trace if angle >= 3)
    assert max(trace[-1][-2:]) < -1.9, trace[-1]
    return {"frames": len(trace), "midpoint": midpoint, "trace": trace}


def max_yaw(s):
    x, _, z = s.state()["direction"]
    return abs(math.degrees(math.atan2(x, -z)))


def corridor(s, folder):
    s.wheel(205)
    s.wait_js("__rizetQA.state().heroCollage.splitAmount > 0.35")
    s.screenshot(folder, "04-hero-unfold-mid")
    s.wheel(-205)
    at_foyer(s)
    s.wheel(430)
    s.wait_js("!__rizetQA.state().heroCollage.visible")
    sampled = []
    for x in (4, s.w - 4, s.w * 0.2, s.w * 0.8, s.w / 2):
        s.move(x, s.h * 0.56)
        time.sleep(0.66)
        sampled.append(max_yaw(s))
    assert max(sampled) <= 4.0, sampled

    s.wheel(342)
    s.wait_js("__rizetQA.state().doorFocus.roomId === 'lab' && __rizetQA.state().doorFocus.doorAngleDeg > 4")
    time.sleep(0.9)
    glance = max_yaw(s)
    assert glance <= 11, glance
    point = s.ev("__rizetQA.projectDoor('lab')")
    assert point, s.state()["doorFocus"]
    s.move(point["x"], point["y"])
    try:
        s.wait_js("__rizetQA.state().doorFocus.doorAngleDeg >= 8.5", timeout=2.5)
    except AssertionError:
        print("door hover", point, s.state()["hoveredDoor"], s.state()["doorFocus"],
              s.ev(f"document.elementFromPoint({point['x']},{point['y']})?.outerHTML.slice(0,130)"), flush=True)
        raise
    door = s.state()["doorFocus"]
    hover, handle = door["doorAngleDeg"], door["handleAngleDeg"]
    assert 8.5 <= hover <= 9.25 and 5.6 <= handle <= 6.2, (hover, handle)
    s.screenshot(folder, "05-corridor-clear")

    s.wheel(680)
    s.wait_js("__rizetQA.state().foyerPassedOnce")
    s.wheel(-550)
    s.wait_js("Math.abs(__rizetQA.state().p-__rizetQA.state().targetP) < 0.003")
    assert not s.state()["heroCollage"]["visible"]
    return {"yawMaxDeg": round(max(sampled), 3), "glanceDeg": round(glance, 3), "hoverAngleDeg": hover, "handleAngleDeg": round(handle, 3)}


def map_to_about(s, folder):
    s.press("#spacesBtn")
    s.wait_js("document.querySelector('.spaces-paper').getAnimations().every(a => a.playState === 'finished')")
    s.wait_js("document.querySelector('#spacesPositionPin').complete")
    s.screenshot(folder, "06-spaces-map-default")
    pin = s.ev("document.querySelector('#spacesPositionPin').style.top")
    selector = ".spaces-map-room[data-room=about]"
    s.move(*s.center(selector))
    s.wait_js("getComputedStyle(document.querySelector('[data-room=about] .spaces-vignette-color')).clipPath === 'inset(0px)'")
    s.press(selector)
    s.wait_js("document.querySelector('#spacesCutawayImg').naturalWidth > 0")
    time.sleep(0.36)
    s.screenshot(folder, "07-spaces-map-hover-cutaway")
    s.press("#spacesEnterBtn")
    s.wait_js("__rizetQA.state().paperTransitionActive")
    s.wait_room("about")
    assert "about-archive" in s.state()["activeExhibits"]
    s.screenshot(folder, "08-about-v30-portrait")
    s.press("#spacesBtn")
    s.wait_js("document.querySelector('[data-room=about].spaces-map-room').getAttribute('aria-current') === 'location'")
    assert s.ev("document.querySelector('#spacesPositionPin').style.top") == "22%"
    s.escape()
    s.wait_js("!__rizetQA.state().spacesOpen")
    return pin


def reader_regression(s):
    s.ev("__rizetQA.setCourtyardGuideStop(1)")
    s.wait_js("!__rizetQA.state().transitioning && __rizetQA.state().courtyardGuide?.index === 1")
    cam = s.state()["camera"]
    point = s.ev("__rizetQA.projectExhibit('essay-chat-to-workbench')")
    assert point
    s.move(point["x"], point["y"])
    s.click(point["x"], point["y"])
    s.wait_js("__rizetQA.state().reading && __rizetQA.state().activeReaderContentId === 'essay-chat-to-workbench'")
    s.wait_js("__rizetQA.state().sharedTransitionActive", timeout=2)
    s.wait_js("!__rizetQA.state().sharedTransitionActive")
    s.press("#readerClose")
    s.wait_js("__rizetQA.state().reverseSharedPlayed >= 1")
    s.wait_js("!__rizetQA.state().sharedTransitionActive && !__rizetQA.state().reading")
    drift = math.dist(cam, s.state()["camera"])
    assert drift < 0.08, drift
    return round(drift, 4)


def nihao_regression(s):
    assert s.ev("""(() => {
      const store = window.RIZET_STORE;
      window.ARTICLES ??= {};
      window.ARTICLES['qa-v30-nihao'] = '<h2>富文本</h2><p>图片灯箱</p>'
        + '<img src="assets/actape-windows-preview.png" alt="Actape 实拍">'
        + '<img src="assets/doors/v29-notes.jpg" alt="Notes 门图">';
      store.registerContent({
        id: 'qa-v30-nihao', roomId: 'notes', type: 'essay', order: 20, title: '富文本长文',
        summary: '测试 nihao 内容注册与灯箱', cover: '', coverText: '富文本'
      });
      return store.resolveCover(store.getContent('qa-v30-nihao')).startsWith('data:image/svg+xml');
    })()""")
    s.ev("__rizetQA.openReader({contentId:'qa-v30-nihao', collectionId:'notes', entryContext:'notes'})")
    s.wait_js("document.querySelectorAll('.article-rich-html img').length === 2")
    s.wait_js("document.querySelector('.article-rich-html img').naturalWidth > 0")
    s.ev("document.querySelector('.article-rich-html img').scrollIntoView({block:'center', behavior:'instant'})")
    s.wait_js("""(() => {
      const image = document.querySelector('.article-rich-html img');
      const {x,y,width,height} = image.getBoundingClientRect();
      return document.elementFromPoint(x+width/2,y+height/2) === image;
    })()""")
    s.press(".article-rich-html img")
    s.wait_js("__rizetQA.state().lightboxOpen")
    s.escape()
    s.wait_js("!__rizetQA.state().lightboxOpen")
    s.ev("__rizetQA.closeReader(true)")
    s.wait_js("!__rizetQA.state().reading")


def regressions(s):
    s.press("#home")
    s.wait_js("__rizetQA.state().mode === 'overview' && !__rizetQA.state().transitioning")
    s.ev("__rizetQA.setNavMode('explore', false)")
    assert s.ev("document.querySelector('#heroPrimaryAction').textContent") == "推门自由探索"
    s.ev("__rizetQA.setNavMode('guided', false)")
    s.press("#heroPrimaryAction")
    at_foyer(s)
    s.press("#modeExplore")
    s.wait_js("__rizetQA.state().mode === 'explore' && !__rizetQA.state().heroCollage.visible")
    if s.ev("Boolean(document.pointerLockElement)"):
        s.escape()
        s.wait_js("!document.pointerLockElement")
    s.press("#modeGuided")
    s.wait_js("__rizetQA.state().mode === 'guided' && !__rizetQA.state().transitioning")
    entered = []
    drift = None
    for room in ROOMS:
        enter_foyer_again(s)
        s.press(f"#heroCollageStage [data-room={room}]")
        s.wait_js("__rizetQA.state().paperTransitionActive")
        s.wait_room(room)
        entered.append(room)
        if room == "courtyard":
            drift = reader_regression(s)
        if room == "notes":
            nihao_regression(s)
    s.press("#spacesBtn")
    s.wait_js("document.querySelector('.spaces-paper').getAnimations().every(a => a.playState === 'finished')")
    s.press(".spaces-paper-actions [data-waypoint=overview]")
    s.wait_js("__rizetQA.state().mode === 'overview' && !__rizetQA.state().transitioning")
    return {"heroDestinations": entered, "sharedRestoreDriftM": drift, "nihaoLightbox": True, "modeSwitch": True}


def reduced_regression(s):
    s.navigate(reduced=True)
    assert s.ev("matchMedia('(prefers-reduced-motion: reduce)').matches")
    s.press("#heroPrimaryAction")
    at_foyer(s)
    assert s.state()["heroCollage"]["reveal"] == 1
    assert s.ev("getComputedStyle(document.querySelector('.collage-title')).transform") == "none"
    s.press("#heroCollageStage [data-room=about]")
    s.wait_js("__rizetQA.state().paperTransitionActive")
    assert s.ev("document.querySelector('#paperTransition').getAnimations()[0]?.effect.getTiming().duration") == 125
    s.wait_room("about")
    return {"directPaint": True, "paperFadeMs": 250}


def run_matrix(folder):
    s = Browser(*TARGETS[folder])
    result = {"viewport": [s.w, s.h], "fps": {}}
    try:
        result["readyMs"] = s.navigate()
        result["bootMs"] = s.state()["bootMs"]
        result["warmupMs"] = s.state()["warmupMs"]
        result["browserVersion"] = s.call("Browser.getVersion")["product"]
        result["gpuRenderer"] = s.ev("""(() => {
          const canvas = document.querySelector('#view');
          const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
          const extension = gl.getExtension('WEBGL_debug_renderer_info');
          return extension ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
        })()""")
        assert s.state()["entranceDoors"]["visible"]
        assert s.ev("document.querySelector('#heroPrimaryAction').textContent") == "推门步入工坊"
        assert s.ev("document.querySelector('#overviewHero .hero-sub').textContent") == "AI 产品实践 · 产品判断 · 经营思考"
        s.screenshot(folder, "01-overview")
        result["fps"]["overview"] = s.fps()
        result["flight"] = observe_flight(s, folder)
        state = s.state()
        assert math.dist(state["camera"], (0, 1.62, -1.55)) < 0.003, state["camera"]
        assert math.dist(state["direction"], (0, 0, -1)) < 0.003, state["direction"]
        assert not state["wallSignage"]["visible"]
        assert not any(url.endswith("host-3d.glb") for url in s.requests)
        result["geometry"] = hero_geometry(s)
        assert result["geometry"]["noTextClip"] and result["geometry"]["navigationClear"], result["geometry"]
        s.screenshot(folder, f"03-hero-collage-{folder}")
        result["fps"]["hero"] = s.fps()
        result["corridor"] = corridor(s, folder)
        result["fps"]["corridor"] = s.fps()
        result["mapPinTop"] = map_to_about(s, folder)
        result["fps"]["about"] = s.fps()
        result["regression"] = regressions(s)
        result["reducedMotion"] = reduced_regression(s)
        assert all(value["fps"] >= 50 for value in result["fps"].values()), result["fps"]
        assert not s.errors and not s.not_found, (s.errors, sorted(s.not_found))
    finally:
        result["errors"] = s.errors
        result["asset404"] = sorted(s.not_found)
        (OUT / f"{folder}-metrics.json").write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
        s.close()
    print(f"PASS {folder} {result['fps']}", flush=True)


def record():
    s = Browser(1280, 720, CHROME)
    mp4 = OUT / "rizet-spatial-3.0-walkthrough.mp4"
    encoder = os.environ.get("RIZET_FFMPEG", FFMPEG)
    with tempfile.TemporaryDirectory(prefix="rizet-v30-video-") as temp:
        frames = Path(temp)
        listing = []
        start = time.monotonic()

        def capture(seconds):
            deadline = time.monotonic() + seconds
            while time.monotonic() < deadline:
                moment = time.monotonic() - start
                frame = frames / f"{len(listing):04d}.jpg"
                frame.write_bytes(s.shot_bytes("jpeg", 88))
                listing.append((moment, frame.name))

        try:
            s.navigate()
            capture(0.8)
            enter_door(s)
            capture(4.0)
            s.wheel(205)
            capture(0.8)
            s.wheel(-205)
            capture(0.9)
            s.wheel(430)
            capture(1.05)
            s.wheel(342)
            capture(0.95)
            point = s.ev("__rizetQA.projectDoor('lab')")
            assert point
            s.move(point["x"], point["y"])
            capture(0.9)
            s.press("#spacesBtn")
            capture(0.8)
            selector = ".spaces-map-room[data-room=about]"
            s.move(*s.center(selector))
            capture(0.72)
            s.press(selector)
            capture(0.95)
            s.press("#spacesEnterBtn")
            capture(2.0)
            s.wait_room("about")
            assert not s.errors and not s.not_found, (s.errors, sorted(s.not_found))
        finally:
            s.close()

        manifest = frames / "frames.txt"
        durations = (min(0.4, b[0] - a[0]) for a, b in zip(listing, listing[1:]))
        manifest.write_text("".join(f"file '{name}'\nduration {dt:.4f}\n"
                                    for (_, name), dt in zip(listing, durations))
                            + f"file '{listing[-1][1]}'\n", encoding="ascii")
        subprocess.run(
            [encoder, "-hide_banner", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0",
             "-i", str(manifest), "-r", "30", "-c:v", "libx264", "-crf", "20",
             "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(mp4)],
            check=True,
        )
    print(f"VIDEO {mp4} ({mp4.stat().st_size} bytes)", flush=True)


def render_about_cutaway():
    s = Browser(800, 600, CHROME)
    try:
        s.navigate()
        s.ev("""(() => {
          for (const element of document.querySelectorAll('body > *:not(#view)')) element.style.display = 'none';
          __rizetQA.setCustomCutawayView([2.4, 8.2, -22.6], [-4.8, 1.0, -28.0], 36);
        })()""")
        time.sleep(0.3)
        cutaway = ROOT / "assets" / "spaces" / "cutaway-about.png"
        cutaway.write_bytes(s.shot_bytes("png"))
        assert not s.errors and not s.not_found, (s.errors, sorted(s.not_found))
        print(f"CUTAWAY {cutaway}", flush=True)
    finally:
        s.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", choices=TARGETS, action="append")
    parser.add_argument("--cutaway-only", action="store_true")
    parser.add_argument("--video-only", action="store_true")
    parser.add_argument("--no-video", action="store_true")
    options = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if options.cutaway_only:
        render_about_cutaway()
        return
    if not options.video_only:
        for target in options.target or TARGETS:
            run_matrix(target)
    if not options.no_video:
        record()


if __name__ == "__main__":
    main()
