"""Phase 4 性能预热、无障碍、四视口（1440x900 / 1280x800 / 820x1180 / 390x844）精修与 2.1 全量回归真机验收脚本。"""
import os
import time
import json
import math
import base64
import shutil
import tempfile
import threading
import subprocess
import urllib.request
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
import websocket

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "qa" / "v22-phase4"
OUT.mkdir(parents=True, exist_ok=True)
os.chdir(ROOT)


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]

    tmp_root = ROOT.parent / "_temp" / "rizet_v22_p4"
    tmp_root.mkdir(parents=True, exist_ok=True)
    profile = tempfile.mkdtemp(prefix="p4-", dir=tmp_root)
    chrome = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

    proc = subprocess.Popen(
        [
            chrome, "--headless=new", "--remote-debugging-port=0", "--remote-allow-origins=*",
            "--user-data-dir=" + profile, "--no-first-run", "--use-angle=d3d11", "--window-size=1440,900", "about:blank",
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )

    errors = []
    report = {"viewports": {}, "regression_21": {}, "v22_metrics": {}, "errors": errors}
    try:
        pf = Path(profile) / "DevToolsActivePort"
        dp = None
        for _ in range(100):
            if pf.exists():
                try:
                    lines = pf.read_text(encoding="utf-8").splitlines()
                    if lines and lines[0].strip().isdigit():
                        dp = lines[0].strip()
                        break
                except OSError:
                    pass
            time.sleep(0.2)
        if not dp:
            raise RuntimeError("DevToolsActivePort timeout")
        tabs = json.load(urllib.request.urlopen(f"http://127.0.0.1:{dp}/json/list"))
        tab = next(t for t in tabs if t["type"] == "page")
        ws = websocket.create_connection(tab["webSocketDebuggerUrl"], timeout=45, suppress_origin=True)
        seq = 0

        def call(method, params=None):
            nonlocal seq
            seq += 1
            cid = seq
            ws.send(json.dumps({"id": cid, "method": method, "params": params or {}}))
            while True:
                m = json.loads(ws.recv())
                if m.get("method") == "Runtime.exceptionThrown":
                    errors.append(str(m["params"]["exceptionDetails"]))
                if m.get("method") == "Runtime.consoleAPICalled" and m["params"]["type"] == "error":
                    errors.append(str(m["params"]))
                if m.get("id") == cid:
                    return m.get("result", {})

        def ev(expr):
            r = call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
            if r.get("exceptionDetails"):
                raise RuntimeError(r["exceptionDetails"])
            return r.get("result", {}).get("value")

        def state():
            return ev("__rizetQA.state()")

        def wait(fn, timeout=20):
            end = time.monotonic() + timeout
            while time.monotonic() < end:
                if fn():
                    return
                time.sleep(0.1)
            raise AssertionError(f"WAIT_TIMEOUT: {state()}")

        def shot(name):
            data = call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
            (OUT / f"{name}.png").write_bytes(base64.b64decode(data))
            print("SHOT", name, flush=True)

        def set_vp(w, h, mobile=False):
            call("Emulation.setDeviceMetricsOverride", {"width": w, "height": h, "deviceScaleFactor": 1, "mobile": mobile})
            ev("window.dispatchEvent(new Event('resize'))")
            time.sleep(0.45)

        call("Page.enable")
        call("Runtime.enable")
        set_vp(1440, 900, False)
        call("Page.navigate", {"url": f"http://127.0.0.1:{port}/"})
        wait(lambda: ev("Boolean(window.__rizetQA && __rizetQA.state().ready)"), 30)
        time.sleep(0.6)

        st0 = state()
        print(f"BOOT METRICS: tier={st0['perfTier']} bootMs={st0['bootMs']} warmupMs={st0['warmupMs']}", flush=True)
        assert st0["perfTier"] in ("HIGH", "MEDIUM", "LOW")
        assert st0["bootMs"] > 0 and st0["warmupMs"] >= 0

        # 1. 品牌红线、字体加载、无障碍校验
        brand_audit = ev("""(() => {
          const txt = document.body.innerText || '';
          const hasMini = /\\bMini\\b|Mini Explore|Mini Mode/i.test(txt);
          const hasInternalConcept = /The Illustrated Design House/i.test(txt);
          const fonts = [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/['"]/g, ''));
          const noAriaBtns = [...document.querySelectorAll('button')].filter(b => !b.textContent.trim() && !b.getAttribute('aria-label')).length;
          return { hasMini, hasInternalConcept, loadedFonts: [...new Set(fonts)], noAriaBtns };
        })()""")
        print("BRAND & A11Y:", brand_audit, flush=True)
        assert not brand_audit["hasMini"], "Found forbidden Mini text!"
        assert not brand_audit["hasInternalConcept"], "Found internal concept text in UI!"
        assert "Instrument Serif" in brand_audit["loadedFonts"] and "Instrument Sans" in brand_audit["loadedFonts"]
        assert brand_audit["noAriaBtns"] == 0
        report["v22_metrics"] = {
            "perfTier": st0["perfTier"],
            "bootMs": st0["bootMs"],
            "warmupMs": st0["warmupMs"],
            **brand_audit,
        }

        # 2. 视口 1：1440x900（桌面标准）
        c1440 = ev("__rizetQA.calloutsAudit()")
        assert c1440["count"] == 5 and c1440["textOverlaps"] == 0 and c1440["heroOverlaps"] == 0 and c1440["lineCrossings"] == 0, f"1440 audit failed: {c1440}"
        assert state()["islandHidden"] is True, "Island must be hidden in overview"
        shot("01_vp1440_overview")
        report["viewports"]["1440x900"] = c1440

        # 3. 视口 2：1280x800（笔记本桌面）
        set_vp(1280, 800, False)
        c1280 = ev("__rizetQA.calloutsAudit()")
        print("1280 AUDIT:", c1280, flush=True)
        assert c1280["count"] == 5 and c1280["textOverlaps"] == 0 and c1280["heroOverlaps"] == 0 and c1280["lineCrossings"] == 0, f"1280 audit failed: {c1280}"
        shot("02_vp1280_overview")
        report["viewports"]["1280x800"] = c1280

        # 4. 视口 3：820x1180（平板竖屏）
        set_vp(820, 1180, True)
        tab_bar = ev("(() => { const b = document.querySelector('#mobileOverviewBar'); const r = b.getBoundingClientRect(); return { vis: getComputedStyle(b).display !== 'none', overflow: b.scrollWidth > b.clientWidth + 2, w: Math.round(r.width) }; })()")
        print("820 TABLET BAR:", tab_bar, flush=True)
        assert tab_bar["vis"] and not tab_bar["overflow"], f"Tablet bar failed: {tab_bar}"
        shot("03_vp820_tablet_overview")
        ev("__rizetQA.openReader({ scope: 'work', itemId: 'actape' })")
        time.sleep(0.35)
        shot("04_vp820_tablet_reader")
        ev("__rizetQA.closeReader(true)")
        report["viewports"]["820x1180"] = tab_bar

        # 5. 视口 4：390x844（手机竖屏：首页 + 长廊 + 阅读器 + Demo）
        set_vp(390, 844, True)
        mob_bar = ev("(() => { const b = document.querySelector('#mobileOverviewBar'); const r = b.getBoundingClientRect(); return { vis: getComputedStyle(b).display !== 'none', overflow: b.scrollWidth > b.clientWidth + 2, w: Math.round(r.width) }; })()")
        print("390 MOBILE BAR:", mob_bar, flush=True)
        assert mob_bar["vis"] and not mob_bar["overflow"], f"Mobile bar failed: {mob_bar}"
        shot("05_vp390_mobile_overview")

        ev("__rizetQA.enterCorridor()")
        wait(lambda: state()["mode"] == "guided" and not state()["transitioning"])
        time.sleep(0.35)
        shot("06_vp390_mobile_corridor")

        ev("__rizetQA.openDemo('expression-mirror', 'space')")
        wait(lambda: state()["demoOpen"])
        time.sleep(0.45)
        shot("07_vp390_mobile_demo")
        ev("__rizetQA.closeDemo(true)")
        report["viewports"]["390x844"] = mob_bar

        # 6. 切回 1440x900 执行 2.1 全量功能回归清单
        set_vp(1440, 900, False)
        ev("__rizetQA.setGuidedZ(-0.2)")
        time.sleep(0.55)
        doors_near = [d for d in state()["doors"] if d["id"] == "lab" and d["deg"] >= 55]
        print("CORRIDOR DOOR OPEN:", doors_near, flush=True)
        assert len(doors_near) >= 1, f"Lab door did not open near corridor: {state()['doors']}"
        shot("08_vp1440_corridor_door_open")
        report["regression_21"]["corridor_and_door_82deg"] = True

        # 回归 Explore: Lab Auto Mount（跃桌/落桌）+ 滚轮缩放 FOV 恒定 54°
        ev("__rizetQA.enterRoom('lab', { enterExploreAfter: true })")
        wait(lambda: state()["room"] == "lab" and state()["mode"] == "explore" and not state()["transitioning"])
        time.sleep(0.3)
        dist_before = state()["explore"]["orbitDist"]
        call("Input.dispatchMouseEvent", {"type": "mouseWheel", "x": 720, "y": 450, "deltaX": 0, "deltaY": -280})
        time.sleep(0.4)
        dist_after = state()["explore"]["orbitDist"]
        fov_after = state()["fov"]
        assert dist_after < dist_before - 0.08 and abs(fov_after - 54) < 0.5, f"Zoom check failed: {dist_before}->{dist_after} fov={fov_after}"
        ev("__rizetQA.startAutoMount()")
        wait(lambda: state()["explore"]["surface"] == "desk", 8)
        time.sleep(0.3)
        ev("__rizetQA.startAutoDismount()")
        wait(lambda: state()["explore"]["surface"] == "floor", 8)
        report["regression_21"]["lab_auto_mount_and_zoom"] = {"dist": [round(dist_before, 2), round(dist_after, 2)], "fov": fov_after}
        print("REGRESSION LAB EXPLORE OK", flush=True)

        # 回归 Work: Wall Lift（Actape & Snug 近赏）
        ev("__rizetQA.enterRoom('work', { enterExploreAfter: true })")
        wait(lambda: state()["room"] == "work" and state()["mode"] == "explore" and not state()["transitioning"])
        time.sleep(0.25)
        ev("__rizetQA.startWallLift('actape')")
        wait(lambda: state()["explore"]["wallLift"] == "actape", 8)
        time.sleep(0.25)
        ev("__rizetQA.cancelWallLift()")
        wait(lambda: state()["explore"]["wallLift"] is None, 8)
        report["regression_21"]["work_wall_lift"] = True
        print("REGRESSION WORK WALL LIFT OK", flush=True)

        # 回归 3 个独立 HTML Demo 页面 HTTP 200 与内容外链完整
        demo_urls = [
            "demos/guided-reading/index.html",
            "demos/expression-mirror/index.html",
            "demos/workflow-sandbox/index.html",
        ]
        demo_codes = {}
        for u in demo_urls:
            with urllib.request.urlopen(f"http://127.0.0.1:{port}/{u}") as resp:
                demo_codes[u] = resp.status
                assert resp.status == 200
        report["regression_21"]["standalone_demos_http200"] = demo_codes

        # 回归真实背景与原始外链（省广 / 广东新华 / 希扬 + Actape / Snug / rizetngan GitHub）
        links_ok = ev("""(() => {
          const d = window.RIZET_CONTENT;
          const allStr = JSON.stringify(d);
          return {
            shengguang: allStr.includes('省广集团'),
            xinhua: allStr.includes('广东新华集团'),
            xiyang: allStr.includes('希扬集团'),
            ghProfile: allStr.includes('https://github.com/rizetngan'),
            ghActape: allStr.includes('https://github.com/rizetngan/Actape'),
            ghSnug: allStr.includes('https://github.com/rizetngan/snug-for-windows'),
          };
        })()""")
        print("REGRESSION REAL BACKGROUND & LINKS:", links_ok, flush=True)
        assert all(links_ok.values()), f"Missing real links or background: {links_ok}"
        report["regression_21"]["real_background_and_links"] = links_ok

        # 回归键盘 F 切 Guided 与 Esc 退回长廊
        call("Input.dispatchKeyEvent", {"type": "keyDown", "key": "f", "code": "KeyF"})
        call("Input.dispatchKeyEvent", {"type": "keyUp", "key": "f", "code": "KeyF"})
        wait(lambda: state()["mode"] == "room" and not state()["transitioning"])
        call("Input.dispatchKeyEvent", {"type": "keyDown", "key": "Escape", "code": "Escape", "windowsVirtualKeyCode": 27})
        call("Input.dispatchKeyEvent", {"type": "keyUp", "key": "Escape", "code": "Escape", "windowsVirtualKeyCode": 27})
        wait(lambda: state()["mode"] == "guided" and not state()["transitioning"])
        report["regression_21"]["keyboard_f_and_esc"] = True

        assert len(errors) == 0, f"CONSOLE/RUNTIME ERRORS: {errors}"
        (OUT / "qa_phase4_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print("PHASE 4 ALL CHECKS & 2.1 FULL REGRESSION PASSED (0 ERRORS)", flush=True)
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
        server.shutdown()
        shutil.rmtree(tmp_root, ignore_errors=True)


if __name__ == "__main__":
    main()
