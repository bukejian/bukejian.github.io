"""Required 3.3.3 browser regression gates. Keep existing assertions when extending this suite."""
import base64
import json
import math
import sys
import time
from contextlib import contextmanager

from qa_v30_full import at_foyer, enter_door, hero_geometry
from qa_v33_full import (
    Browser, DOORS, OUT, TARGETS, arm_room_exit, capture, centered_card,
    request_native_lock, sample_frames, save_json, serve, state_is, transfer, visit_stop,
)

EVIDENCE = OUT / "regression-lock"
ROOMS = {
    "lab": (-1, 3, "ai-workflow-delivery", "ai-workflow-delivery", "#roomDrawer [data-content-id=actape] .rd-action-primary", "actape"),
    "courtyard": (1, 1, "essay-agent-trust", "essay-agent-trust", "#roomDrawer [data-content-id=thought-01]", "thought-01"),
    "notes": (-1, 1, "note-ima-breakdown", "note-ima-breakdown", "#roomDrawer [data-content-id=note-ima-breakdown]", "note-ima-breakdown"),
    "about": (-1, 1, "about-archive", "about-me", ".rd-about-hero .rd-action-primary", "about-me"),
}
PORTRAIT = "/assets/rooms-v33/about-portrait-v33.png"
LAB_DOOR = "__rizetQA.state().doors.find(d => d.id === 'lab' && d.z === -10)"
SOUND_KEY = "rizet-spatial-sound"
GATES = (
    "Zero console, uncaught runtime and 404 errors",
    "Cold-transfer budget and desktop frame pacing",
    "Overview room names",
    "South entrance, welcome composite and blink",
    "Corridor watercolor, closing, room-facing surfaces and infinity portal",
    "Guided: four rooms, three reader routes and final-stop guard",
    "Explore: four walk-in rooms, unlocked, locked, hover and drawer reader routes",
    "Web Audio activation and persistent mute",
)


def frames(browser):
    result = sample_frames(browser)
    assert result["fps"] >= 57 and result["p95Ms"] <= 21, result
    return result


def cold_start(browser, metrics):
    hook = """window.__qaAudioNodes = 0;
      for (const name of ['createBufferSource', 'createOscillator']) {
        const original = AudioContext.prototype[name];
        AudioContext.prototype[name] = function (...args) {
          ++window.__qaAudioNodes;
          return original.apply(this, args);
        };
      }"""
    browser.call("Page.addScriptToEvaluateOnNewDocument", {"source": hook})
    browser.call("Network.setCacheDisabled", {"cacheDisabled": True})
    browser.navigate()
    assets = transfer(browser)
    size = sum(asset["transferSize"] for asset in assets)
    assert 0 < size <= 45_000_000, size
    assert any(asset["path"] == "/sound-foley.js?v=333" for asset in assets), assets
    assert browser.ev("RizetFoley.state === 'locked' && __qaAudioNodes === 0")
    metrics["coldTransferBytes"] = size
    metrics["fps"] = {"overview": frames(browser)}


def overview(browser, metrics):
    names = browser.ev("[...document.querySelectorAll('.arch-callout-code')].map(el => el.textContent)")
    assert names == ["01 / LAB & WORKS", "02 / THINKING", "03 / RESEARCH", "04 / ABOUT"], names
    copy = browser.ev("document.querySelector('#overviewCallouts').textContent")
    assert not any(word in copy.lower() for word in ("writing", "notes", "产品拆解室", "学习与记录")), copy
    metrics["overviewNames"] = names
    browser.press(".arch-callout[data-room=lab]")
    browser.wait_js("__rizetQA.state().overviewPreviewOpen")
    browser.wait_js("RizetFoley.state === 'running' && __qaAudioNodes > 0")
    browser.escape()
    browser.wait_js("!__rizetQA.state().overviewPreviewOpen")
    capture(browser, EVIDENCE, "01-overview-sound-toggle")


