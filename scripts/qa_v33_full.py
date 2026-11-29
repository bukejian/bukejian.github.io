"""Run the desktop matrix, comparable 3.2 cold load and native H.264 walkthrough."""
import argparse
import functools
import json
import mimetypes
import os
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
OUT = ROOT / "qa/v33"
TARGETS = {
    "chrome-1920": (1920, 1080, CHROME),
    "chrome-1440": (1440, 900, CHROME),
    "chrome-1280": (1280, 720, CHROME),
    "edge-1440": (1440, 900, EDGE),
}
DOORS = {"lab": -10, "courtyard": -16, "notes": -22, "about": -28}
BASELINE = "303c389"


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


def capture(browser, folder, name):
    path = folder / (name + ".jpg")
    path.write_bytes(browser.shot_bytes("jpeg", quality=96))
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
    capture(browser, folder, "03-overview")
    browser.move(browser.w * .74, browser.h * .47)
    time.sleep(.24)
    capture(browser, folder, "04-overview-parallax")
    return view


def visit_stop(browser, room, index):
    if index:
        browser.press(f".courtyard-guide-dot[data-room-stop='{index}']")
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
    return rect


def explore_portal(browser, folder):
    browser.ev("__rizetQA.setGuidedZ(-25.98)")
    browser.ev("__rizetQA.setNavMode('explore', true, {requestLock:false})")
    state_is(browser, "explore")
    browser.wait_js("!document.querySelector('#exploreGate').hidden && document.querySelector('#exploreKeys').hidden")
    capture(browser, folder, "27-explore-unlocked-hint")
    browser.press("#exploreStartBtn")
    browser.wait_js("""__rizetQA.state().explore.pointerLocked ||
                       __rizetQA.state().explore.pointerLockFailed""")
    native_lock = browser.state()["explore"]["pointerLocked"]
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
        browser.wait_js("__rizetQA.state().entranceDoors.angleDeg === 15")
        capture(browser, folder, "05-south-entrance")
        browser.move(*browser.center("#doorstepEnter"))
        browser.wait_js("__rizetQA.state().entranceDoors.angleDeg === 21")
        capture(browser, folder, "06-entrance-hover")
        browser.press("#doorstepEnter")
        state_is(browser, "guided")
        time.sleep(2.25)
        assert browser.state()["heroCollage"]["visible"] and hero_geometry(browser)["noTextClip"]
        capture(browser, folder, "07-welcome-scarf-a")
        time.sleep(1.12)
        capture(browser, folder, "08-welcome-scarf-b")
        fps["foyer"] = sample_frames(browser)

        metrics["doorCards"] = { "lab": centered_card(browser, "lab") }
        capture(browser, folder, "09-lab-door-card")
        browser.press("#dpEnterBtn")
        browser.wait_room("lab")
        for index in range(4):
            visit_stop(browser, "lab", index)
            assert browser.state()["roomGuide"]["count"] == 4
            capture(browser, folder, f"{10 + index:02}-lab-stop-{index + 1}")
            if index == 1:
                metrics["labHover"] = hover(browser, [("workflow-sandbox", "OpenSketchbookA"),
                                                      ("workflow-sandbox", "OpenSketchbookB")])
                capture(browser, folder, "14-lab-paper-hover")
                fps["lab"] = sample_frames(browser)

        browser.ev("__rizetQA.setGuidedZ(-13.8)")
        time.sleep(.35)
        capture(browser, folder, "15-writing-jamb-from-corridor")
        fps["corridor"] = sample_frames(browser)
        metrics["doorCards"]["courtyard"] = centered_card(browser, "courtyard")
        capture(browser, folder, "16-writing-door-card")
        before = browser.state()["targetP"]
        browser.wheel(180)
        browser.wait_js("__rizetQA.state().camState === 'GuidedCorridor' && !__rizetQA.state().doorFocus.previewVisible")
        assert browser.state()["targetP"] > before
        centered_card(browser, "courtyard")
        browser.press("#dpEnterBtn")
        browser.wait_room("courtyard")
        for index in range(4):
            visit_stop(browser, "courtyard", index)
            capture(browser, folder, f"17-writing-stop-{index + 1}")
            if index == 0:
                fps["writing"] = sample_frames(browser)
        visit_stop(browser, "courtyard", 1)
        metrics["writingHover"] = hover(browser, [f"thought-0{i}" for i in range(1, 7)])
        capture(browser, folder, "18-writing-lectern-hover")

        metrics["doorCards"]["notes"] = centered_card(browser, "notes")
        capture(browser, folder, "19-notes-door-card")
        browser.escape()
        browser.wait_js("__rizetQA.state().camState === 'GuidedCorridor' && !__rizetQA.state().doorFocus.previewVisible")
        centered_card(browser, "notes")
        browser.press("#dpEnterBtn")
        browser.wait_room("notes")
        capture(browser, folder, "20-notes")
        fps["notes"] = sample_frames(browser)
        visit_stop(browser, "notes", 1)
        metrics["notesHover"] = hover(browser, ["note-ima-breakdown", "note-cursor-workflow", "note-readwise-breakdown"])
        capture(browser, folder, "21-notes-book-hover")
        visit_stop(browser, "notes", 2)
        capture(browser, folder, "21-notes-reading-desk")
        browser.press("#roomBrowse")
        browser.wait_js("!document.querySelector('#roomDrawer').hidden")
        time.sleep(.44)
        capture(browser, folder, "22-notes-drawer")
        browser.press("#roomDrawerClose")
        browser.ev("""__rizetQA.openReader({contentId:'note-ima-breakdown',collectionId:'notes',entryContext:'notes'})""")
        browser.wait_js("!!document.querySelector('.article-d2-cover')?.naturalWidth")
        time.sleep(.36)
        capture(browser, folder, "23-notes-reader")
        browser.press("#readerClose")
        browser.wait_room("notes")
        open_map(browser)
        browser.move(*browser.center(".spaces-map-room[data-room=notes]"))
        browser.wait_js("__rizetQA.state().spacesSelected === 'notes'")
        time.sleep(.27)
        capture(browser, folder, "23-spaces-map")
        browser.escape()
        browser.wait_js("!__rizetQA.state().spacesOpen")

        metrics["doorCards"]["about"] = centered_card(browser, "about")
        capture(browser, folder, "24-about-door-card")
        browser.press("#dpEnterBtn")
        browser.wait_room("about")
        capture(browser, folder, "25-about-plants")
        visit_stop(browser, "about", 1)
        metrics["aboutHover"] = hover(browser, ["about-timeline", "about-archive", "about-craft"])
        capture(browser, folder, "25-about-board-hover")
        visit_stop(browser, "about", 2)
        capture(browser, folder, "25-about-contact")

        browser.ev("__rizetQA.setGuidedZ(-25.16)")
        time.sleep(.34)
        capture(browser, folder, "26-loop-closed")
        browser.wheel(400)
        browser.wait_js("__rizetQA.state().loopPortals.some(p => Math.abs(p.z + 30.72) < .01 && p.angle > 78)")
        capture(browser, folder, "26-loop-auto-open")
        browser.wheel(1090)
        browser.wait_js("__rizetQA.state().camera[2] < -34.4 && __rizetQA.state().loopPortals.some(p => Math.abs(p.z + 30.72) < .01 && p.angle < 2)")
        metrics["guidedPastLoopZ"] = browser.state()["camera"][2]
        metrics["exploreCrossing"] = explore_portal(browser, folder)
        fps["explore"] = sample_frames(browser)
        assert all(sample["fps"] >= 57 and sample["p95Ms"] <= 21 for sample in fps.values()), fps
        browser.navigate(reduced=True)
        assert browser.ev("""!document.querySelector('#loader').classList.contains('is-tearing') &&
          getComputedStyle(document.querySelector('.overview-tree-shadow')).animationName === 'none'""")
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
            browser.press("#doorstepEnter")
            state_is(browser, "guided")
            time.sleep(2.5)
            stop_on_walk(browser, "lab")
            time.sleep(.38)
            browser.press("#dpEnterBtn")
            browser.wait_room("lab")
            visit_stop(browser, "lab", 1)
            hover(browser, [("workflow-sandbox", "OpenSketchbookA"), ("workflow-sandbox", "OpenSketchbookB")])
            time.sleep(.64)
            browser.press("#roomBack")
            state_is(browser, "guided")
            stop_on_walk(browser, "courtyard")
            browser.press("#dpEnterBtn")
            browser.wait_room("courtyard")
            visit_stop(browser, "courtyard", 1)
            hover(browser, [f"thought-0{i}" for i in range(1, 7)])
            time.sleep(.85)
            browser.press("#roomBack")
            state_is(browser, "guided")
            assert not browser.state()["hoverPreviewOpen"], browser.state()
            roll_to(browser, -14.2)
            roll_to(browser, -12.9)
            point = browser.ev("__rizetQA.projectDoor('courtyard')")
            if point:
                browser.move(point["x"], point["y"])
            time.sleep(.58)
            browser.move(*browser.center("#home"))
            roll_to(browser, -28.0)
            browser.wait_js("__rizetQA.state().loopPortals.some(p => Math.abs(p.z + 30.72) < .01 && p.angle > 77)")
            roll_to(browser, -35.2)
            browser.wait_js("__rizetQA.state().camera[2] < -34.4")
            time.sleep(1.25)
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
        subprocess.run([os.environ.get("RIZET_FFMPEG", FFMPEG), "-hide_banner", "-loglevel", "error",
                        "-y", "-f", "concat", "-safe", "0", "-i", str(manifest),
                        "-r", "30", "-c:v", "libx264", "-crf", "19", "-pix_fmt", "yuv420p",
                        "-movflags", "+faststart", str(path)], check=True)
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
    with serve():
        if not args.video_only:
            for key in args.target or TARGETS:
                run_desktop(key)
        if not args.no_video:
            walkthrough()


if __name__ == "__main__":
    main()
