"""Run the 3.3.3 desktop matrix, cold-load checks and H.264 walkthrough."""
import argparse
import functools
import json
import math
import mimetypes
import os
import struct
import subprocess
import tempfile
import threading
import time
from contextlib import contextmanager
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

import qa_v30_full as runtime
from qa_v30_full import Browser, CHROME, EDGE, FFMPEG, hero_geometry
from qa_v31_full import Screencast, gpu_name, open_map, state_is
from qa_v32_full import pause_door, sample_frames

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "qa/v33/3.3.3"
TARGETS = {
    "chrome-1920": (1920, 1080, CHROME),
    "chrome-1440": (1440, 900, CHROME),
    "chrome-1280": (1280, 720, CHROME),
    "edge-1440": (1440, 900, EDGE),
}
DOORS = {"lab": -10, "courtyard": -16, "notes": -22, "about": -28}
BASELINE = "303c389"
POLISH_BASE = "498f544"
WRITING_STOPS = (
    ("essay-chat-to-workbench",),
    ("essay-agent-trust", "research-vibe-coding"),
    ("thought-04", "thought-05", "thought-06"),
    ("thought-01", "thought-02", "thought-03"),
)


@contextmanager
def serve(baseline=False):
    files = ("index.html", "style.css", "app.js", "hero-collage.js", "interaction.js", "explore.js", "spaces-map.js")
    snapshots = {
        "/" + name: subprocess.check_output(["git", "show", f"{BASELINE}:{name}"], cwd=ROOT)
        for name in files
    } if baseline else {}

    class Handler(SimpleHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_GET(self):
            path = urlsplit(self.path).path
            path = "/index.html" if path == "/" else path
            if path not in snapshots:
                return super().do_GET()
            body = snapshots[path]
            self.send_response(200)
            self.send_header("Content-Type", mimetypes.guess_type(path)[0])
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    class PreviewServer(ThreadingHTTPServer):
        request_queue_size = 32

    httpd = PreviewServer(("127.0.0.1", 0), functools.partial(Handler, directory=str(ROOT)))
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    previous = runtime.URL
    runtime.URL = f"http://127.0.0.1:{httpd.server_port}/"
    try:
        yield
    finally:
        runtime.URL = previous
        httpd.shutdown()
        httpd.server_close()
        thread.join()


def save_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def glb_model(path):
    with (ROOT / path).open("rb") as stream:
        header = stream.read(20)
        assert header[:4] == b"glTF", path
        return json.loads(stream.read(struct.unpack_from("<I", header, 12)[0]))


def verify_shipping_assets():
    changed = subprocess.check_output(["git", "diff", "--name-only", BASELINE], cwd=ROOT, encoding="utf-8")
    historical = [path for path in changed.splitlines() if path.endswith((".blend", ".glb")) and "v33" not in path]
    assert not historical, historical
    changed = subprocess.check_output(["git", "diff", "--name-only", POLISH_BASE], cwd=ROOT, encoding="utf-8")
    untracked = subprocess.check_output(["git", "ls-files", "--others", "--exclude-standard"], cwd=ROOT, encoding="utf-8")
    allowed = {
        "app.js", "content.js", "hero-collage.js", "style.css", "index.html", "sound-foley.js",
        "scripts/qa_v33_full.py", "scripts/qa_regression_lock.py",
        "docs/design-v33/QA-REPORT-3.3.md", "docs/design-v33/RELEASE-NOTES-3.3.md",
        "assets/avatar-v33/host-v33-blink.png", "assets/rooms-v33/about-portrait-v33.png",
        "assets/rooms-v33/about-story-plate.webp", "assets/rooms-v33/about-capability-plate.webp",
        "assets/rooms-v33/about-contact-letter.webp", "scenes/about/about-v33.glb",
    }
    supplied_brief = "docs/design-v33/CODEX-POLISH-PLAN-3.3.3.md"
    outside_scope = (set(changed.splitlines()) | (set(untracked.splitlines()) - {supplied_brief})) - allowed
    assert not outside_scope, sorted(outside_scope)
    about = glb_model("scenes/about/about-v33.glb")
    assert [image.get("uri") for image in about["images"][:4]] == [
        "../../assets/rooms-v33/about-story-plate.webp", "../../assets/rooms-v33/about-portrait-v33.png",
        "../../assets/rooms-v33/about-capability-plate.webp", "../../assets/rooms-v33/about-contact-letter.webp",
    ]
    for room in ("courtyard", "notes"):
        model = glb_model(f"scenes/doors/door_{room}_v33.glb")
        images = [image["name"] for image in model["images"]]
        assert f"v332-{room}" in images and f"v29-{room}" not in images, images
    floor = glb_model("scenes/corridor/floor-v33.glb")
    metadata = [floor["accessors"][prim["attributes"]["POSITION"]]
                for mesh in floor["meshes"] for prim in mesh["primitives"]]
    assert max(accessor["max"][0] for accessor in metadata) < 14.34


def capture(browser, folder, name):
    path = folder / (name + ".jpg")
    data = browser.shot_bytes("jpeg", quality=96)
    temporary = path.with_suffix(".jpg.tmp")
    try:
        for attempt in range(3):
            try:
                temporary.write_bytes(data)
                temporary.replace(path)
                break
            except OSError:
                if attempt == 2:
                    raise
                time.sleep(.1 * (attempt + 1))
    finally:
        temporary.unlink(missing_ok=True)
    return path


def transfer(browser):
    return browser.ev("""[...performance.getEntriesByType('navigation'), ...performance.getEntriesByType('resource')]
        .filter(entry => entry.name.startsWith(location.origin) && entry.transferSize)
        .map(({name, transferSize, encodedBodySize}) =>
          ({path: new URL(name).pathname + new URL(name).search, transferSize, encodedBodySize}))
        .sort((a, b) => b.transferSize - a.transferSize)""")


def first_view(browser, folder):
    started = time.monotonic()
    browser.call("Page.navigate", {"url": runtime.URL})
    browser.wait_js("""(() => {
      const value = +document.querySelector('#loaderProgress')?.getAttribute('aria-valuenow');
      return value >= 35 && value <= 94;
    })()""", timeout=12)
    preload = int(browser.ev("document.querySelector('#loaderProgress').getAttribute('aria-valuenow')"))
    time.sleep(.13)
    capture(browser, folder, "01-preload-drawing")
    browser.wait_js("""window.__rizetQA?.state().ready &&
      document.querySelector('#loader').classList.contains('is-tearing') &&
      document.querySelector('#loaderProgress').getAttribute('aria-valuenow') === '100'""", timeout=20)
    time.sleep(.24)
    capture(browser, folder, "02-midline-tear")
    browser.wait_js("Number(getComputedStyle(document.querySelector('#loader')).opacity) < .015")
    assets = transfer(browser)
    view = {
        "loaderSamplePercent": preload,
        "bootMs": browser.state()["bootMs"],
        "warmupMs": browser.state()["warmupMs"],
        "firstVisibleMs": round((time.monotonic() - started) * 1000),
        "firstScreenTransferBytes": sum(asset["transferSize"] for asset in assets),
        "firstScreenEncodedBytes": sum(asset["encodedBodySize"] for asset in assets),
        "firstScreenAssets": assets,
    }
    assert view["firstScreenTransferBytes"] <= 45_000_000, view["firstScreenTransferBytes"]
    assert browser.ev("__rizetQA.calloutsAudit()") == {
        "count": 4, "textOverlaps": 0, "heroOverlaps": 0, "lineCrossings": 0,
    }
    browser.wait_js("__rizetQA.state().entranceDoors.angleDeg === 24")
    assert browser.ev("""[...document.querySelectorAll('script[src], link[href]:not([rel=icon]), img[src]')]
      .map(el => el.getAttribute('src') || el.getAttribute('href'))
      .filter(url => url?.includes('?v=')).every(url => url.endsWith('?v=333'))""")
    view["overviewNames"] = assert_current_names(browser, "#overviewCallouts", "02 / THINKING", "思考庭院",
                                                 "03 / RESEARCH", "产品研究室")
    assert browser.ev("""getComputedStyle(document.querySelector('.overview-sunlight')).mixBlendMode === 'soft-light'""")
    capture(browser, folder, "03-overview")
    browser.move(browser.w * .74, browser.h * .47)
    time.sleep(.24)
    capture(browser, folder, "04-overview-parallax")
    return view


def assert_current_names(browser, selector, *expected):
    copy = browser.ev(f"document.querySelector({json.dumps(selector)}).textContent.replace(/\\s+/g, ' ').trim()")
    assert all(name in copy for name in expected), copy
    assert not any(name in copy for name in ("Writing", "Notes", "WRITING", "NOTES", "产品拆解室", "学习与记录")), copy
    return copy


def visit_stop(browser, room, index):
    if index:
        selector = f".courtyard-guide-dot[data-room-stop='{index}']"
        browser.wait_js(f"document.querySelector({json.dumps(selector)})?.offsetWidth > 0")
        browser.press(selector)
    browser.wait_js(f"""__rizetQA.state().room === '{room}' &&
      !__rizetQA.state().transitioning && __rizetQA.state().roomGuide.index === {index}""")


def hover(browser, candidates, required=True):
    for entry in candidates:
        content, mesh = entry if isinstance(entry, tuple) else (entry, "")
        point = browser.ev(f"__rizetQA.projectExhibit({json.dumps(content)}, {json.dumps(mesh)})")
        if point:
            browser.move(point["x"], point["y"])
            time.sleep(.31)
            if browser.state()["hoveredExhibit"] == content:
                return content
    if required:
        raise AssertionError(f"Could not hover {candidates} from {browser.state()['camera']}")
    return None


def centered_card(browser, room):
    pause_door(browser, room)
    time.sleep(.24)
    state = browser.state()["doorFocus"]
    rect = state["previewRect"]
    center = rect["left"] + rect["width"] / 2
    assert abs(center - browser.w / 2) < browser.w * .05, state
    assert rect["bottom"] < browser.h * .92 and state["doorAngleDeg"] >= 34, state
    assert not any(door["cardVisible"] for door in browser.state()["doors"])
    return rect


def corridor_cards(browser, folder):
    target = "__rizetQA.state().doors.find(d => d.id === 'lab' && d.z === -10)"
    # Finish the one-time foyer before inspecting the Lab from its full reveal range.
    browser.ev("__rizetQA.setGuidedZ(-10.1)")
    browser.wait_js("__rizetQA.state().foyerPassedOnce")
    browser.ev("__rizetQA.setGuidedZ(-5.15)")
    time.sleep(.28)
    assert browser.ev(f"!{target}.cardVisible")
    capture(browser, folder, "08a-corridor-doors-far")
    browser.ev("__rizetQA.setGuidedZ(-5.20)")
    browser.wait_js(f"{target}.cardReveal > .16 && {target}.cardReveal < .82")
    capture(browser, folder, "08b-corridor-card-wash")
    browser.wait_js(f"{target}.cardReveal === 1")
    assert 1.46 <= browser.ev(f"{target}.cardHeight") <= 1.52
    capture(browser, folder, "08c-corridor-card-warm")
    browser.ev("__rizetQA.setGuidedZ(-5.70)")
    browser.wait_js(f"{target}.cardReveal === 1 && {target}.cardTime > 1.45")
    capture(browser, folder, "08d-corridor-card-warm-peak")
    browser.ev("__rizetQA.setGuidedZ(-10)")
    browser.wait_js(f"!{target}.cardVisible && {target}.cardReveal === 0 && {target}.angle < 3")
    capture(browser, folder, "08e-corridor-parallel-closed")


def lab_door_from_inside(browser, folder):
    assert not any(door["cardVisible"] for door in browser.state()["doors"])
    browser.ev("__rizetQA.setInspectionCamera([-4.66,1.65,-11.02],[-2.00,1.43,-9.79],56)")
    try:
        capture(browser, folder, "10a-lab-inside-clean-door")
    finally:
        browser.ev("__rizetQA.releaseInspectionCamera()")
    browser.wait_js("__rizetQA.state().doors.some(d => d.id === 'lab' && d.z === -10 && d.deg === 0)")
    browser.wait_js("document.querySelector('#roomWelcome').hidden")
    browser.ev("__rizetQA.setInspectionCamera([-4.66,1.65,-11.02],[-2.00,1.43,-9.79],56)")
    try:
        capture(browser, folder, "10b-lab-inside-closed-door")
    finally:
        browser.ev("__rizetQA.releaseInspectionCamera()")
    browser.ev("__rizetQA.setNavMode('explore', true, {requestLock:false})")
    browser.wait_js("__rizetQA.state().explore.zoneId === 'lab'")
    assert not any(door["cardVisible"] for door in browser.state()["doors"])
    browser.ev("__rizetQA.setNavMode('guided', true)")
    browser.wait_room("lab")


def writing_wheel(browser, delta=230):
    browser.call("Input.dispatchMouseEvent", {"type": "mouseWheel", "x": browser.w * .51,
                 "y": browser.h * .20, "deltaX": 0, "deltaY": delta})


def arm_room_exit(browser, room, direction=1):
    copy = "继续下滑返回长廊" if direction > 0 else "继续上滑返回长廊"
    writing_wheel(browser, direction * 230)
    browser.wait_js(f"document.querySelector('.room-wheel-label').textContent === '{copy}'")
    time.sleep(.19)
    writing_wheel(browser, direction * 230)
    state = browser.state()
    assert state["room"] == room and not state["transitioning"], state


def sample_thinking_exit(browser, folder):
    arm_room_exit(browser, "courtyard")
    time.sleep(.24)
    if folder:
        capture(browser, folder, "18b-thinking-return-buffer")
    time.sleep(.25)
    browser.ev("""window.__exitFrames = new Promise(resolve => {
      const frames = [];
      let started = false;
      function sample(now) {
        const state = __rizetQA.state();
        if (state.activeDoorTarget?.leaving) started = true;
        if (started) frames.push([now, state.camera, state.direction]);
        if (started && !state.transitioning) resolve(frames);
        else requestAnimationFrame(sample);
      }
      requestAnimationFrame(sample);
    }); true""")
    writing_wheel(browser)
    browser.wait_js("Boolean(__rizetQA.state().activeDoorTarget?.leaving)")
    if folder:
        browser.wait_js("__rizetQA.state().camera[0] < 2.85")
        capture(browser, folder, "18c-thinking-return-arch")
    frames = browser.ev("window.__exitFrames")
    state_is(browser, "guided")
    assert len(frames) >= 55, len(frames)
    duration = (frames[-1][0] - frames[0][0]) / 1000
    wall_z = [pos[2] for _, pos, _ in frames if 1.97 <= pos[0] <= 2.46]
    assert wall_z and all(-16.79 < z < -15.22 for z in wall_z), wall_z
    frame_turns = [
        math.degrees(math.acos(min(1, max(-1, sum(a * b for a, b in zip(prev[2], nxt[2]))))))
        for prev, nxt in zip(frames, frames[1:])
    ]
    assert 1.34 <= duration <= 1.56 and max(frame_turns) < 5.5, (duration, max(frame_turns))
    after = browser.state()["camera"]
    time.sleep(.20)
    assert abs(browser.state()["camera"][2] - after[2]) < .02
    return {"durationS": duration, "frames": len(frames), "archZ": wall_z, "peakFrameTurnDeg": max(frame_turns)}


def writing_circuit(browser, folder, frame_samples=None):
    browser.wait_js("document.querySelector('#roomWelcome').hidden")
    confirmed = []
    for index, exhibits in enumerate(WRITING_STOPS):
        if index:
            writing_wheel(browser)
            browser.wait_js(f"__rizetQA.state().roomGuide.index === {index} && !__rizetQA.state().transitioning")
        browser.move(browser.w * .50, browser.h * .12)
        time.sleep(.35)
        capture(browser, folder, f"17-writing-stop-{index + 1}")
        if index == 0 and frame_samples is not None:
            frame_samples["writing"] = sample_frames(browser)
        confirmed.append([hover(browser, [item]) for item in exhibits])
    capture(browser, folder, "18-writing-lectern-hover")
    last = confirmed[-1][-1]
    point = browser.ev(f"__rizetQA.projectExhibit('{last}')")
    browser.click(point["x"], point["y"])
    browser.wait_js("__rizetQA.state().reading && !__rizetQA.state().sharedTransitionActive")
    assert browser.state()["activeReaderContentId"] == last
    capture(browser, folder, "18a-writing-lectern-reader")
    browser.press("#readerClose")
    browser.wait_room("courtyard")
    assert browser.state()["roomGuide"]["index"] == 3
    return {"hover": confirmed, "exit": sample_thinking_exit(browser, folder)}


def assert_explore_hint(browser, selector, copy):
    info = browser.ev(f"""(() => {{
      const el = document.querySelector('{selector}');
      const styles = getComputedStyle(el);
      return [el.textContent.trim().replace(/\\s+/g, ' '), styles.backgroundColor, styles.borderTopWidth,
        styles.boxShadow, styles.backdropFilter, styles.animationDuration];
    }})()""")
    assert info == [copy, "rgba(0, 0, 0, 0)", "0px", "none", "none", "3.6s"], info


def request_native_lock(browser):
    browser.call("Page.bringToFront")
    browser.call("Emulation.setFocusEmulationEnabled", {"enabled": True})
    browser.press("#exploreStartBtn")
    browser.wait_js("__rizetQA.state().explore.pointerLocked || __rizetQA.state().explore.pointerLockFailed")
    return browser.state()["explore"]["pointerLocked"]


def explore_portal(browser, folder):
    browser.ev("__rizetQA.setGuidedZ(-25.98)")
    browser.ev("__rizetQA.setNavMode('explore', true, {requestLock:false})")
    state_is(browser, "explore")
    browser.wait_js("!document.querySelector('#exploreGate').hidden && document.querySelector('#exploreKeys').hidden")
    assert_explore_hint(browser, "#exploreGate", "按住画面拖动视角 · 点击此处锁定鼠标 · WASD 移动 · Shift 快跑 · Space 跳跃")
    assert browser.ev("document.querySelector('#exploreGate').getBoundingClientRect().bottom < document.querySelector('#island').getBoundingClientRect().top")
    capture(browser, folder, "27-explore-unlocked-hint")
    native_lock = request_native_lock(browser)
    if not native_lock:
        # Headless Chromium can decline the OS cursor grab. Drive the standard DOM
        # change event for the badge screenshot, then restore the real unlocked control.
        time.sleep(.20)
        browser.ev("""Object.defineProperty(document, 'pointerLockElement', {
          configurable: true, get: () => document.querySelector('#view')
        }); document.dispatchEvent(new Event('pointerlockchange'))""")
    try:
        browser.wait_js("document.querySelector('#exploreGate').hidden && !document.querySelector('#exploreKeys').hidden")
        browser.ev("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))")
        assert browser.ev("""getComputedStyle(document.querySelector('#exploreGate')).display === 'none' &&
          getComputedStyle(document.querySelector('#exploreKeys')).display !== 'none'""")
        assert_explore_hint(browser, "#exploreKeys", "WASD 移动 · Shift 快跑 · Space 跳跃 · Esc 释放鼠标")
        capture(browser, folder, "28-explore-locked-badge")
    finally:
        if not native_lock:
            browser.ev("delete document.pointerLockElement; document.dispatchEvent(new Event('pointerlockchange'))")
    before = browser.state()["camera"][2]
    try:
        browser.ev("__rizetQA.exploreMoveKey('w', true); __rizetQA.exploreMoveKey('shift', true)")
        browser.wait_js("__rizetQA.state().camera[2] < -34.5", timeout=8)
    finally:
        browser.ev("__rizetQA.exploreMoveKey('w', false); __rizetQA.exploreMoveKey('shift', false)")
    browser.wait_js("__rizetQA.state().loopPortals.some(p => Math.abs(p.z + 30.72) < .01 && p.angle < 2)")
    capture(browser, folder, "29-explore-past-loop")
    return {"fromZ": before, "toZ": browser.state()["camera"][2], "nativePointerLock": native_lock}


def explore_key(browser, key, down):
    codes = {"w": ("KeyW", 87), "s": ("KeyS", 83), "Shift": ("ShiftLeft", 16), " ": ("Space", 32)}
    code, key_code = codes[key]
    browser.call("Input.dispatchKeyEvent", {"type": "rawKeyDown" if down else "keyUp",
                 "key": key, "code": code, "windowsVirtualKeyCode": key_code})


def explore_jump_window(browser, folder=None):
    browser.ev("__rizetQA.setGuidedZ(-10.62)")
    browser.ev("__rizetQA.setNavMode('explore', true, {requestLock:false})")
    state_is(browser, "explore")
    browser.ev("__rizetQA.exploreTurn(Math.PI / (2 * .0022), .24 / .0022)")
    browser.wait_js("__rizetQA.state().direction[0] > .968")
    if folder:
        capture(browser, folder, "30a-explore-east-arch")
    explore_key(browser, "Shift", True)
    explore_key(browser, "w", True)
    try:
        browser.wait_js("__rizetQA.state().explore.feetPos[0] > .86")
        explore_key(browser, " ", True)
        explore_key(browser, " ", False)
        browser.wait_js("__rizetQA.state().explore.feetPos[1] > 1")
        if folder:
            capture(browser, folder, "30b-explore-jump-over-sill")
        browser.wait_js("""(() => { const { feetPos, zoneId, grounded } = __rizetQA.state().explore;
            return feetPos[0] > 3 && zoneId === 'courtyard' && grounded; })()""")
    finally:
        explore_key(browser, "w", False)
        explore_key(browser, "Shift", False)
    if folder:
        capture(browser, folder, "30c-explore-landed-courtyard")
    arrival = browser.state()["explore"]
    return arrival


def explore_sill_return(browser, folder):
    explore_key(browser, "s", True)
    try:
        browser.wait_js("__rizetQA.state().explore.feetPos[0] < 3.47")
        explore_key(browser, " ", True)
        explore_key(browser, " ", False)
        browser.wait_js("__rizetQA.state().explore.feetPos[0] < 2.77")
    finally:
        explore_key(browser, "s", False)
    browser.wait_js("""(() => { const p = __rizetQA.state().explore;
        return p.grounded && Math.abs(p.feetPos[1] - .80) < .001 && Math.abs(p.vel[0]) < .15; })()""")
    on_sill = browser.state()["explore"]["feetPos"]
    capture(browser, folder, "30d-explore-standing-on-sill")

    explore_key(browser, "s", True)
    try:
        explore_key(browser, " ", True)
        explore_key(browser, " ", False)
        browser.wait_js("""(() => { const p = __rizetQA.state().explore;
            return p.zoneId === 'corridor' && p.grounded && p.feetPos[0] < 1.6; })()""")
    finally:
        explore_key(browser, "s", False)
    capture(browser, folder, "30e-explore-back-in-corridor")
    return on_sill


def run_target(key):
    folder = OUT / key
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "failure.jpg").unlink(missing_ok=True)
    browser = Browser(*TARGETS[key])
    metrics = {"viewport": [browser.w, browser.h], "frames": {}}
    try:
        metrics.update(first_view(browser, folder))
        metrics["renderer"] = gpu_name(browser)
        assert "Direct3D11" in metrics["renderer"] and "SwiftShader" not in metrics["renderer"]
        fps = metrics["frames"]
        fps["overview"] = sample_frames(browser)
        browser.press("#heroPrimaryAction")
        state_is(browser, "doorstep")
        browser.wait_js("__rizetQA.state().entranceDoors.angleDeg === 26")
        assert browser.ev("getComputedStyle(document.querySelector('.overview-sunlight')).display === 'none'")
        capture(browser, folder, "05-south-entrance")
        browser.move(*browser.center("#doorstepEnter"))
        browser.wait_js("__rizetQA.state().entranceDoors.angleDeg === 34")
        capture(browser, folder, "06-entrance-hover")
        browser.press("#doorstepEnter")
        state_is(browser, "guided")
        time.sleep(2.25)
        assert browser.state()["heroCollage"]["visible"] and hero_geometry(browser)["noTextClip"]
        assert browser.ev("[...document.querySelectorAll('.collage-list [data-room]')].map(el => el.textContent)") == [
            "AI 产品实践", "产品方法与思考", "AI 产品研究", "关于我"]
        capture(browser, folder, "07-welcome-scarf-a")
        time.sleep(1.12)
        capture(browser, folder, "08-welcome-scarf-b")
        fps["foyer"] = sample_frames(browser)
        corridor_cards(browser, folder)

        metrics["doorCards"] = { "lab": centered_card(browser, "lab") }
        capture(browser, folder, "09-lab-door-card")
        browser.press("#dpEnterBtn")
        browser.wait_room("lab")
        lab_door_from_inside(browser, folder)
        arm_room_exit(browser, "lab", -1)
        for index in range(4):
            visit_stop(browser, "lab", index)
            assert browser.state()["roomGuide"]["count"] == 4
            if index != 3:
                browser.move(browser.w * .50, browser.h * .13)
            time.sleep(.21)
            capture(browser, folder, f"{10 + index:02}-lab-stop-{index + 1}")
            if index == 1:
                metrics["labHover"] = hover(browser, [("workflow-sandbox", "OpenSketchbookA"),
                                                      ("workflow-sandbox", "OpenSketchbookB")])
                capture(browser, folder, "14-lab-paper-hover")
                fps["lab"] = sample_frames(browser)
            elif index == 2:
                metrics["labBoard"] = hover(browser, ["workflow-sandbox"])
            elif index == 3:
                metrics["labCaseWall"] = [hover(browser, [content]) for content in ("actape", "snug", "ai-workflow-delivery")]
                capture(browser, folder, "14a-lab-case-three-hover")
                point = browser.ev("__rizetQA.projectExhibit('ai-workflow-delivery')")
                browser.click(point["x"], point["y"])
                browser.wait_js("""(() => { const s = __rizetQA.state();
                    return s.activeReaderContentId === 'ai-workflow-delivery' || s.objectDetailId === 'ai-workflow-delivery';
                    })()""")
                browser.escape()
                browser.wait_room("lab")
        arm_room_exit(browser, "lab")
        browser.press("#roomBack")
        state_is(browser, "guided")
        assert_current_names(browser, "#island", "Thinking", "Research")

        browser.ev("__rizetQA.setGuidedZ(-13.8)")
        time.sleep(.35)
        capture(browser, folder, "15-writing-jamb-from-corridor")
        fps["corridor"] = sample_frames(browser)
        metrics["doorCards"]["courtyard"] = centered_card(browser, "courtyard")
        assert_current_names(browser, "#doorPreview", "02 / THINKING", "思考庭院")
        capture(browser, folder, "16-writing-door-card")
        before = browser.state()["targetP"]
        browser.wheel(180)
        browser.wait_js("__rizetQA.state().camState === 'GuidedCorridor' && !__rizetQA.state().doorFocus.previewVisible")
        assert browser.state()["targetP"] > before
        centered_card(browser, "courtyard")
        browser.press("#dpEnterBtn")
        browser.wait_room("courtyard")
        arm_room_exit(browser, "courtyard", -1)
        metrics["writingHover"] = writing_circuit(browser, folder, fps)

        browser.ev("__rizetQA.setGuidedZ(-17.75)")
        browser.wait_js("__rizetQA.state().doors.some(d => d.id === 'notes' && d.cardReveal === 1)")
        capture(browser, folder, "19a-research-door-art")
        metrics["doorCards"]["notes"] = centered_card(browser, "notes")
        assert_current_names(browser, "#doorPreview", "03 / RESEARCH", "产品研究室")
        capture(browser, folder, "19-notes-door-card")
        browser.escape()
        browser.wait_js("__rizetQA.state().camState === 'GuidedCorridor' && !__rizetQA.state().doorFocus.previewVisible")
        centered_card(browser, "notes")
        browser.press("#dpEnterBtn")
        browser.wait_room("notes")
        capture(browser, folder, "20-notes")
        arm_room_exit(browser, "notes", -1)
        fps["notes"] = sample_frames(browser)
        visit_stop(browser, "notes", 1)
        metrics["notesHover"] = hover(browser, ["note-ima-breakdown", "note-cursor-workflow", "note-readwise-breakdown"])
        capture(browser, folder, "21-notes-book-hover")
        visit_stop(browser, "notes", 2)
        capture(browser, folder, "21-notes-reading-desk")
        browser.press("#roomBrowse")
        browser.wait_js("!document.querySelector('#roomDrawer').hidden")
        time.sleep(.44)
        assert_current_names(browser, "#roomDrawer", "产品研究室")
        capture(browser, folder, "22-notes-drawer")
        browser.press("#roomDrawerClose")
        browser.ev("""__rizetQA.openReader({contentId:'note-ima-breakdown',collectionId:'notes',entryContext:'notes'})""")
        browser.wait_js("!!document.querySelector('.article-d2-cover')?.naturalWidth")
        time.sleep(.36)
        assert_current_names(browser, "#readerOverlay", "Research")
        capture(browser, folder, "23-notes-reader")
        browser.press("#readerClose")
        browser.wait_room("notes")
        arm_room_exit(browser, "notes")
        open_map(browser)
        browser.move(*browser.center(".spaces-map-room[data-room=notes]"))
        browser.wait_js("__rizetQA.state().spacesSelected === 'notes'")
        time.sleep(.27)
        assert_current_names(browser, "#spacesOverlay", "02 / THINKING · 思考庭院", "03 / RESEARCH · 产品研究室")
        capture(browser, folder, "23-spaces-map")
        browser.move(*browser.center(".spaces-map-room[data-room=courtyard]"))
        browser.wait_js("__rizetQA.state().spacesSelected === 'courtyard'")
        time.sleep(.27)
        capture(browser, folder, "23a-spaces-thinking")
        browser.move(*browser.center(".spaces-map-room[data-room=notes]"))
        browser.escape()
        browser.wait_js("!__rizetQA.state().spacesOpen")

        metrics["doorCards"]["about"] = centered_card(browser, "about")
        capture(browser, folder, "24-about-door-card")
        browser.press("#dpEnterBtn")
        browser.wait_room("about")
        capture(browser, folder, "25-about-plants")
        arm_room_exit(browser, "about", -1)
        visit_stop(browser, "about", 1)
        metrics["aboutHover"] = hover(browser, ["about-timeline", "about-archive", "about-craft"])
        capture(browser, folder, "25-about-board-hover")
        visit_stop(browser, "about", 2)
        capture(browser, folder, "25-about-contact")
        browser.press("#roomBrowse")
        browser.wait_js("!document.querySelector('#roomDrawer').hidden")
        time.sleep(.36)
        capture(browser, folder, "25a-about-cotton-drawer")
        browser.press(".rd-about-hero .rd-action-primary")
        browser.wait_js("""(() => {
          const image = document.querySelector('#readerArticle .article-d2-cover');
          return image?.naturalWidth > 0 && image.currentSrc.endsWith('/about-portrait-v33.png');
        })()""")
        time.sleep(.36)
        capture(browser, folder, "25b-about-portrait-reader")
        browser.press("#readerClose")
        browser.wait_room("about")
        arm_room_exit(browser, "about")
        browser.escape()
        state_is(browser, "guided")

        browser.ev("__rizetQA.setGuidedZ(-25.16)")
        time.sleep(.34)
        capture(browser, folder, "26-loop-closed")
        browser.ev("__rizetQA.setInspectionCamera([0,1.74,-25.23],[0,1.67,-31.23],39)")
        try:
            capture(browser, folder, "26a-loop-brass-walnut")
        finally:
            browser.ev("__rizetQA.releaseInspectionCamera()")
        browser.wheel(400)
        browser.wait_js("__rizetQA.state().loopPortals.some(p => Math.abs(p.z + 30.72) < .01 && p.angle > 78)")
        capture(browser, folder, "26-loop-auto-open")
        browser.wheel(1090)
        browser.wait_js("__rizetQA.state().camera[2] < -34.4 && __rizetQA.state().loopPortals.some(p => Math.abs(p.z + 30.72) < .01 && p.angle < 2)")
        metrics["guidedPastLoopZ"] = browser.state()["camera"][2]
        metrics["exploreCrossing"] = explore_portal(browser, folder)
        fps["explore"] = sample_frames(browser)
        metrics["exploreWindowJump"] = explore_jump_window(browser, folder)
        metrics["exploreSillStanding"] = explore_sill_return(browser, folder)
        assert all(sample["fps"] >= 57 and sample["p95Ms"] <= 21 for sample in fps.values()), fps
        browser.navigate(reduced=True)
        assert browser.ev("""!document.querySelector('#loader').classList.contains('is-tearing') &&
          getComputedStyle(document.querySelector('.overview-tree-shadow')).animationName === 'none'""")
        browser.ev("__rizetQA.setGuidedZ(-5.55)")
        browser.wait_js("__rizetQA.state().doors.some(d => d.id === 'lab' && d.z === -10 && d.cardVisible && d.cardReveal === 1)")
        browser.ev("__rizetQA.setNavMode('explore', true, {requestLock:false})")
        browser.wait_js("!document.querySelector('#exploreGate').hidden")
        assert browser.ev("getComputedStyle(document.querySelector('#exploreGate')).animationName === 'none'")
        metrics["reducedMotion"] = True
        assert not browser.errors and not browser.not_found, (browser.errors, browser.not_found)
    except Exception:
        capture(browser, folder, "failure")
        raise
    finally:
        metrics["errors"] = browser.errors
        metrics["notFound"] = sorted(browser.not_found)
        save_json(folder / "metrics.json", metrics)
        browser.close()
    print(f"PASS {key}: {view_line(metrics)}", flush=True)


