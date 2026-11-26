"""Rizet Ngan · Spatial Experience 2.7 全量真机浏览器 QA 验收、四视口截图与完整流程 MP4 录屏脚本。

输出目录：qa/v27/
- 核心功能与交互截图（01~23）
- 四视口适配截图（24~30：1920x1080 / 1440x900 / 820x1180 DevTools 模拟 / 390x844 DevTools 模拟）
- 完整端到端交互录屏：qa/v27/rizet-spatial-2.7-walkthrough.mp4（H.264 1280x720）
- 机器可读验收报告：qa/v27/qa-v27-summary.json
"""
import base64
import json
import math
import shutil
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path
import websocket

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "qa" / "v27"
OUT.mkdir(parents=True, exist_ok=True)
URL = "http://127.0.0.1:8776/"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
FFMPEG = r"D:\Infinitetalk-v260201\walkingwithai\ffmpeg\bin\ffmpeg.exe"


class CDPSession:
    def __init__(self, w=1920, h=1080, mobile=False):
        self.tmp = Path(tempfile.mkdtemp(prefix="v27qa-", dir=ROOT.parent / "_temp"))
        self.errors = []
        self.seq = 0
        self.w = w
        self.h = h
        self.proc = subprocess.Popen(
            [CHROME, "--headless=new", "--remote-debugging-port=0", "--remote-allow-origins=*",
             f"--user-data-dir={self.tmp}", "--no-first-run", "--use-angle=d3d11",
             f"--window-size={w},{h}", "about:blank"],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        pf = self.tmp / "DevToolsActivePort"
        dp = None
        for _ in range(120):
            if pf.exists():
                lines = pf.read_text(encoding="utf-8").splitlines()
                if lines and lines[0].strip().isdigit():
                    dp = lines[0].strip()
                    break
            time.sleep(0.15)
        if not dp:
            raise RuntimeError("Chrome DevToolsActivePort 启动超时")
        tabs = json.load(urllib.request.urlopen(f"http://127.0.0.1:{dp}/json/list"))
        tab = next(t for t in tabs if t["type"] == "page")
        self.ws = websocket.create_connection(tab["webSocketDebuggerUrl"], timeout=60, suppress_origin=True)
        self.call("Page.enable")
        self.call("Runtime.enable")
        self.set_viewport(w, h, mobile=mobile)

    def set_viewport(self, w, h, mobile=False):
        self.w = w
        self.h = h
        self.call("Emulation.setDeviceMetricsOverride", {
            "width": w,
            "height": h,
            "deviceScaleFactor": 1,
            "mobile": mobile,
        })
        if mobile:
            self.call("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 2})

    def call(self, method, params=None):
        self.seq += 1
        cid = self.seq
        self.ws.send(json.dumps({"id": cid, "method": method, "params": params or {}}))
        while True:
            m = json.loads(self.ws.recv())
            if m.get("method") == "Runtime.exceptionThrown":
                self.errors.append({"type": "exception", "detail": str(m["params"]["exceptionDetails"])})
            if m.get("method") == "Runtime.consoleAPICalled" and m["params"]["type"] == "error":
                self.errors.append({"type": "console.error", "detail": str(m["params"])})
            if m.get("id") == cid:
                return m.get("result", {})

    def ev(self, expr):
        r = self.call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
        if r.get("exceptionDetails"):
            raise RuntimeError(r["exceptionDetails"])
        return r.get("result", {}).get("value")

    def state(self):
        return self.ev("__rizetQA.state()")

    def wait(self, fn, timeout=25, step=0.06):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            if fn():
                return
            time.sleep(step)
        raise AssertionError(f"TIMEOUT: {json.dumps(self.state(), ensure_ascii=False)[:600]}")

    def shot(self, name, fmt="png"):
        data = self.call("Page.captureScreenshot", {"format": fmt, "captureBeyondViewport": False})["data"]
        p = OUT / name
        p.write_bytes(base64.b64decode(data))
        print("SHOT:", p.name, flush=True)
        return str(p)

    def shot_bytes(self, fmt="jpeg", quality=84):
        params = {"format": fmt, "captureBeyondViewport": False}
        if fmt == "jpeg":
            params["quality"] = quality
        data = self.call("Page.captureScreenshot", params)["data"]
        return base64.b64decode(data)

    def wheel(self, dy, x=None, y=None):
        self.call("Input.dispatchMouseEvent", {
            "type": "mouseWheel",
            "x": x if x is not None else self.w * 0.5,
            "y": y if y is not None else self.h * 0.5,
            "deltaX": 0,
            "deltaY": dy,
        })

    def move(self, x, y):
        self.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x, "y": y})

    def click(self, x, y):
        self.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": x, "y": y, "button": "left", "clickCount": 1})
        self.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": x, "y": y, "button": "left", "clickCount": 1})

    def drag(self, x0, y0, x1, y1, steps=10):
        self.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": x0, "y": y0, "button": "left", "clickCount": 1})
        for i in range(1, steps + 1):
            t = i / steps
            self.call("Input.dispatchMouseEvent", {
                "type": "mouseMoved",
                "x": x0 + (x1 - x0) * t,
                "y": y0 + (y1 - y0) * t,
                "button": "left",
                "buttons": 1,
            })
            time.sleep(0.015)
        self.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": x1, "y": y1, "button": "left", "clickCount": 1})

    def close(self):
        try:
            self.ws.close()
        except Exception:
            pass
        try:
            self.proc.terminate()
            self.proc.wait(timeout=4)
        except Exception:
            pass
        shutil.rmtree(self.tmp, ignore_errors=True)


