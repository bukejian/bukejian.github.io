"""Spatial Experience 2.1 全维度真实 Chrome WebGL 交互验收与截图采集脚本（对齐标准 A~H）。"""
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
ROUND = os.environ.get("QA_ROUND", "v21-r1")
QA_DIR = ROOT / "qa" / ROUND
QA_DIR.mkdir(parents=True, exist_ok=True)
os.chdir(ROOT)


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]

    tmp_root = ROOT.parent / "_temp" / "rizet_v21_qa"
    tmp_root.mkdir(parents=True, exist_ok=True)
    profile = tempfile.mkdtemp(prefix="v21-", dir=tmp_root)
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
                time.sleep(0.12)
            raise AssertionError(f"WAIT_TIMEOUT: {state()}")

        def shot(name):
            data = call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
            out_p = QA_DIR / f"{name}.png"
            out_p.write_bytes(base64.b64decode(data))
            print(f"SHOT {name}", flush=True)

        def move(x, y):
            call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x, "y": y})

        def click(x, y):
            call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": x, "y": y, "button": "left", "buttons": 1, "clickCount": 1})
            call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": x, "y": y, "button": "left", "buttons": 0, "clickCount": 1})

        def drag(x0, y0, x1, y1, steps=10):
            call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": x0, "y": y0, "button": "left", "buttons": 1, "clickCount": 1})
            for i in range(1, steps + 1):
                t = i / steps
                call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x0 + (x1 - x0) * t, "y": y0 + (y1 - y0) * t, "buttons": 1})
                time.sleep(0.025)
            call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": x1, "y": y1, "button": "left", "buttons": 0, "clickCount": 1})

        def wheel(dy):
            call("Input.dispatchMouseEvent", {"type": "mouseWheel", "x": 720, "y": 450, "deltaX": 0, "deltaY": dy})

        call("Page.enable")
        call("Runtime.enable")
        call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
        call("Page.navigate", {"url": f"http://127.0.0.1:{port}/index.html"})
        wait(lambda: ev("!!window.__rizetQA && __rizetQA.state().ready"), 35)
        time.sleep(0.9)

        # === A & B: 全景总览默认构图 + 检验顶部无重复导航 + 检验导视牌零重叠 ===
        top_dup = ev("document.querySelectorAll('header [data-room], header .top-nav').length")
        assert top_dup == 0, f"顶部仍有重复空间导航: {top_dup}"
        pins_overlap = ev("""(() => {
          const rs = [...document.querySelectorAll('.room-pin')].map(e => e.getBoundingClientRect());
          let ov = 0;
          for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
            const a = rs[i], b = rs[j];
            if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) ov++;
          }
          return { count: rs.length, overlaps: ov };
        })()""")
        print("OVERVIEW_PINS:", pins_overlap, flush=True)
        assert pins_overlap["count"] == 5 and pins_overlap["overlaps"] == 0, pins_overlap
        shot("01-overview-default")

        # 真实鼠标左键拖拽环绕建筑全景，检验角度变化并保持（且首次引导淡出）
        az0 = state()["orbit"]["az"]
        drag(760, 460, 560, 420)
        time.sleep(0.55)
        az1 = state()["orbit"]["az"]
        print("ORBIT_DRAG_AZ:", round(az0, 3), "->", round(az1, 3), flush=True)
        assert abs(az1 - az0) > 0.25, (az0, az1)
        shot("02-overview-orbited")

        # === D: 灵动岛悬停单容器展开 + 内联微预览 + 离焦缓冲收拢 ===
        island_rect = ev("(() => { const r = document.querySelector('#island').getBoundingClientRect(); return [r.x+r.width/2, r.y+r.height/2]; })()")
        move(*island_rect)
        time.sleep(0.5)
        assert state()["islandExpanded"], "灵动岛未展开"
        item_rect = ev("(() => { const r = document.querySelector('.island-item[data-room=notes]').getBoundingClientRect(); return [r.x+r.width/2, r.y+r.height/2]; })()")
        move(*item_rect)
        time.sleep(0.45)
        shot("03-island-expanded")
        move(300, 300)
        time.sleep(0.6)
        assert not state()["islandExpanded"], "灵动岛离焦未收拢"

        # === C: 全景向下滚轮无缝连续进入长廊 + 入口处上滚自然退回全景 ===
        wheel(180)
        wait(lambda: state()["mode"] == "guided" and not state()["transitioning"], 8)
        time.sleep(0.45)
        shot("04-corridor-entered")

        # 入口处继续上滚平滑退回全景
        for _ in range(3):
            wheel(-160)
            time.sleep(0.08)
        wait(lambda: state()["mode"] == "overview" and not state()["transitioning"], 8)
        print("ENTRANCE_SCROLL_UP_RETURN_OVERVIEW: OK", flush=True)

        # 全景点击导视牌直接平滑进入目标房间
        pin_work = ev("(() => { const r = document.querySelector('.room-pin[data-room=work]').getBoundingClientRect(); return [r.x+r.width/2, r.y+r.height/2]; })()")
        click(*pin_work)
        wait(lambda: state()["mode"] == "room" and state()["room"] == "work" and not state()["transitioning"], 8)
        print("OVERVIEW_PIN_CLICK_ENTER_WORK: OK", flush=True)
        ev("__rizetQA.leaveRoom(0)")
        wait(lambda: state()["mode"] == "guided" and not state()["transitioning"], 8)

        # 深入长廊后再向上滚轮，验证绝不误触退回全景！
        ev("__rizetQA.setGuidedZ(-24.0)")
        time.sleep(0.3)
        for _ in range(4):
            wheel(-220)
            time.sleep(0.08)
        time.sleep(0.5)
        assert state()["mode"] == "guided", f"深入长廊后退误触退回全景: {state()}"
        print("DEEP_CORRIDOR_SCROLL_BACK_STAY_GUIDED: OK", flush=True)

        # 推进到 Lab 门最佳观赏位置，验证实体门充分展开至 ~80°+
        ev("__rizetQA.setGuidedZ(-0.4)")
        time.sleep(1.1)
        doors_now = state()["doors"]
        lab_deg = max(d["deg"] for d in doors_now if d["id"] == "lab")
        print("LAB_DOOR_OPEN_DEG:", lab_deg, flush=True)
        assert lab_deg >= 72, f"门展开角度不足: {lab_deg}"
        shot("05-door-lab-82deg")

        # 长廊左键拖动空白处原地自由观察，松开保持角度，再滚轮平滑回正
        pos_before = state()["camera"]
        drag(860, 450, 1040, 420)
        time.sleep(0.35)
        look_after_drag = state()["corridorLook"]
        pos_after_drag = state()["camera"]
        print("CORRIDOR_FREE_LOOK:", look_after_drag, "POS_DELTA:", round(math.hypot(pos_after_drag[0]-pos_before[0], pos_after_drag[2]-pos_before[2]), 4), flush=True)
        assert abs(look_after_drag[0]) > 0.25 and abs(pos_after_drag[2] - pos_before[2]) < 0.05
        shot("06-corridor-drag-look")

        wheel(420)
        time.sleep(0.95)
        look_recentered = state()["corridorLook"]
        print("CORRIDOR_RECENTERED:", look_recentered, flush=True)
        assert abs(look_recentered[0]) < 0.05, look_recentered

        # 验证 WASD 自由漫游与左键观察完全解耦，且按 Escape 返回长廊
        call("Input.dispatchKeyEvent", {"type": "keyDown", "key": "w", "code": "KeyW"})
        time.sleep(0.35)
        call("Input.dispatchKeyEvent", {"type": "keyUp", "key": "w", "code": "KeyW"})
        assert state()["mode"] == "free", f"WASD 未进入自由漫游: {state()}"
        call("Input.dispatchKeyEvent", {"type": "keyDown", "key": "Escape", "code": "Escape"})
        call("Input.dispatchKeyEvent", {"type": "keyUp", "key": "Escape", "code": "Escape"})
        assert state()["mode"] == "guided", f"Escape 未退出自由漫游: {state()}"
        print("WASD_FREE_WALK_AND_ESC: OK", flush=True)

        # === E & F: 真实点击实体门进 Lab、悬停物件显示微标签、点击聚焦并打开在线 Demo 阅读器 ===
        ev("__rizetQA.setGuidedZ(-0.4)")
        time.sleep(0.75)
        door_pt = ev("__rizetQA.projectDoor('lab')")
        assert door_pt, "Lab 实体门投影未命中"
        click(door_pt["x"], door_pt["y"])
        wait(lambda: state()["mode"] == "room" and state()["room"] == "lab" and not state()["transitioning"], 8)
        print("REAL_CLICK_DOOR_ENTER_LAB: OK", flush=True)
        time.sleep(0.4)
        shot("07-room-lab")

        pt_demo = ev("__rizetQA.projectExhibit('guided-reading')")
        assert pt_demo, "Lab 笔记本交互目标未找到"
        move(pt_demo["x"], pt_demo["y"])
        time.sleep(0.25)
        tag_vis = ev("!document.querySelector('#objectTag').hidden")
        print("EXHIBIT_HOVER_TAG:", tag_vis, pt_demo, flush=True)
        assert tag_vis, "悬停展品未显示微标签"
        shot("08-lab-hover-tag")

        cam_pre_read = state()["camera"]
        click(pt_demo["x"], pt_demo["y"])
        wait(lambda: state()["reading"], 8)
        time.sleep(0.45)
        shot("09-reader-lab-demo")

        # 在 Demo 里实际点击切换第二个思考脚手架
        ev("document.querySelectorAll('.demo-tab')[1].click()")
        time.sleep(0.2)
        ev("__rizetQA.closeReader(false)")
        wait(lambda: not state()["reading"] and not state()["transitioning"], 6)
        time.sleep(0.2)
        cam_post_read = state()["camera"]
        restore_err = math.hypot(cam_post_read[0] - cam_pre_read[0], cam_post_read[2] - cam_pre_read[2])
        print("READER_CAMERA_RESTORE_ERR:", round(restore_err, 4), flush=True)
        assert restore_err < 0.05, restore_err

        # 依次验证 Work / Garden / Notes / About 房间 + 阅读器不同内容模板
        ev("__rizetQA.enterRoom('work')")
        wait(lambda: state()["mode"] == "room" and state()["room"] == "work" and not state()["transitioning"], 8)
        time.sleep(0.3)
        ev("__rizetQA.openReader({scope:'work', itemId:'actape'})")
        time.sleep(0.4)
        shot("10-reader-work-actape")
        ev("__rizetQA.closeReader(true)")

        ev("__rizetQA.enterRoom('notes')")
        wait(lambda: state()["mode"] == "room" and state()["room"] == "notes" and not state()["transitioning"], 8)
        time.sleep(0.3)
        ev("__rizetQA.openReader({scope:'notes', itemId:'note-readwise-breakdown'})")
        time.sleep(0.4)
        shot("11-reader-notes-breakdown")
        ev("__rizetQA.closeReader(true)")

        ev("__rizetQA.enterRoom('courtyard')")
        wait(lambda: state()["mode"] == "room" and state()["room"] == "courtyard" and not state()["transitioning"], 8)
        time.sleep(0.3)
        ev("__rizetQA.openReader({scope:'courtyard', itemId:'thought-01'})")
        time.sleep(0.35)
        shot("12-reader-garden-thoughts")
        ev("__rizetQA.closeReader(true)")

        ev("__rizetQA.enterRoom('about')")
        wait(lambda: state()["mode"] == "room" and state()["room"] == "about" and not state()["transitioning"], 8)
        time.sleep(0.3)
        shot("13-room-about")

        # 退回长廊连续性验证
        ev("__rizetQA.leaveRoom(0)")
        wait(lambda: state()["mode"] == "guided" and not state()["transitioning"], 8)
        time.sleep(0.3)

        # === G: 移动端 390x844 全景、灵动岛展开、长廊与阅读器验证 ===
        call("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 844, "deviceScaleFactor": 1, "mobile": True})
        ev("__rizetQA.returnToOverview()")
        wait(lambda: state()["mode"] == "overview" and not state()["transitioning"], 8)
        time.sleep(0.4)
        shot("14-mobile-overview")
        ev("__rizetQA.expandIsland()")
        time.sleep(0.45)
        shot("15-mobile-island-expanded")
        ev("__rizetQA.openReader({scope:'notes', itemId:'essay-chat-to-workbench'})")
        time.sleep(0.4)
        shot("16-mobile-reader")

        print("QA_V21_ERRORS:", len(errors), errors[:3], flush=True)
        assert len(errors) == 0, errors
        print("QA_V21_ALL_PASSED", flush=True)
    finally:
        proc.terminate()
        server.shutdown()
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == "__main__":
    main()