def view_line(metrics):
    return f"{metrics['firstScreenTransferBytes']:,} bytes | " + " / ".join(
        f"{scene} {result['fps']:.1f} FPS" for scene, result in metrics["frames"].items()
    )


def run_desktop(key):
    """Reopen a fresh browser when the host's D3D device loses its context."""
    path = OUT / key / "metrics.json"
    device_errors = ("Error creating WebGL context", "WebGL context could not be restored",
                     "WebGL context was lost during shader compilation")
    restarts = []
    for attempt in range(3):
        try:
            run_target(key)
        except Exception:
            if not path.exists():
                raise
            result = json.loads(path.read_text(encoding="utf-8"))
            errors = result["errors"]
            lost_device = errors and all(any(marker in message for marker in device_errors) for _, message in errors)
            if attempt == 2 or not lost_device or result["notFound"]:
                raise
            restarts.append(errors)
            print(f"{key}: reopening after an unrecoverable ANGLE context loss", flush=True)
            time.sleep(5)
        else:
            if restarts:
                result = json.loads(path.read_text(encoding="utf-8"))
                result["hostContextRestarts"] = restarts
                save_json(path, result)
            return


def roll_to(browser, target_z):
    for _ in range(5):
        current_z = browser.state()["camera"][2]
        if abs(current_z - target_z) < .17:
            return
        browser.wheel(max(-1400, min(1400, (current_z - target_z) / .00675)))
        browser.wait_js("Math.abs(__rizetQA.state().p - __rizetQA.state().targetP) < .003")
    raise AssertionError(f"Guided rail did not reach {target_z} m")