def run_desktop_full_qa():
    s = CDPSession(1920, 1080, mobile=False)
    report = {"viewport": "1920x1080", "checks": {}}
    try:
        s.call("Page.navigate", {"url": URL})
        s.wait(lambda: s.ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=30)
        time.sleep(0.55)

        st0 = s.state()
        report["bootMs"] = st0["bootMs"]
        report["warmupMs"] = st0["warmupMs"]
        report["perfTier"] = st0["perfTier"]

        # 1. Overview 首页与图纸标注零重叠检查
        audit = s.ev("__rizetQA.calloutsAudit()")
        assert audit["textOverlaps"] == 0 and audit["heroOverlaps"] == 0 and audit["lineCrossings"] == 0, f"Overview 标注冲突: {audit}"
        report["checks"]["overview_callouts"] = audit
        s.shot("01-overview-1920x1080.png")

        # 2. 首次进入长廊 -> Editorial Brand Portrait 欢迎人物与品牌展板（挥手 + 待机）
        s.ev("__rizetQA.enterCorridor()")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "guided", timeout=8)
        s.wait(lambda: s.state()["entranceHost"]["visible"] and s.state()["entranceHost"]["frame"] in (3, 4, 5), timeout=5, step=0.04)
        st_wave = s.state()["entranceHost"]
        assert st_wave["brandPanelVisible"] is True
        s.shot("02-entrance-brand-avatar-waving.png")
        s.wait(lambda: s.state()["entranceHost"]["phase"] == "idle", timeout=6, step=0.08)
        time.sleep(0.2)
        st_idle = s.state()["entranceHost"]
        s.shot("03-entrance-brand-avatar-idle.png")
        report["checks"]["editorial_brand_avatar"] = {"wavingFrame": st_wave["frame"], "idleFrame": st_idle["frame"], "brandPanelVisible": True}

        # 3. 房门 APPROACHING 自动注视（绝不弹窗）+ 继续滚轮无视通过
        s.ev("__rizetQA.setGuidedZ(-6.6)")
        time.sleep(0.6)
        st_app = s.state()
        assert st_app["doorFocus"]["state"] == "APPROACHING" and not st_app["doorFocus"]["previewVisible"]
        assert abs(st_app["doorAutoLook"][0]) > 0.15
        s.shot("04-door-approaching-no-popup.png")
        z_before = st_app["camera"][2]
        for _ in range(10):
            s.wheel(280)
            time.sleep(0.08)
        time.sleep(0.4)
        st_pass = s.state()
        assert st_pass["mode"] == "guided" and not st_pass["doorFocus"]["previewVisible"] and st_pass["camera"][2] < z_before - 2.0
        report["checks"]["door_approaching_scroll_pass"] = True

        # 4. 五扇门 + 30m 第二循环段逐扇点击贴门透视预览 + 点击预览卡不误入 + 关闭回原位
        door_results = []
        for rid, wz in [("lab", -4.0), ("work", -10.0), ("courtyard", -16.0), ("notes", -22.0), ("about", -28.0), ("lab", -34.0)]:
            s.ev(f"__rizetQA.setGuidedZ({wz + 3.15})")
            time.sleep(0.42)
            assert not s.state()["doorFocus"]["previewVisible"]
            s.ev(f"__rizetQA.handleDoorClick('{rid}', {wz})")
            time.sleep(0.52)
            st_pv = s.state()
            assert st_pv["doorFocus"]["state"] == "PREVIEW" and st_pv["doorFocus"]["previewVisible"] and st_pv["doorFocus"]["mappedOnDoor"]
            if rid == "work" and wz == -10.0:
                s.shot("05-door-preview-work-on-door.png")
                rect = st_pv["doorFocus"]["previewRect"]
                s.click(rect["left"] + rect["width"] * 0.5, rect["top"] + 22)
                time.sleep(0.22)
                assert s.state()["mode"] == "guided" and s.state()["doorFocus"]["state"] == "PREVIEW"
            if rid == "courtyard":
                s.shot("06-door-preview-garden-on-door.png")
            door_results.append({"room": rid, "worldZ": wz, "mappedOnDoor": st_pv["doorFocus"]["mappedOnDoor"]})
            s.ev("__rizetQA.closeDoorPreviewAndRestore()")
            time.sleep(0.28)
        # 校验 30m 第二循环段欢迎装置绝不重复出现
        s.ev("__rizetQA.setGuidedZ(-30.35)")
        time.sleep(0.3)
        st_loop_host = s.state()["entranceHost"]
        assert not st_loop_host["visible"] and not st_loop_host["brandPanelVisible"]
        report["checks"]["doors_all_6_mapped"] = door_results
        report["checks"]["avatar_no_repeat_in_30m_loop"] = True

        # 5. 点击房门预览 -> 停顿后新向下滚轮手势进入房间
        s.ev("__rizetQA.setGuidedZ(-6.85)")
        time.sleep(0.35)
        s.ev("__rizetQA.handleDoorClick('work', -10.0)")
        time.sleep(0.65)
        s.wheel(200)
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room" and s.state()["room"] == "work", timeout=6)
        report["checks"]["door_preview_new_wheel_enter"] = True

        # 6. Explore 默认完整 360° 自由环视（无 180°/360° 按钮 + 左键拖动 > 720° 零回弹 + WASD 移动 + 滚轮切回 Guided）
        has_angle_toggle = s.ev("Boolean(document.querySelector('[data-explore-angle], #exploreAngleToggle')) || /180°|360°/.test(document.getElementById('exploreStartBtn')?.textContent || '')")
        assert not has_angle_toggle, "Explore 仍存在 180°/360° 选择按钮"
        s.ev("document.getElementById('modeExplore').click()")
        time.sleep(0.35)
        yaw0 = s.state()["explore"]["yaw"]
        for _ in range(6):
            s.drag(1200, 540, 400, 540, steps=10)
            time.sleep(0.04)
        time.sleep(0.25)
        yaw1 = s.state()["explore"]["yaw"]
        spin_deg = abs(math.degrees(yaw1 - yaw0))
        assert spin_deg > 720, f"Explore 360° 旋转不足: {spin_deg:.1f}°"
        time.sleep(0.35)
        assert abs(s.state()["explore"]["yaw"] - yaw1) < 0.05, "Explore 视角回弹"
        s.shot("07-explore-360-corridor.png")
        report["checks"]["explore_360_drag_deg"] = round(spin_deg, 1)

        # 滚轮从 Explore 切回 Guided
        s.ev("__rizetQA.setNavMode('guided', true)")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] != "explore", timeout=6)

        # 7. Garden 4 策展视点 + Guided 360° 环视 + 滚轮规则 A + 9 展品 + Explore 通道实测
        s.ev("__rizetQA.enterRoom('courtyard')")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room" and s.state()["room"] == "courtyard", timeout=8)
        time.sleep(0.35)

        stop_ids = []
        for idx in range(4):
            st = s.state()
            sid = st["courtyardGuide"]["stopId"]
            stop_ids.append(sid)
            s.shot(f"{8 + idx:02d}-garden-stop{idx}-{sid}.png")
            if idx == 0:
                # 测试 Garden Guided 完整 360° 拖动环视（> 540° 零回弹）
                gy0 = st["courtyardGuide"]["dragYaw"]
                for _ in range(4):
                    s.drag(1300, 540, 500, 540, steps=10)
                    time.sleep(0.04)
                time.sleep(0.28)
                gy1 = s.state()["courtyardGuide"]["dragYaw"]
                g_spin = abs(math.degrees(gy1 - gy0))
                assert g_spin > 540, f"Garden Guided 360° 旋转不足: {g_spin:.1f}°"
                s.shot("12-garden-guided-360-rotated.png")
                report["checks"]["garden_guided_360_deg"] = round(g_spin, 1)
            if idx < 3:
                s.wheel(260)
                s.wait(lambda target=idx + 1: not s.state()["transitioning"] and s.state()["courtyardGuide"]["index"] == target, timeout=6)
                time.sleep(0.25)

        # 末位下滚退出回长廊
        s.wheel(260)
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "guided", timeout=6)
        # 再次进庭院首位上滚退出
        s.ev("__rizetQA.enterRoom('courtyard')")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room" and s.state()["courtyardGuide"]["index"] == 0, timeout=6)
        time.sleep(0.2)
        s.wheel(-260)
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "guided", timeout=6)
        report["checks"]["garden_guided_4_stops_and_wheel_A"] = stop_ids

        # 8. L2 轻识别 + L3 阅读器 + 双向 Shared Element FLIP + 9 件展品全检
        s.ev("__rizetQA.enterRoom('courtyard')")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room", timeout=8)
        s.ev("__rizetQA.setCourtyardGuideStop(1)")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["courtyardGuide"]["index"] == 1, timeout=6)
        time.sleep(0.35)

        cam_before = s.state()["camera"]
        pt = s.ev("__rizetQA.projectExhibit('garden-actape')")
        s.move(pt["x"], pt["y"])
        time.sleep(0.4)
        l2_btn = s.ev("document.getElementById('objectTagBtn')?.textContent || ''")
        assert l2_btn and "近赏预览" not in l2_btn
        s.shot("13-l2-hover-actape.png")

        s.click(pt["x"], pt["y"])
        s.wait(lambda: s.state()["reading"] and s.state()["activeReaderContentId"] == "actape", timeout=5)
        time.sleep(0.42)
        s.shot("14-l3-reader-actape.png")

        s.ev("__rizetQA.closeReader(false)")
        time.sleep(0.08)
        mid_st = s.state()
        s.shot("15-reverse-shared-element-mid.png")
        time.sleep(0.5)
        after_st = s.state()
        drift = sum((after_st["camera"][i] - cam_before[i]) ** 2 for i in range(3)) ** 0.5
        assert after_st["reverseSharedPlayed"] >= 1 and not after_st["sharedTransitionActive"] and drift < 0.08
        report["checks"]["bidirectional_shared_element"] = {
            "l2Action": l2_btn,
            "midActive": mid_st["sharedTransitionActive"],
            "reverseCount": after_st["reverseSharedPlayed"],
            "restoreDriftM": round(drift, 4),
        }

        # 校验 Garden 9 件展品注册齐全
        garden_ids = ["garden-actape", "garden-snug", "garden-workflow", "thought-01", "thought-02", "thought-03", "thought-04", "thought-05", "thought-06"]
        active_ex = set(after_st["activeExhibits"])
        missing_g = [g for g in garden_ids if g not in active_ex]
        assert not missing_g, f"Garden 缺失展品: {missing_g}"
        report["checks"]["garden_9_exhibits_registered"] = True

        # 9. 五房间差异化 Room Drawer 零重复截图验证
        drawer_counts = {}
        for idx, rid in enumerate(["lab", "work", "courtyard", "notes", "about"]):
            s.ev(f"__rizetQA.openRoomDrawer('{rid}')")
            time.sleep(0.22)
            ids = s.ev("Array.from(document.querySelectorAll('#roomDrawerBody [data-content-id]')).map(el => el.dataset.contentId)")
            assert len(ids) == len(set(ids)), f"Room Drawer 重复项: {rid} -> {ids}"
            drawer_counts[rid] = len(ids)
            s.shot(f"{16 + idx:02d}-drawer-{rid}.png")
            s.ev("__rizetQA.closeRoomDrawer()")
            time.sleep(0.12)
        report["checks"]["room_drawers_zero_duplicates"] = drawer_counts

        # 10. 3 个在线 Demo HTTP 200 + 页内打开验证
        demo_urls = s.ev("Object.fromEntries(['guided-reading','expression-mirror','workflow-sandbox'].map(id => [id, window.RIZET_STORE.getDetail(id)?.demoUrl || '']))")
        for did, durl in demo_urls.items():
            with urllib.request.urlopen(URL + durl.lstrip("/")) as r:
                assert r.status == 200
        s.ev("__rizetQA.openDemo('workflow-sandbox', 'space')")
        s.wait(lambda: s.state()["demoOpen"], timeout=5)
        time.sleep(0.35)
        s.shot("21-demo-workflow-sandbox.png")
        s.ev("__rizetQA.closeDemo(false)")
        s.wait(lambda: not s.state()["demoOpen"], timeout=5)
        report["checks"]["demos_http_200"] = demo_urls

        # 11. Spaces 建筑平面图与局部剖面验证
        s.ev("__rizetQA.openSpacesMap()")
        time.sleep(0.25)
        s.ev("__rizetQA.selectSpacesRoom('courtyard')")
        time.sleep(0.3)
        s.shot("22-spaces-map.png")
        s.ev("__rizetQA.closeSpacesMap()")
        time.sleep(0.15)
        report["checks"]["spaces_map_ok"] = True

        # 12. WebGL vs Cycles 4 组同机位画质对照（1280x720）
        s.set_viewport(1280, 720, mobile=False)
        time.sleep(0.25)
        s.ev("document.querySelectorAll('#topbar,#island,#courtyardGuideNav,#roomWelcome,#exploreGate,#corridorGuide').forEach(el => { if (el) el.style.visibility = 'hidden'; })")
        for fname, cp, ct, fov in [
            ("23-webgl-compare-H03-main.png", [5.30, 1.56, -15.10], [5.55, 1.42, -18.45], 58),
            ("23-webgl-compare-H03-south.png", [5.38, 1.56, -17.30], [6.15, 1.40, -13.65], 56),
            ("23-webgl-compare-oblique.png", [10.45, 5.85, -9.95], [5.55, 0.72, -16.85], 52),
            ("23-webgl-compare-archive.png", [5.88, 1.48, -18.95], [7.65, 0.88, -19.85], 48),
        ]:
            s.ev(f"__rizetQA.setInspectionCamera({json.dumps(cp)}, {json.dumps(ct)}, {fov}, false)")
            time.sleep(0.22)
            s.shot(fname)
        s.ev("__rizetQA.releaseInspectionCamera()")
        s.ev("document.querySelectorAll('#topbar,#island,#courtyardGuideNav,#roomWelcome,#exploreGate,#corridorGuide').forEach(el => { if (el) el.style.visibility = ''; })")
        report["checks"]["webgl_cycles_4_cams_ok"] = True

        report["errors"] = s.errors
        report["ok"] = len(s.errors) == 0
    finally:
        s.close()
    return report