def welcome(browser, metrics):
    enter_door(browser)
    state_is(browser, "doorstep")
    browser.wait_js("__rizetQA.state().entranceDoors.angleDeg === 26")
    browser.press("#doorstepEnter")
    at_foyer(browser)
    assert hero_geometry(browser)["noTextClip"]
    assert browser.state()["entranceDoors"]["angleDeg"] > 75
    metrics["fps"]["foyer"] = frames(browser)
    samples = browser.ev("""new Promise((resolve, reject) => {
      const canvas = document.querySelector('#heroHostCanvas');
      const ctx = canvas.getContext('2d');
      const start = performance.now();
      const samples = [];
      let open, closed;
      const crop = (x, y, width, height) => Array.from(ctx.getImageData(x,y,width,height).data);
      function frame(now) {
        const {eye, scarf} = __rizetQA.state().heroCollage;
        const snapshot = () => ({
          now, scarf, png: canvas.toDataURL(),
          pixels: {corners: [[0,0],[508,0],[0,997],[508,997]].map(([x,y]) => crop(x,y,1,1)[3]),
            trousers: crop(240,841,72,8) }
        });
        if (eye === 0 && !open) open = snapshot();
        if (eye > 0 || samples.length) {
          samples.push([now, eye]);
          if (eye === 1 && !closed) closed = snapshot();
          if (eye === 0) return resolve({open, closed, samples});
        }
        if (now - start > 6800) return reject(new Error('No complete welcome blink'));
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
    })""")
    open_eye, closed_eye = samples["open"], samples["closed"]
    assert open_eye and closed_eye, samples["samples"]
    assert open_eye["pixels"]["corners"] == closed_eye["pixels"]["corners"] == [0] * 4
    trousers = open_eye["pixels"]["trousers"]
    assert any(trousers[3::4]) and trousers == closed_eye["pixels"]["trousers"]
    assert abs(open_eye["scarf"] - closed_eye["scarf"]) > .001
    eye = [row[1] for row in samples["samples"]]
    peak = eye.index(1)
    duration = samples["samples"][-1][0] - samples["samples"][0][0]
    assert 110 <= duration <= 195, samples["samples"]
    assert any(0 < value < 1 for value in eye[:peak]) and any(0 < value < 1 for value in eye[peak:])
    assert eye[:peak] == sorted(eye[:peak]) and eye[peak:] == sorted(eye[peak:], reverse=True), eye
    for name, sample in (("02-host-eye-open", open_eye), ("03-host-eye-closed", closed_eye)):
        (EVIDENCE / f"{name}.png").write_bytes(base64.b64decode(sample["png"].split(",")[1]))
    metrics["blink"] = {"frameDurationMs": round(duration, 2), "envelope": eye}
    capture(browser, EVIDENCE, "03a-welcome")


def turn(browser, yaw, pitch):
    state = browser.state()["explore"]
    dy = math.remainder(state["yaw"] - yaw, 2 * math.pi)
    dp = state["pitch"] - pitch
    actual_yaw = state["yaw"] - dy
    browser.ev(f"__rizetQA.exploreTurn({dy / .0022}, {dp / .0022})")
    browser.wait_js(f"""(() => {{
      const {{yaw,pitch}} = __rizetQA.state().explore;
      return Math.abs(yaw - {actual_yaw}) < .005 && Math.abs(pitch - {pitch}) < .005;
    }})()""")


@contextmanager
def held(browser, key):
    code = "Key" + key.upper()
    event = {"key": key, "code": code, "windowsVirtualKeyCode": ord(key.upper())}
    browser.call("Input.dispatchKeyEvent", {"type": "rawKeyDown", **event})
    try:
        yield
    finally:
        browser.call("Input.dispatchKeyEvent", {"type": "keyUp", **event})


