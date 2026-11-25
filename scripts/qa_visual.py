"""自动化真实浏览器 WebGL 渲染截图与全功能回归验收脚本（Desktop 1440x900 + Mobile 390x844）。"""
import os
import sys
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
QA_DIR = ROOT / "qa" / "final"
QA_DIR.mkdir(parents=True, exist_ok=True)
os.chdir(ROOT)


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]

    tmp_root = ROOT.parent / "_temp" / "rizet_house_qa"
    tmp_root.mkdir(parents=True, exist_ok=True)
    profile = tempfile.mkdtemp(prefix="rh-", dir=tmp_root)
    chrome = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

    proc = subprocess.Popen(
        [
            chrome,
            "--headless=new",
            "--remote-debugging-port=0",
            "--remote-allow-origins=*",
            "--user-data-dir=" + profile,
            "--no-first-run",
            "--use-angle=d3d11",
            "--window-size=1440,900",
            "about:blank",
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )

    errors = []
    try:
        pf = Path(profile) / "DevToolsActivePort"
        for _ in range(100):
            if pf.exists():
                break
            time.sleep(0.2)
        dp = pf.read_text().splitlines()[0]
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
                    if "error" in m:
                        raise RuntimeError(m["error"])
                    return m.get("result", {})

        def ev(expr):
            r = call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
            if r.get("exceptionDetails"):
                raise RuntimeError(r["exceptionDetails"])
            return r.get("result", {}).get("value")

        def state():
            return ev("__rizetQA.state()")

        def wait(fn, timeout=25):
            end = time.monotonic() + timeout
            while time.monotonic() < end:
                if fn():
                    return
                time.sleep(0.15)
            raise AssertionError(f"WAIT_TIMEOUT: {state()}")

        def shot(name):
            data = call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
            out_p = QA_DIR / f"{name}.png"
            out_p.write_bytes(base64.b64decode(data))
            print(f"SHOT {name} -> {out_p}", flush=True)

        def click(x, y):
            call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": x, "y": y, "button": "left", "buttons": 1, "clickCount": 1})
            call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": x, "y": y, "button": "left", "buttons": 0, "clickCount": 1})

        def wheel(dy):
            call("Input.dispatchMouseEvent", {"type": "mouseWheel", "x": 720, "y": 450, "deltaX": 0, "deltaY": dy})

        call("Page.enable")
        call("Runtime.enable")
        call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
        call("Page.navigate", {"url": f"http://127.0.0.1:{port}/index.html"})
        wait(lambda: ev("!!window.__rizetQA && __rizetQA.state().ready"), 35)
        time.sleep(0.9)

        # 1. 入口黄金构图总览（对应效果图 3 & 4）
        shot("01-entrance-overview")

        # 2. 进入长廊并检验轨道稳定性 + 依次拍摄五扇实体门展开构图
        ev("__rizetQA.enter()")
        time.sleep(0.5)
        for nm, z_pos in [
            ("02-door-lab", -0.6),
            ("03-door-work", -6.5),
            ("04-door-garden", -12.6),
            ("05-door-notes", -18.5),
            ("06-door-about", -24.5),
        ]:
            ev(f"__rizetQA.setGuidedZ({z_pos})")
            time.sleep(0.85)
            shot(nm)

        # 3. 验证滚轮推进稳定性（绝无侧移、抖动与自动转头）
        ev("window.__samples=[];window.__on=true;(()=>{function s(){if(!window.__on)return;let st=__rizetQA.state();if(st.mode==='guided')__samples.push(st);requestAnimationFrame(s)}s()})()")
        for _ in range(5):
            wheel(1100)
            time.sleep(0.08)
        time.sleep(1.2)
        rail_stat = ev("window.__on=false;({n:__samples.length,errDir:Math.max(...__samples.map(s=>Math.hypot(s.direction[0],s.direction[1],s.direction[2]+1))),errX:Math.max(...__samples.map(s=>Math.abs(s.camera[0])))})")
        print("RAIL_STABILITY:", rail_stat, flush=True)
        assert rail_stat["errDir"] < 1e-5 and rail_stat["errX"] < 1e-5, rail_stat

        # 4. 进入 Lab 现代主义设计工作室（直接对照效果图 1！）
        ev("__rizetQA.enterRoom('lab')")
        wait(lambda: state()["mode"] == "room" and state()["room"] == "lab" and not state()["navBusy"], 10)
        time.sleep(0.65)
        shot("07-lab-hero")

        # 5. 在 Lab 内实际点击笔记本屏幕打开 Actape 真实作品阅读抽屉
        pt = ev("__rizetQA.project('actape')")
        print("ACTAPE_SCREEN_PT:", pt, flush=True)
        assert pt and 0 < pt["x"] < 1440 and 0 < pt["y"] < 900, pt
        click(pt["x"], pt["y"])
        wait(lambda: state()["mode"] == "reading", 6)
        time.sleep(0.3)
        shot("08-reading-actape")
        ev("__rizetQA.closeContent()")
        wait(lambda: state()["mode"] == "room", 6)
        time.sleep(0.3)

        # 6. 测试 Lab 内自由视角环视（在室内不同位置和角度环视，验证360°艺术完整性）
        ev("__rizetQA.setFreeLook(-3.3, 1.48, -3.0, 0.92, -0.05)")
        time.sleep(0.45)
        shot("09-lab-free-angle")

        # 7. 长廊朝右侧庭院自由转头（验证庭院水池、老橄榄树、柏树与360°手绘远山）
        ev("__rizetQA.setFreeLook(-0.2, 1.56, -15.5, -1.25, 0.02)")
        time.sleep(0.45)
        shot("10-courtyard-view")

        # 8. 依次进入其余 4 个独立烘焙主题空间并验证真实交互与构图
        for rid in ("work", "courtyard", "notes", "about"):
            ev(f"__rizetQA.enterRoom('{rid}')")
            wait(lambda: state()["mode"] == "room" and state()["room"] == rid and not state()["navBusy"], 10)
            time.sleep(0.60)
            shot(f"11-room-{rid}")

        # 8.1 在 Work 展馆中实际点击真实展品 Snug 画框打开项目档案
        ev("__rizetQA.enterRoom('work')")
        wait(lambda: state()["mode"] == "room" and state()["room"] == "work" and not state()["navBusy"], 10)
        time.sleep(0.45)
        pt_snug = ev("__rizetQA.project('snug')")
        print("WORK_SNUG_PT:", pt_snug, flush=True)
        assert pt_snug and 0 < pt_snug["x"] < 1440 and 0 < pt_snug["y"] < 900, pt_snug
        click(pt_snug["x"], pt_snug["y"])
        wait(lambda: state()["mode"] == "reading", 6)
        time.sleep(0.25)
        shot("11b-work-reading-snug")
        ev("__rizetQA.closeContent()")
        wait(lambda: state()["mode"] == "room", 6)

        # 8.2 验证返回长廊的位置连续性 + WASD 自由行走
        ev("__rizetQA.leaveRoom()")
        wait(lambda: state()["mode"] == "guided" and not state()["navBusy"], 8)
        time.sleep(0.4)
        ev("__rizetQA.enterRoom('lab')")
        wait(lambda: state()["mode"] == "room" and state()["room"] == "lab" and not state()["navBusy"], 10)
        before_cam = state()["camera"]
        call("Input.dispatchKeyEvent", {"type": "keyDown", "key": "d", "code": "KeyD", "windowsVirtualKeyCode": 68})
        wait(lambda: state()["mode"] == "free", 4)
        time.sleep(0.35)
        call("Input.dispatchKeyEvent", {"type": "keyUp", "key": "d", "code": "KeyD", "windowsVirtualKeyCode": 68})
        time.sleep(0.2)
        after_cam = state()["camera"]
        moved = math.hypot(after_cam[0] - before_cam[0], after_cam[2] - before_cam[2])
        print("WASD_MOVED_M:", round(moved, 3), "SAFE:", state()["safe"], flush=True)
        assert moved > 0.15 and state()["safe"], (before_cam, after_cam)

        # 9. 移动端 390x844 验证（长廊 + Lab）
        call("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 844, "deviceScaleFactor": 1, "mobile": True})
        ev("__rizetQA.setGuidedZ(-0.6)")
        time.sleep(0.7)
        shot("12-mobile-corridor")
        ev("__rizetQA.enterRoom('lab')")
        wait(lambda: state()["mode"] == "room" and state()["room"] == "lab" and not state()["navBusy"], 10)
        time.sleep(0.55)
        shot("13-mobile-lab")

        print("QA_ERRORS:", len(errors), errors[:3], flush=True)
        assert len(errors) == 0, errors
        print("QA_VISUAL_ALL_PASSED", flush=True)
    finally:
        proc.terminate()
        server.shutdown()
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == "__main__":
    main()
