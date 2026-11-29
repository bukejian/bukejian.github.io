"""Run the Spatial Experience 3.2 desktop acceptance, starting with the south entrance."""
import argparse
import json
import math
import os
import struct
import subprocess
import tempfile
import time
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

from qa_v30_full import Browser, CHROME, FFMPEG, TARGETS, hero_geometry, nihao_regression
import qa_v31_full as baseline
from qa_v31_full import NOTES, WRITING, gpu_name, open_map, state_is
from render_cutaways import CUTAWAYS

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "qa/v32"
ASSETS = ROOT / "scenes/entrance"
REFERENCE = ROOT / "docs/design-v32/reference/01-entrance/02-target-reference.png"
DOORSTEP = ([0, 1.64, 3.75], [0, 1.60, -4], 52)
DOORS = {"lab": -10, "courtyard": -16, "notes": -22, "about": -28}
baseline.OUT = OUT


def verify_entrance_glb():
    path = ASSETS / "entrance_doors_v32.glb"
    with path.open("rb") as source:
        magic, version, _, size, chunk = struct.unpack("<4sIII4s", source.read(20))
        assert (magic, version, chunk) == (b"glTF", 2, b"JSON")
        data = json.loads(source.read(size))
    nodes = {node["name"]: node for node in data["nodes"]}
    assert {"DoorPivot_L", "DoorPivot_R", "ClearGlass_L", "ClearGlass_R",
            "EntranceCard_left", "EntranceCard_right"} <= nodes.keys()
    groups = [node for node in nodes.values() if node.get("extras", {}).get("appearance")]
    assert len(groups) == 3, groups
    for node in groups:
        for primitive in data["meshes"][node["mesh"]]["primitives"]:
            material = data["materials"][primitive["material"]]
            assert "KHR_materials_unlit" in material["extensions"], material
            index = material["pbrMetallicRoughness"]["baseColorTexture"].get("texCoord", 0)
            assert index >= 0 and f"TEXCOORD_{index}" in primitive["attributes"], (node["name"], index)
    return path.stat().st_size


def entrance_capture(browser, output, position, target, fov):
    camera = ",".join(json.dumps(value) for value in (position, target, fov))
    browser.ev(f"__rizetQA.setInspectionCamera({camera})")
    try:
        output.write_bytes(browser.shot_bytes("png"))
    finally:
        browser.ev("__rizetQA.releaseInspectionCamera()")