def corridor(browser, metrics):
    browser.ev("__rizetQA.setGuidedZ(-10.1)")
    browser.wait_js("__rizetQA.state().foyerPassedOnce")
    browser.ev("__rizetQA.setGuidedZ(-5.19)")
    time.sleep(.54)
    assert browser.ev(f"{LAB_DOOR}.cardReveal === 0 && !{LAB_DOOR}.cardVisible")
    browser.ev(f"""window.__qaDoorReveal = new Promise(resolve => {{
      __rizetQA.setGuidedZ(-5.2);
      const frames = [];
      const start = performance.now();
      function frame(now) {{
        frames.push([now, {LAB_DOOR}]);
        if (frames.at(-1)[1].cardReveal === 1 || now - start > 800) resolve(frames);
        else requestAnimationFrame(frame);
      }}
      requestAnimationFrame(frame);
    }}); true""")
    browser.wait_js(f"{LAB_DOOR}.cardReveal > .12 && {LAB_DOOR}.cardReveal < .80")
    capture(browser, EVIDENCE, "04-door-watercolor-4.8m")
    reveal = browser.ev("__qaDoorReveal")
    assert abs(reveal[-1][1]["ahead"] - 4.8) < .001, reveal[-1]
    assert any(.1 < door["cardReveal"] < .9 for _, door in reveal), reveal
    elapsed = reveal[-1][0] - reveal[0][0]
    assert 450 <= elapsed <= 550 and reveal[-1][1]["cardReveal"] == 1, elapsed
    assert 1.46 <= reveal[-1][1]["cardHeight"] <= 1.52
    metrics["doorRevealMs"] = round(elapsed, 2)
    browser.wait_js(f"{LAB_DOOR}.cardTime > .35")
    capture(browser, EVIDENCE, "05-door-brass-breath")
    metrics["fps"]["corridor"] = frames(browser)

    browser.ev(f"""window.__qaDoorPass = new Promise(resolve => {{
      const start = performance.now();
      const samples = [];
      function frame(now) {{
        const door = {LAB_DOOR};
        samples.push(door);
        if (door.ahead < -.2 || now - start > 2400) resolve(samples);
        else requestAnimationFrame(frame);
      }}
      requestAnimationFrame(frame);
    }}); true""")
    browser.wheel(850)
    passed = browser.ev("__qaDoorPass")
    parallel = min(passed, key=lambda door: abs(door["ahead"]))
    assert abs(parallel["ahead"]) < .12 and parallel["angle"] < 3, parallel
    assert any(door["ahead"] > 1.8 and door["angle"] > 25 for door in passed)
    metrics["guidedParallel"] = parallel
    browser.ev("__rizetQA.setGuidedZ(-10)")
    browser.wait_js(f"{LAB_DOOR}.angle < .15 && !{LAB_DOOR}.cardVisible")
    browser.ev("__rizetQA.setInspectionCamera([0,1.60,-10],[-2.06,1.48,-10],56)")
    try:
        capture(browser, EVIDENCE, "06-door-parallel-closed")
    finally:
        browser.ev("__rizetQA.releaseInspectionCamera()")

    # Approach the north side of Lab facing back toward the door, then turn away.
    browser.ev("__rizetQA.setGuidedZ(-14.65); __rizetQA.setNavMode('explore', true, {requestLock:false})")
    state_is(browser, "explore")
    assert browser.ev(f"{LAB_DOOR}.ahead < 0 && !{LAB_DOOR}.cardVisible")
    turn(browser, math.atan2(2.06, -4.65), 0)
    browser.wait_js(f"{LAB_DOOR}.cardReveal === 1")
    assert browser.ev(f"{LAB_DOOR}.angle < .15")
    capture(browser, EVIDENCE, "07-explore-door-from-behind")
    turn(browser, 0, 0)
    browser.wait_js(f"!{LAB_DOOR}.cardVisible")
    turn(browser, math.atan2(2.06, -4.65), 0)
    browser.wait_js(f"{LAB_DOOR}.cardReveal === 1")
    with held(browser, "s"):
        browser.wait_js("__rizetQA.state().camera[2] < -16.3")
    browser.wait_js(f"!{LAB_DOOR}.cardVisible")

    # A straight walking path crosses the door's z without stepping toward it.
    browser.ev("__rizetQA.setGuidedZ(-7); __rizetQA.setNavMode('explore', true, {requestLock:false})")
    with held(browser, "w"):
        browser.wait_js(f"{LAB_DOOR}.ahead < .03")
        angle = browser.ev(f"{LAB_DOOR}.angle")
        assert angle < 3, angle
    metrics["explorePassAngle"] = angle

    browser.ev("__rizetQA.setGuidedZ(-25.16)")
    browser.wheel(400)
    browser.wait_js("__rizetQA.state().loopPortals.some(p => Math.abs(p.z + 30.72) < .01 && p.angle > 78)")
    browser.wheel(1090)
    browser.wait_js("__rizetQA.state().camera[2] < -34.4 && __rizetQA.state().loopPortals.some(p => Math.abs(p.z + 30.72) < .01 && p.angle < 2)")
    metrics["guidedPastLoopZ"] = browser.state()["camera"][2]


def hover_exhibit(browser, exhibit):
    point = browser.ev(f"__rizetQA.projectExhibit({json.dumps(exhibit)})")
    assert point, (exhibit, browser.state()["camera"])
    browser.move(point["x"], point["y"])
    browser.wait_js(f"__rizetQA.state().hoveredExhibit === {json.dumps(exhibit)}")
    return point["x"], point["y"]