def stop_on_walk(browser, room):
    roll_to(browser, DOORS[room] + 3.22)
    browser.wait_js(f"Boolean(__rizetQA.projectDoor('{room}'))")
    point = browser.ev(f"__rizetQA.projectDoor('{room}')")
    browser.move(point["x"], point["y"])
    browser.click(point["x"], point["y"])
    browser.wait_js("__rizetQA.state().doorFocus.state === 'PAUSED' && __rizetQA.state().doorFocus.previewVisible")


class RecordedConnection:
    def __init__(self, socket):
        self.socket = socket
        self.errors = []

    def __getattr__(self, name):
        return getattr(self.socket, name)

    def recv(self):
        message = self.socket.recv()
        if "Log.entryAdded" in message or "Network.loadingFailed" in message:
            event = json.loads(message)
            self.errors.append((event.get("method"), event.get("params")))
        return message


def walkthrough():
    browser = Browser(*TARGETS["chrome-1440"])
    connection = RecordedConnection(browser.ws)
    browser.ws = connection
    with tempfile.TemporaryDirectory(prefix="rizet-v33-screencast-") as temporary:
        folder = Path(temporary)
        recorder = Screencast(browser, folder)
        try:
            try:
                # Capture the document from its first compositor frame.
                browser.call("Page.navigate", {"url": runtime.URL})
                browser.wait_js("Boolean(window.__rizetQA?.state().ready)", timeout=45)
                browser.wait_js("Number(getComputedStyle(document.querySelector('#loader')).opacity) < .015")
            except AssertionError as error:
                raise AssertionError((str(error), browser.errors, sorted(browser.not_found))) from error
            browser.move(browser.w * .80, browser.h * .44)
            time.sleep(.84)
            browser.press("#heroPrimaryAction")
            state_is(browser, "doorstep")
            time.sleep(.66)
            browser.move(*browser.center("#doorstepEnter"))
            browser.wait_js("__rizetQA.state().entranceDoors.angleDeg === 34")
            time.sleep(.52)
            browser.press("#doorstepEnter")
            state_is(browser, "guided")
            time.sleep(2.5)
            roll_to(browser, -4.15)
            time.sleep(.55)
            roll_to(browser, -5.55)
            time.sleep(.63)
            stop_on_walk(browser, "lab")
            time.sleep(.38)
            browser.press("#dpEnterBtn")
            browser.wait_room("lab")
            visit_stop(browser, "lab", 1)
            hover(browser, [("workflow-sandbox", "OpenSketchbookA"), ("workflow-sandbox", "OpenSketchbookB")])
            time.sleep(.64)
            for index in (2, 3):
                visit_stop(browser, "lab", index)
                browser.move(browser.w * .48, browser.h * .13)
                time.sleep(.63)
            browser.press("#roomBack")
            state_is(browser, "guided")
            stop_on_walk(browser, "courtyard")
            browser.press("#dpEnterBtn")
            browser.wait_room("courtyard")
            for index in range(len(WRITING_STOPS)):
                if index:
                    writing_wheel(browser)
                    visit_pose = f"__rizetQA.state().roomGuide.index === {index} && !__rizetQA.state().transitioning"
                    browser.wait_js(visit_pose)
                browser.move(browser.w * .50, browser.h * .12)
                time.sleep(.75)
            hover(browser, ["thought-02"])
            time.sleep(.65)
            sample_thinking_exit(browser, None)
            assert not browser.state()["hoverPreviewOpen"], browser.state()
            roll_to(browser, -14.2)
            roll_to(browser, -12.9)
            point = browser.ev("__rizetQA.projectDoor('courtyard')")
            if point:
                browser.move(point["x"], point["y"])
            time.sleep(.58)
            stop_on_walk(browser, "notes")
            time.sleep(.52)
            browser.press("#dpEnterBtn")
            browser.wait_room("notes")
            browser.press("#roomBrowse")
            browser.wait_js("!document.querySelector('#roomDrawer').hidden")
            time.sleep(.68)
            browser.press("#roomDrawerClose")
            open_map(browser)
            browser.move(*browser.center(".spaces-map-room[data-room=notes]"))
            time.sleep(.80)
            browser.escape()
            browser.wait_js("!__rizetQA.state().spacesOpen")
            browser.press("#roomBack")
            state_is(browser, "guided")
            browser.move(*browser.center("#home"))
            roll_to(browser, -28.0)
            browser.wait_js("__rizetQA.state().loopPortals.some(p => Math.abs(p.z + 30.72) < .01 && p.angle > 77)")
            roll_to(browser, -35.2)
            browser.wait_js("__rizetQA.state().camera[2] < -34.4")
            browser.ev("__rizetQA.setNavMode('explore', true, {requestLock:false})")
            browser.wait_js("!document.querySelector('#exploreGate').hidden")
            time.sleep(1.10)
            if request_native_lock(browser):
                time.sleep(1.65)
            else:
                browser.ev("""Object.defineProperty(document, 'pointerLockElement', {
                  configurable: true, get: () => document.querySelector('#view')
                }); document.dispatchEvent(new Event('pointerlockchange'))""")
                time.sleep(1.65)
                browser.ev("delete document.pointerLockElement; document.dispatchEvent(new Event('pointerlockchange'))")
            explore_jump_window(browser)
            time.sleep(.60)
            assert not browser.errors and not browser.not_found, (browser.errors, browser.not_found, connection.errors)
        finally:
            try:
                frames = recorder.stop()
            finally:
                browser.close()
        assert len(frames) >= 250, len(frames)
        manifest = folder / "frames.txt"
        times = (max(.002, b[0] - a[0]) for a, b in zip(frames, frames[1:]))
        manifest.write_text("".join(f"file '{name}'\nduration {duration:.5f}\n"
                                    for (_, name), duration in zip(frames, times))
                            + f"file '{frames[-1][1]}'\n", encoding="ascii")
        path = OUT / "rizet-spatial-3.3-walkthrough.mp4"
        pending = path.with_suffix(".pending.mp4")
        try:
            subprocess.run([os.environ.get("RIZET_FFMPEG", FFMPEG), "-hide_banner", "-loglevel", "error",
                            "-y", "-f", "concat", "-safe", "0", "-i", str(manifest),
                            "-r", "30", "-c:v", "libx264", "-crf", "19", "-pix_fmt", "yuv420p",
                            "-movflags", "+faststart", str(pending)], check=True)
            pending.replace(path)
        finally:
            pending.unlink(missing_ok=True)
        print(f"VIDEO {path.name} · {len(frames)} compositor frames", flush=True)


def cold_baseline():
    with serve(baseline=True):
        browser = Browser(*TARGETS["chrome-1440"])
        try:
            browser.navigate()
            assets = transfer(browser)
            bytes_before = sum(item["transferSize"] for item in assets)
            capture(browser, OUT, "baseline-303c389-overview")
            save_json(OUT / "baseline-303c389.json", {"commit": BASELINE, "transferBytes": bytes_before, "assets": assets})
            print(f"BASELINE {BASELINE} · {bytes_before:,} bytes", flush=True)
            assert not browser.errors and not browser.not_found, (browser.errors, browser.not_found)
        finally:
            browser.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", action="append", choices=TARGETS)
    parser.add_argument("--no-video", action="store_true")
    parser.add_argument("--video-only", action="store_true")
    parser.add_argument("--baseline", action="store_true")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if args.baseline:
        cold_baseline()
        return
    verify_shipping_assets()
    with serve():
        if not args.video_only:
            for key in args.target or TARGETS:
                run_desktop(key)
        if not args.no_video:
            walkthrough()


if __name__ == "__main__":
    main()