def triptych(paths, output):
    width, height = 960, 540
    sheet = Image.new("RGB", (width * len(paths), height + 38), "#25211d")
    draw = ImageDraw.Draw(sheet)
    for i, (label, path) in enumerate(paths):
        with Image.open(path) as source:
            panel = ImageOps.contain(source.convert("RGB"), (width, height), Image.Resampling.LANCZOS)
        x = i * width
        draw.text((x + 14, 13), label, fill="#f8eed6")
        sheet.paste(panel, (x + (width - panel.width) // 2, 38 + (height - panel.height) // 2))
    sheet.save(output)


def entrance_gate():
    folder = OUT / "phase1"
    folder.mkdir(parents=True, exist_ok=True)
    size = verify_entrance_glb()
    browser = Browser(1440, 810, CHROME)
    try:
        try:
            cold = browser.navigate()
        except AssertionError as error:
            raise AssertionError((str(error), browser.errors, sorted(browser.not_found))) from error
        browser.ev("__rizetQA.enterCorridor()")
        state_is(browser, "doorstep")
        fps = browser.fps()
        (folder / "03-webgl-ui.png").write_bytes(browser.shot_bytes("png"))
        browser.ev("""document.querySelectorAll('body > :not(#view)').forEach(el => {
            el.style.display = 'none';
        })""")
        entrance_capture(browser, folder / "03-webgl.png", *DOORSTEP)
        entrance_capture(browser, folder / "04-door-oblique.png", [2.48, 1.64, 3.08], [0, 1.57, -.4], 57)
        entrance_capture(browser, folder / "05-bronze-glass.png", [1.25, 2.24, 1.95], [.8, 2.21, 0], 49)
        entrance_capture(browser, folder / "06-olive-pot.png", [-2.24, 1.12, 1.94], [-1.77, .64, -.01], 51)
        metrics = {"renderer": gpu_name(browser), "readyMs": cold, "fps": fps,
                   "glbBytes": size, "errors": browser.errors, "notFound": sorted(browser.not_found)}
        (folder / "sample.json").write_text(json.dumps(metrics, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(metrics), flush=True)
        assert "Direct3D11" in metrics["renderer"] and "SwiftShader" not in metrics["renderer"], metrics
        assert fps["fps"] >= 58 and not browser.errors and not browser.not_found, metrics
    finally:
        browser.close()
    triptych([("Target reference", REFERENCE), ("Cycles OptiX", folder / "02-cycles.png"),
              ("Chrome WebGL", folder / "03-webgl.png")], folder / "entrance-triptych.png")


def capture(browser, directory, name):
    path = directory / f"{name}.png"
    path.write_bytes(browser.shot_bytes("png"))
    return path


def sample_frames(browser):
    stats = browser.ev("""new Promise(resolve => {
        requestAnimationFrame(start => {
            const deltas = [];
            let last = start;
            function frame(now) {
                deltas.push(now - last);
                last = now;
                if (now - start < 1150) return requestAnimationFrame(frame);
                deltas.sort((a, b) => a - b);
                const ms = p => +deltas[Math.floor((deltas.length - 1) * p)].toFixed(2);
                resolve({fps: +(1000 * deltas.length / (now - start)).toFixed(2),
                         p50Ms: ms(.5), p95Ms: ms(.95), p99Ms: ms(.99), maxMs: ms(1),
                         drawCalls: __rizetQA.state().renderStats.calls,
                         triangles: __rizetQA.state().renderStats.triangles});
            }
            requestAnimationFrame(frame);
        });
    })""")
    return stats


def angle(browser, room, expression):
    browser.wait_js(f"__rizetQA.state().doors.some(d=>d.id==='{room}' && d.z==={DOORS[room]} && {expression})")


def pause_door(browser, room):
    browser.ev(f"__rizetQA.setGuidedZ({DOORS[room] + 3.22})")
    angle(browser, room, "d.deg >= 32 && d.deg <= 38")
    browser.wait_js(f"!!__rizetQA.projectDoor('{room}')")
    point = browser.ev(f"__rizetQA.projectDoor('{room}')")
    browser.move(point["x"], point["y"])
    browser.click(point["x"], point["y"])
    browser.wait_js("""__rizetQA.state().doorFocus.state === 'PAUSED' && __rizetQA.state().doorFocus.previewVisible""")
    assert browser.state()["camState"] == "DoorPause"


def corridor_journey(browser, folder):
    browser.move(browser.w * .5, browser.h * .66)
    yaw = []
    for room, station in DOORS.items():
        browser.ev(f"__rizetQA.setGuidedZ({station + 3.2})")
        angle(browser, room, "d.deg === 35")
        snapshot = browser.state()
        assert not snapshot["doorFocus"]["previewVisible"], snapshot["doorFocus"]
        yaw.append(math.degrees(math.atan2(snapshot["direction"][0], -snapshot["direction"][2])))
        if room == "courtyard":
            capture(browser, folder, "06-door-leaf-open")
        browser.wheel(900)
        angle(browser, room, "d.deg === 0")
        assert browser.state()["camera"][2] < station, browser.state()["camera"]
    assert max(map(abs, yaw)) < .18, yaw

    browser.ev("__rizetQA.setGuidedZ(-12.78)")
    angle(browser, "courtyard", "d.deg === 35")
    point = browser.ev("__rizetQA.projectDoor('courtyard')")
    assert point
    browser.move(point["x"], point["y"])
    browser.wait_js("Math.abs(__rizetQA.state().doorGlanceX) > 1.19")
    direction = browser.state()["direction"]
    hover_yaw = math.degrees(math.atan2(direction[0], -direction[2]))
    assert 4.7 < hover_yaw < 6.3, hover_yaw
    browser.move(browser.w * .46, browser.h * .62)
    browser.wait_js("Math.abs(__rizetQA.state().doorGlanceX) < .06")

    for cancel in ("wheel", "escape", "blank"):
        pause_door(browser, "courtyard")
        if cancel == "wheel":
            browser.wheel(-170)
        elif cancel == "escape":
            browser.escape()
        else:
            browser.click(browser.w * .90, browser.h * .72)
        browser.wait_js("""!__rizetQA.state().transitioning && __rizetQA.state().camState === 'GuidedCorridor'""")
        assert not browser.state()["doorFocus"]["previewVisible"]

    pause_door(browser, "courtyard")
    capture(browser, folder, "07-door-second-decision")
    browser.press("#dpEnterBtn")
    angle(browser, "courtyard", "d.deg >= 100")
    capture(browser, folder, "08-door-crossing")
    browser.wait_room("courtyard")
    angle(browser, "courtyard", "d.deg === 0")
    return {"centerlineYawDeg": yaw, "hoverYawDeg": hover_yaw, "approachDeg": 35, "roomClosedDeg": 0}


def open_room(browser, room):
    open_map(browser)
    browser.press(f".spaces-map-room[data-room={room}]")
    browser.wait_room(room)


def compare_and_render_cutaways():
    browser = Browser(1440, 810, CHROME)
    try:
        browser.navigate()
        browser.ev("""document.head.append(Object.assign(document.createElement('style'), {
          textContent: '.qa-hide-interface > :not(#view) { display:none !important; }'
        }))""")
        rooms = [
            ("notes", "notes", "03-notes/02-target-reference.png",
             ([-2.68, 1.54, -22.25], [-6.75, 1.46, -21.95], 56),
             [("04-window", [-4.04, 1.45, -21.03], [-5.73, .90, -19.58], 48),
              ("05-cabinet", [-4.91, 1.37, -22.33], [-6.60, 1.30, -22.1], 47)]),
            ("courtyard", "writing", "02-writing/02-target-hero.png",
             ([5.65, 1.68, -11.18], [4.67, 1.20, -17.9], 68),
             [("04-stone-and-foliage", [5.79, 1.42, -14.41], [3.65, .65, -13.7], 53),
              ("05-reading-table", [5.69, 1.43, -13.83], [7.02, .76, -14.54], 48)]),
        ]
        for room, key, ref, view, details in rooms:
            folder = OUT / key
            open_room(browser, room)
            capture(browser, folder, "03-webgl-ui")
            browser.ev("document.body.classList.add('qa-hide-interface')")
            entrance_capture(browser, folder / "03-webgl.png", *view)
            for name, position, target, fov in details:
                entrance_capture(browser, folder / (name + ".png"), position, target, fov)
            triptych([("Target reference", ROOT / "docs/design-v32/reference" / ref),
                      ("Cycles OptiX", folder / "02-cycles.png"), ("Chrome WebGL", folder / "03-webgl.png")],
                     folder / (key + "-triptych.png"))
            browser.ev("document.body.classList.remove('qa-hide-interface')")
        browser.ev("document.body.classList.add('qa-hide-interface')")
        browser.set_viewport(900, 600)
        for room, (position, target, fov) in (CUTAWAYS | baseline.CUTAWAYS).items():
            browser.ev(f"__rizetQA.setCustomCutawayView({json.dumps(position)}, {json.dumps(target)}, {fov})")
            path = ROOT / "assets" / "spaces" / f"cutaway-{room}-v32.png"
            path.write_bytes(browser.shot_bytes("png"))
        assert not browser.errors and not browser.not_found, (browser.errors, browser.not_found)
    finally:
        browser.close()


def check_publication(browser, folder):
    browser.ev("__rizetQA.openRoomDrawer('notes')")
    browser.wait_js("document.querySelector('.room-drawer-panel').getAnimations().every(a=>a.playState==='finished')")
    assert browser.ev("""(() => {
      const row = document.querySelector('#roomDrawer .rd-featured-card');
      return getComputedStyle(row).borderRadius === '0px'
        && getComputedStyle(row).backgroundColor === 'rgba(0, 0, 0, 0)'
        && getComputedStyle(document.querySelector('#roomDrawerBody'),'::-webkit-scrollbar').width === '3px'
        && !!row.querySelector('.rd-note-question');
    })()""")
    capture(browser, folder, "12-notes-drawer")
    browser.press("#roomDrawerClose")
    shared_drift = baseline.check_shared_element(browser)
    nihao_regression(browser)
    open_room(browser, "courtyard")
    browser.ev("""__rizetQA.openReader({contentId:'essay-chat-to-workbench',collectionId:'courtyard',entryContext:'courtyard'})""")
    browser.wait_js("Boolean(document.querySelector('.article-d2-cover')?.naturalWidth)")
    browser.wait_js("document.querySelector('#readerShell').getAnimations().every(a=>a.playState==='finished')")
    assert browser.ev("""(() => {
      const cover = document.querySelector('.article-d2-cover');
      const rect = cover.getBoundingClientRect();
      const article = document.querySelector('#readerArticle');
      return Math.abs(rect.width / rect.height - cover.naturalWidth / cover.naturalHeight) < .025
        && getComputedStyle(cover).objectFit === 'contain'
        && getComputedStyle(article, '::-webkit-scrollbar').width === '3px';
    })()""")
    capture(browser, folder, "13-writing-reader")
    browser.press("#readerLayoutToggle")
    browser.wait_js("document.querySelector('#readerOverlay').dataset.layout === 'd1'")
    browser.press("#readerLayoutToggle")
    browser.wait_js("document.querySelector('#readerOverlay').dataset.layout === 'd3'")
    browser.press("#readerNextBtn")
    browser.wait_js("__rizetQA.state().activeReaderContentId === 'essay-agent-trust'")
    browser.press("#readerPrevBtn")
    browser.wait_js("__rizetQA.state().activeReaderContentId === 'essay-chat-to-workbench'")
    browser.press("#readerClose")
    browser.wait_room("courtyard")
    return shared_drift


def run_matrix(target):
    folder = OUT / target
    folder.mkdir(parents=True, exist_ok=True)
    browser = Browser(*TARGETS[target])
    metrics = {"viewport": [browser.w, browser.h], "frames": {}}
    try:
        metrics["coldMs"] = browser.navigate()
        metrics["renderer"] = gpu_name(browser)
        assert "Direct3D11" in metrics["renderer"] and "SwiftShader" not in metrics["renderer"]
        baseline.overview_motion(browser)
        capture(browser, folder, "01-overview")
        metrics["frames"]["overview"] = sample_frames(browser)
        metrics["entry"] = baseline.try_flight(browser, folder)
        assert browser.ev("document.querySelector('#doorstepHint').hidden")
        hero = capture(browser, folder, "04-welcome")
        assert hero_geometry(browser)["noTextClip"]
        metrics["heroAlpha"] = baseline.canvas_transparency(browser, hero)
        metrics["frames"]["foyer"] = sample_frames(browser)
        metrics["corridor"] = corridor_journey(browser, folder)
        assert set(WRITING) <= set(browser.state()["activeExhibits"])
        metrics["frames"]["writing"] = sample_frames(browser)
        capture(browser, folder, "09-writing")

        hint = "document.querySelector('.room-wheel-label')"
        browser.wait_js("!document.querySelector('#courtyardGuideNav').hidden")
        assert browser.ev(f"{hint}.textContent === '滚轮切换' && getComputedStyle({hint}).visibility === 'visible'")
        browser.wheel(155)
        browser.wait_room("courtyard")
        browser.wait_js(f"getComputedStyle({hint}).visibility === 'hidden'")
        assert browser.state()["courtyardGuide"]["index"] == 1
        stops = [browser.state()["camera"]]
        for stop in (2, 3):
            browser.wait_js("!document.querySelector('#courtyardGuideNav').hidden")
            browser.press(f".courtyard-guide-dot[data-room-stop='{stop}']")
            browser.wait_js(f"!__rizetQA.state().transitioning && __rizetQA.state().courtyardGuide.index === {stop}")
            stops.append(browser.state()["camera"])
        assert all(abs(a[0] - b[0]) < .02 and a[2] - b[2] > 1 for a, b in zip(stops, stops[1:]))
        metrics["writingStops"] = stops

        open_map(browser)
        metrics["leftSeam"] = baseline.verify_seam(browser, "notes", "left", "cutaway-notes-v32.png?v=32")
        metrics["rightSeam"] = baseline.verify_seam(browser, "courtyard", "right", "cutaway-courtyard-v32.png?v=32")
        browser.press(".spaces-map-room[data-room=notes]")
        browser.wait_room("notes")
        assert set(NOTES) <= set(browser.state()["activeExhibits"])
        capture(browser, folder, "11-notes")
        metrics["frames"]["notes"] = sample_frames(browser)
        metrics["sharedRestoreDriftM"] = check_publication(browser, folder)

        open_room(browser, "about")
        capture(browser, folder, "14-about")
        metrics["frames"]["about"] = sample_frames(browser)
        browser.press("#modeExplore")
        state_is(browser, "explore")
        browser.wait_js("!document.querySelector('#exploreKeys').hidden")
        keys = browser.ev("document.querySelector('#exploreKeys').textContent")
        assert all(key in keys for key in ("WASD", "Shift", "Space", "滚轮", "Esc")), keys
        capture(browser, folder, "15-explore")
        if browser.ev("Boolean(document.pointerLockElement)"):
            browser.escape()
            browser.wait_js("!document.pointerLockElement")
        browser.wait_js("Number(getComputedStyle(document.querySelector('#exploreKeys')).opacity) <= .50")
        metrics["frames"]["explore"] = sample_frames(browser)
        browser.wheel(140)
        browser.wait_js("__rizetQA.state().mode !== 'explore'")
        metrics["staticBytes"] = browser.ev("""performance.getEntriesByType('resource')
            .filter(r => r.name.startsWith(location.origin)).reduce((total, r) => total + r.encodedBodySize, 0)""")
        metrics["warmMs"] = browser.navigate()
        metrics["reducedMotion"] = baseline.reduced_motion(browser)
        assert min(value["fps"] for value in metrics["frames"].values()) >= 58, metrics["frames"]
        assert not browser.errors and not browser.not_found, (browser.errors, browser.not_found)
    except Exception:
        capture(browser, folder, "failure")
        raise
    finally:
        metrics["errors"] = browser.errors
        metrics["notFound"] = sorted(browser.not_found)
        (folder / "metrics.json").write_text(json.dumps(metrics, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        browser.close()
    print(f"PASS {target} · {json.dumps(metrics['frames'])}", flush=True)


def record_walkthrough():
    browser = Browser(*TARGETS["1440"])
    with tempfile.TemporaryDirectory(prefix="rizet-v32-video-") as temp:
        folder = Path(temp)
        recorder = None
        try:
            browser.navigate()
            recorder = baseline.Screencast(browser, folder)
            time.sleep(1)
            browser.press("#heroPrimaryAction")
            state_is(browser, "doorstep")
            time.sleep(.7)
            browser.press("#doorstepHint")
            state_is(browser, "guided")
            time.sleep(1.2)
            browser.wheel(700)
            time.sleep(1.3)
            pause_door(browser, "lab")
            time.sleep(.7)
            browser.press("#dpEnterBtn")
            browser.wait_room("lab")
            time.sleep(.8)
            open_room(browser, "courtyard")
            time.sleep(1)
            for stop in (1, 2, 3):
                browser.wait_js("!document.querySelector('#courtyardGuideNav').hidden")
                browser.press(f".courtyard-guide-dot[data-room-stop='{stop}']")
                browser.wait_room("courtyard")
                time.sleep(.4)
            browser.ev("__rizetQA.openReader({contentId:'essay-chat-to-workbench',collectionId:'courtyard'})")
            time.sleep(1.2)
            browser.press("#readerNextBtn")
            time.sleep(.85)
            browser.press("#readerClose")
            browser.wait_room("courtyard")
            open_room(browser, "notes")
            time.sleep(.8)
            browser.ev("__rizetQA.openRoomDrawer('notes')")
            time.sleep(1.2)
            browser.press("#roomDrawerClose")
            open_room(browser, "about")
            time.sleep(.7)
            browser.press("#modeExplore")
            state_is(browser, "explore")
            browser.ev("__rizetQA.exploreMoveKey('w',true)")
            time.sleep(.65)
            browser.ev("__rizetQA.exploreMoveKey('w',false)")
            browser.wheel(160)
            time.sleep(1)
            assert not browser.errors and not browser.not_found, (browser.errors, browser.not_found)
        finally:
            try:
                frames = recorder.stop() if recorder else []
            finally:
                browser.close()
        assert len(frames) >= 250, len(frames)
        manifest = folder / "frames.txt"
        duration = (max(.001, b[0] - a[0]) for a, b in zip(frames, frames[1:]))
        manifest.write_text("".join(f"file '{name}'\nduration {dt:.4f}\n"
                                    for (_, name), dt in zip(frames, duration))
                            + f"file '{frames[-1][1]}'\n", encoding="ascii")
        path = OUT / "rizet-spatial-3.2-walkthrough.mp4"
        subprocess.run([os.environ.get("RIZET_FFMPEG", FFMPEG), "-hide_banner", "-loglevel", "error",
                        "-y", "-f", "concat", "-safe", "0", "-i", str(manifest), "-r", "30",
                        "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
                        str(path)], check=True)
        print(f"VIDEO {path} · {len(frames)} compositor frames", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--entrance-gate", action="store_true")
    parser.add_argument("--target", choices=TARGETS, action="append")
    parser.add_argument("--video", action="store_true")
    parser.add_argument("--comparisons", action="store_true")
    args = parser.parse_args()
    if args.entrance_gate:
        entrance_gate()
    if args.comparisons:
        compare_and_render_cutaways()
    for target in args.target or (() if args.entrance_gate or args.video or args.comparisons else TARGETS):
        run_matrix(target)
    if args.video:
        record_walkthrough()