def reader_round_trip(browser, room, content, activate, evidence=None):
    before = browser.state()
    activate()
    browser.wait_js(f"""(() => {{
      const s = __rizetQA.state();
      return !document.querySelector('#readerOverlay').hidden && s.activeReaderContentId === {json.dumps(content)}
        && !s.sharedTransitionActive;
    }})()""")
    browser.wait_js("""(() => {
      const article = document.querySelector('#readerArticle');
      const cover = article.querySelector('.article-d2-cover, .article-cover');
      return article.querySelector('#readerTitle')?.textContent.trim() && cover?.naturalWidth > 0;
    })()""")
    if room == "about":
        images = browser.ev("""[...document.querySelectorAll('#readerArticle .article-d2-cover, #readerArticle .article-cover')]
          .map(img => new URL(img.currentSrc).pathname)""")
        assert images == [PORTRAIT], images
    if evidence:
        capture(browser, EVIDENCE, evidence)
    browser.press("#readerClose")
    browser.wait_js(f"""(() => {{
      const s = __rizetQA.state();
      return !s.reading && !s.transitioning && !s.sharedTransitionActive
        && s.mode === {json.dumps(before["mode"])} && s.room === {json.dumps(room)};
    }})()""")
    after = browser.state()
    drift = math.dist(before["camera"], after["camera"])
    angle = math.degrees(math.acos(max(-1, min(1, sum(a * b for a, b in zip(before["direction"], after["direction"]))))))
    assert drift < .025 and angle < 1.2 and abs(before["fov"] - after["fov"]) < .01, (room, content, drift, angle)
    if before["mode"] == "explore":
        assert math.dist(before["explore"]["feetPos"], after["explore"]["feetPos"]) < .005, (before, after)
    return {"content": content, "driftM": round(drift, 5), "angleDeg": round(angle, 4)}


def drawer_route(browser, room, selector, content, snapshot=False):
    browser.press("#roomBrowse")
    browser.wait_js(f"document.querySelector('#roomDrawer').dataset.room === '{room}' && !document.querySelector('#roomDrawer').hidden")
    time.sleep(.36)
    browser.ev(f"document.querySelector({json.dumps(selector)}).scrollIntoView({{block:'center'}})")
    if snapshot:
        capture(browser, EVIDENCE, "08-about-cotton-drawer")
    return reader_round_trip(browser, room, content, lambda: browser.press(selector))


def guided(browser, metrics):
    browser.press("#modeGuided")
    results = {}
    for room, (_, stop, exhibit, content, selector, item) in ROOMS.items():
        centered_card(browser, room)
        browser.press("#dpEnterBtn")
        browser.wait_room(room)
        assert not any(door["cardVisible"] for door in browser.state()["doors"])
        visit_stop(browser, room, stop)
        if room == "about":
            metrics["fps"]["about"] = frames(browser)
        point = hover_exhibit(browser, exhibit)
        direct = reader_round_trip(browser, room, content, lambda: browser.click(*point),
                                   "09-about-portrait" if room == "about" else None)
        hover_exhibit(browser, exhibit)
        hover = reader_round_trip(browser, room, content, lambda: browser.press("#objectTagBtn"))
        drawer = drawer_route(browser, room, selector, item, snapshot=room == "about")
        final_stop = browser.state()["roomGuide"]["count"] - 1
        visit_stop(browser, room, final_stop)
        arm_room_exit(browser, room)
        results[room] = {"direct": direct, "hover": hover, "drawer": drawer}
        browser.press("#roomBack")
        state_is(browser, "guided")
    metrics["guided"] = results