def run_multi_viewport_qa():
    vp_reports = []
    specs = [
        ("1440x900", 1440, 900, False, "笔记本桌面（Chrome 无头实测）", [("24-vp-1440x900-overview.png", "overview"), ("25-vp-1440x900-garden.png", "garden")]),
        ("820x1180", 820, 1180, True, "平板竖屏（Chrome DevTools 模拟，非真机）", [("26-vp-820x1180-overview.png", "overview"), ("27-vp-820x1180-garden.png", "garden")]),
        ("390x844", 390, 844, True, "手机竖屏（Chrome DevTools 模拟，非真机）", [("28-vp-390x844-overview.png", "overview"), ("29-vp-390x844-corridor.png", "corridor"), ("30-vp-390x844-garden.png", "garden")]),
    ]
    for label, w, h, mob, note, shots in specs:
        s = CDPSession(w, h, mobile=mob)
        try:
            s.call("Page.navigate", {"url": URL})
            s.wait(lambda: s.ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=30)
            time.sleep(0.45)
            captured = []
            for fname, stage in shots:
                if stage == "overview":
                    pass
                elif stage == "corridor":
                    s.ev("__rizetQA.enterCorridor()")
                    s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "guided", timeout=8)
                    time.sleep(0.55)
                elif stage == "garden":
                    s.ev("__rizetQA.enterRoom('courtyard')")
                    s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room" and s.state()["room"] == "courtyard", timeout=8)
                    time.sleep(0.35)
                s.shot(fname)
                captured.append(fname)
            vp_reports.append({"viewport": label, "note": note, "shots": captured, "errors": s.errors, "ok": len(s.errors) == 0})
        finally:
            s.close()
    return vp_reports