def explore(browser, metrics):
    results = {}
    for room, (side, _, exhibit, content, selector, item) in ROOMS.items():
        browser.ev(f"__rizetQA.setGuidedZ({DOORS[room]}); __rizetQA.setNavMode('explore', true, {{requestLock:false}})")
        browser.wait_js("__rizetQA.state().mode === 'explore' && __rizetQA.state().room === null")
        turn(browser, -side * math.pi / 2, 0)
        with held(browser, "w"):
            browser.wait_js(f"__rizetQA.state().explore.zoneId === '{room}' && Math.abs(__rizetQA.state().camera[0]) > 3.05")
        browser.wait_js("Math.hypot(...__rizetQA.state().explore.vel) < .01")
        assert not any(door["cardVisible"] for door in browser.state()["doors"])
        world = browser.ev(f"__rizetQA.exhibitWorldPoint({json.dumps(exhibit)})")
        assert world, (room, exhibit, browser.state()["activeExhibits"])
        dx, dy, dz = (target - current for target, current in zip(world, browser.state()["camera"]))
        turn(browser, math.atan2(-dx, -dz), math.atan2(dy, math.hypot(dx, dz)))
        if room == "lab":
            metrics["fps"]["explore"] = frames(browser)
        point = hover_exhibit(browser, exhibit)
        direct = reader_round_trip(browser, room, content, lambda: browser.click(*point), f"10-explore-{room}-reader")
        hover_exhibit(browser, exhibit)
        hover = reader_round_trip(browser, room, content, lambda: browser.press("#objectTagBtn"))
        drawer = drawer_route(browser, room, selector, item)
        assert request_native_lock(browser), f"{room}: native pointer lock unavailable"
        browser.wait_js("document.querySelector('#exploreCrosshair').classList.contains('is-interactive')")
        locked = reader_round_trip(browser, room, content, lambda: browser.click(browser.w / 2, browser.h / 2))
        browser.wait_js("!document.pointerLockElement")
        turn(browser, -side * math.pi / 2, 0)
        with held(browser, "s"):
            browser.wait_js("""__rizetQA.state().explore.zoneId === 'corridor'
              && __rizetQA.state().room === null && Math.abs(__rizetQA.state().camera[0]) < 1.8""")
        assert browser.ev("document.querySelector('#roomBar').hidden && !document.body.dataset.room")
        results[room] = {"direct": direct, "hover": hover, "drawer": drawer, "crosshair": locked}
    assert any(url.endswith(PORTRAIT) for url in browser.requests)
    assert not any("about-portrait-hero.png" in url or "about-3d-portrait-hero.png" in url
                   or "/about-v30.glb" in url for url in browser.requests)
    metrics["explore"] = results


def sound_toggle(browser, metrics):
    browser.ev("__rizetQA.returnToOverview()")
    state_is(browser, "overview")
    before = browser.ev("__qaAudioNodes")
    browser.press("#soundToggle")
    assert browser.ev(f"""document.querySelector('#soundToggle').getAttribute('aria-pressed') === 'false'
      && localStorage.getItem('{SOUND_KEY}') === 'off'""")
    browser.press("#spacesBtn")
    browser.wait_js("__rizetQA.state().spacesOpen")
    time.sleep(.2)
    assert browser.ev("__qaAudioNodes") == before
    browser.navigate(reduced=True)
    assert browser.ev("document.querySelector('#soundToggle').getAttribute('aria-pressed') === 'false' && RizetFoley.state === 'locked'")
    browser.press("#soundToggle")
    browser.wait_js(f"""localStorage.getItem('{SOUND_KEY}') === 'on'
      && document.querySelector('#soundToggle').getAttribute('aria-pressed') === 'true'
      && RizetFoley.state === 'running'""")
    browser.press("#spacesBtn")
    browser.wait_js("__qaAudioNodes > 0")
    metrics["audio"] = {"mutedSilence": True, "persistedAfterReload": True, "runsWithReducedMotion": True}


def main():
    if not __debug__:
        sys.exit("The required regression lock must run with Python assertions enabled.")
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    (EVIDENCE / "failure.jpg").unlink(missing_ok=True)
    metrics = {"gatesPassed": []}
    workflows = (cold_start, overview, welcome, corridor, guided, explore, sound_toggle)
    with serve():
        browser = Browser(*TARGETS["chrome-1440"])
        try:
            for gate, run in enumerate(workflows, start=2):
                print(f"RUN  {gate}/8 {GATES[gate-1]}", flush=True)
                run(browser, metrics)
                metrics["gatesPassed"].append(gate)
                print(f"PASS {gate}/8 {GATES[gate-1]}", flush=True)
            browser.ev("true")
            assert not browser.errors and not browser.not_found, (browser.errors, browser.not_found)
            metrics["gatesPassed"].insert(0, 1)
            assert metrics["gatesPassed"] == list(range(1, 9))
            print(f"PASS 1/8 {GATES[0]}", flush=True)
        except Exception:
            capture(browser, EVIDENCE, "failure")
            raise
        finally:
            metrics["errors"] = browser.errors
            metrics["notFound"] = sorted(browser.not_found)
            save_json(EVIDENCE / "metrics.json", metrics)
            browser.close()
    print("PASS all 8 regression gates", flush=True)


if __name__ == "__main__":
    main()