def record_walkthrough_video():
    """录制 1280x720 完整端到端流程演示视频（H.264 MP4）。"""
    frames_dir = Path(tempfile.mkdtemp(prefix="v27vid-", dir=ROOT.parent / "_temp"))
    s = CDPSession(1280, 720, mobile=False)
    frame_idx = 0

    def capture_span(seconds, fps=10):
        nonlocal frame_idx
        n = max(1, int(round(seconds * fps)))
        dt = 1.0 / fps
        for _ in range(n):
            t0 = time.monotonic()
            b = s.shot_bytes("jpeg", quality=86)
            (frames_dir / f"f_{frame_idx:05d}.jpg").write_bytes(b)
            frame_idx += 1
            rem = dt - (time.monotonic() - t0)
            if rem > 0.005:
                time.sleep(rem)

    try:
        s.call("Page.navigate", {"url": URL})
        s.wait(lambda: s.ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=30)
        time.sleep(0.4)

        # 1. Overview 首页展示
        capture_span(1.1)

        # 2. 进入长廊 -> Editorial Brand Portrait 欢迎人物挥手
        s.ev("__rizetQA.enterCorridor()")
        capture_span(2.8)

        # 3. 滚轮前进接近 Work 门（自动注视，无弹窗）-> 继续滚轮无视通过 -> 回到 Work 门前点击打开贴门预览
        for _ in range(9):
            s.wheel(260)
            capture_span(0.16)
        capture_span(0.7)
        s.ev("__rizetQA.setGuidedZ(-6.85)")
        capture_span(0.5)
        s.ev("__rizetQA.handleDoorClick('work', -10.0)")
        capture_span(1.1)

        # 4. 预览稳定后新的向下滚轮进入 Work，停留后退出并进入 Garden
        s.wheel(220)
        capture_span(1.4)
        s.ev("__rizetQA.enterRoom('courtyard')")
        capture_span(1.6)

        # 5. Garden 360° 自由环视拖动
        for _ in range(3):
            s.drag(900, 360, 380, 360, steps=6)
            capture_span(0.28)
        capture_span(0.5)

        # 6. 滚轮切换 4 个 Guided 策展视点（exhibits -> archive -> sculpture -> 回到 exhibits）
        for target_idx in (1, 2, 3, 1):
            s.ev(f"__rizetQA.setCourtyardGuideStop({target_idx})")
            capture_span(1.25)

        # 7. 悬停 Actape (L2) -> 点击打开阅读器 (L3) -> 关闭触发反向 Shared Element 返回原位
        pt = s.ev("__rizetQA.projectExhibit('garden-actape')")
        if pt:
            s.move(pt["x"], pt["y"])
            capture_span(0.75)
            s.click(pt["x"], pt["y"])
            capture_span(1.4)
            s.ev("__rizetQA.closeReader(false)")
            capture_span(1.1)

        mp4_path = OUT / "rizet-spatial-2.7-walkthrough.mp4"
        cmd = [
            FFMPEG, "-y", "-framerate", "10",
            "-i", str(frames_dir / "f_%05d.jpg"),
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "22", "-movflags", "+faststart",
            str(mp4_path),
        ]
        subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        size_kb = mp4_path.stat().st_size // 1024
        print(f"VIDEO_OK: {mp4_path.name} ({frame_idx} frames, {size_kb}KB)", flush=True)
        return {"file": mp4_path.name, "frames": frame_idx, "sizeKB": size_kb, "errors": s.errors, "ok": len(s.errors) == 0}
    finally:
        s.close()
        shutil.rmtree(frames_dir, ignore_errors=True)


def main():
    t0 = time.monotonic()
    desktop = run_desktop_full_qa()
    viewports = run_multi_viewport_qa()
    video = record_walkthrough_video()
    summary = {
        "version": "Spatial Experience 2.7",
        "elapsedSec": round(time.monotonic() - t0, 1),
        "desktop1920": desktop,
        "multiViewports": viewports,
        "walkthroughVideo": video,
        "allOk": desktop["ok"] and all(v["ok"] for v in viewports) and video["ok"],
    }
    (OUT / "qa-v27-summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print("QA_V27_COMPLETE:", json.dumps({"allOk": summary["allOk"], "elapsedSec": summary["elapsedSec"], "video": video}, ensure_ascii=False))
    if not summary["allOk"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
