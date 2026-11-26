"""Rizet Ngan · Spatial Experience 2.7 门口交互专项升级完整验收脚本：
覆盖：
- A. Guided 模式（渐进紧凑门牌 -> 滚轮无视通过 -> 点击门牌正面镜头对齐 ALIGNING -> 完整正面预览 PREVIEW -> 五扇门 + 30m 第二循环段 -> 恢复原位 -> 按钮与新滚轮进入房间）
- B. Explore 模式（自由移动对准房门渐进紧凑门牌 -> 点击释放 Pointer Lock 并正面镜头对齐 -> 完整预览 -> 关闭恢复原 Explore 位置与视角 -> 再次进入）
- C. 防误触与异常恢复（滚轮惯性、点击预览卡空白、对齐中切换 Spaces、对齐中切换 Guided/Explore、连续切换房门、多轮循环）
- D. 四视口测试（1920x1080 / 1440x900 / 820x1180 DevTools 模拟 / 390x844 DevTools 模拟）
- E. Guided 与 Explore 两段完整 H.264 MP4 操作录屏
- F. 五房间全量回归与 Console/Runtime 零报错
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
OUT = ROOT / "qa" / "v27-door"
OUT.mkdir(parents=True, exist_ok=True)
URL = "http://127.0.0.1:8776/"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
FFMPEG = r"D:\Infinitetalk-v260201\walkingwithai\ffmpeg\bin\ffmpeg.exe"


class CDPSession:
    def __init__(self, w=1920, h=1080, mobile=False):
        self.tmp = Path(tempfile.mkdtemp(prefix="v27door-", dir=ROOT.parent / "_temp"))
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

    def wait(self, fn, timeout=20, step=0.05):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            if fn():
                return
            time.sleep(step)
        raise AssertionError(f"TIMEOUT: {json.dumps(self.state(), ensure_ascii=False)[:700]}")

    def shot(self, name):
        data = self.call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
        p = OUT / name
        p.write_bytes(base64.b64decode(data))
        print("SHOT:", p.name, flush=True)
        return p.name

    def shot_jpg_bytes(self, quality=86):
        data = self.call("Page.captureScreenshot", {"format": "jpeg", "quality": quality, "captureBeyondViewport": False})["data"]
        return base64.b64decode(data)

    def wheel(self, dy, x=None, y=None):
        self.call("Input.dispatchMouseEvent", {
            "type": "mouseWheel",
            "x": x if x is not None else self.w * 0.5,
            "y": y if y is not None else self.h * 0.5,
            "deltaX": 0,
            "deltaY": dy,
        })

    def click(self, x, y):
        self.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": x, "y": y, "button": "left", "clickCount": 1})
        self.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": x, "y": y, "button": "left", "clickCount": 1})

    def key(self, key_name, code_name=None):
        self.call("Input.dispatchKeyEvent", {"type": "keyDown", "key": key_name, "code": code_name or key_name})
        self.call("Input.dispatchKeyEvent", {"type": "keyUp", "key": key_name, "code": code_name or key_name})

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


def run_guided_and_robustness_qa():
    s = CDPSession(1920, 1080, mobile=False)
    res = {"rooms": {}, "checks": {}}
    try:
        s.call("Page.navigate", {"url": URL})
        s.wait(lambda: s.ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=30)
        time.sleep(0.45)

        # 1. 进入长廊：入口 IDLE 状态不应提前展示远处门牌
        s.ev("__rizetQA.enterCorridor()")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "guided", timeout=8)
        time.sleep(0.35)
        st_ent = s.state()
        assert st_ent["doorFocus"]["state"] == "IDLE" and not st_ent["doorFocus"]["previewVisible"], f"入口不应提前弹门牌: {st_ent['doorFocus']}"
        res["checks"]["idle_no_premature_hint"] = True

        # 2. 接近 Work 门 (z=-10) 至 ~4.3m (z=-5.7)：检查自然注视 + 紧凑门牌自动贴门出现 + 门扇仅微迎客 (<8°)
        s.ev("__rizetQA.setGuidedZ(-5.7)")
        time.sleep(0.7)
        st_app = s.state()
        df_app = st_app["doorFocus"]
        assert df_app["state"] == "APPROACHING", f"应处于 APPROACHING: {df_app}"
        assert df_app["stage"] == "compact" and df_app["previewVisible"], f"接近时应出现紧凑门牌: {df_app}"
        assert df_app["mappedOnDoor"] is True, f"紧凑门牌必须直接贴门: {df_app}"
        assert df_app["doorAngleDeg"] <= 8.5, f"APPROACHING 门扇角度过大: {df_app['doorAngleDeg']}°"
        assert abs(st_app["doorAutoLook"][0]) > 0.14, f"接近时未自然注视房门: {st_app['doorAutoLook']}"
        s.shot("01-guided-approaching-compact-work.png")
        res["checks"]["approaching_compact_hint"] = {
            "roomId": df_app["roomId"],
            "compactHint": df_app["previewCompactHint"],
            "doorAngleDeg": df_app["doorAngleDeg"],
            "mappedOnDoor": df_app["mappedOnDoor"],
        }

        # 3. 不点击继续向下滚轮 -> 绝不拦截、不弹完整预览、顺畅通过且门牌自然淡出
        z_before = st_app["camera"][2]
        for _ in range(11):
            s.wheel(280)
            time.sleep(0.08)
        time.sleep(0.55)
        st_pass = s.state()
        assert st_pass["mode"] == "guided" and st_pass["doorFocus"]["stage"] != "full", f"继续滚轮不应弹完整预览: {st_pass['doorFocus']}"
        assert st_pass["camera"][2] < z_before - 2.4, "滚轮前进受阻"
        res["checks"]["approaching_wheel_pass_through"] = True

        # 4. 回到 Work 门前接近，直接点击紧凑门牌 -> 验证 ALIGNING（镜头对齐期间绝不弹完整预览）-> 稳定后 PREVIEW 正面对齐
        s.ev("__rizetQA.setGuidedZ(-5.7)")
        time.sleep(0.65)
        st_pre_click = s.state()
        orig_cam = st_pre_click["camera"]
        orig_p = st_pre_click["p"]
        rect_c = st_pre_click["doorFocus"]["previewRect"]
        s.click(rect_c["left"] + rect_c["width"] * 0.5, rect_c["top"] + rect_c["height"] * 0.5)
        time.sleep(0.18)
        st_align = s.state()
        assert st_align["doorFocus"]["state"] == "ALIGNING" and st_align["doorCameraOverride"]["phase"] == "aligning", f"点击后应进入 ALIGNING: {st_align['doorFocus']}"
        assert st_align["doorFocus"]["stage"] != "full", "ALIGNING 镜头未稳定前绝不应显示完整预览！"
        # 防滚轮惯性测试：ALIGNING 期间持续滚动并延续到 PREVIEW 刚稳定瞬间（同一 500ms 滚轮会话内），绝不因惯性直接误入！
        for _ in range(5):
            s.wheel(200)
            time.sleep(0.16)
        s.wait(lambda: s.state()["doorFocus"]["state"] == "PREVIEW" and s.state()["doorFocus"]["stage"] == "full", timeout=4)
        # 在 PREVIEW 刚刚打开的 100ms 内紧接发送惯性滚轮事件，验证绝不直接误入！
        s.wheel(200)
        time.sleep(0.12)
        s.wheel(200)
        time.sleep(0.12)
        assert s.state()["mode"] == "guided" and s.state()["doorFocus"]["state"] == "PREVIEW", "残留滚轮惯性不应直接误入！"

        st_pv = s.state()
        df_pv = st_pv["doorFocus"]
        assert df_pv["faceAlignmentDot"] >= 0.985, f"相机未正对门面: dot={df_pv['faceAlignmentDot']}"
        assert df_pv["doorAngleDeg"] <= 4.0, f"PREVIEW 门扇仍倾斜: {df_pv['doorAngleDeg']}°"
        assert st_pv["doorCameraOverride"]["viewOffsetWeight"] == 0, "PREVIEW 期间光学偏移未归零"
        assert abs(st_pv["camera"][0] - (-2.06)) >= 2.3 and abs(st_pv["camera"][0]) <= 1.62, f"相机位置异常或穿墙: {st_pv['camera']}"
        s.shot("02-guided-front-preview-work.png")

        # 防误触测试：点击预览卡空白区域绝不直接进入
        rp = df_pv["previewRect"]
        s.click(rp["left"] + rp["width"] * 0.5, rp["top"] + 26)
        time.sleep(0.22)
        assert s.state()["mode"] == "guided" and s.state()["doorFocus"]["state"] == "PREVIEW", "点击预览卡空白不应进入！"

        # 5. 测试关闭预览（点击关闭按钮）平滑恢复原相机位置与原长廊 p
        s.ev("document.getElementById('dpCloseBtn').click()")
        s.wait(lambda: not s.state()["doorCameraOverride"]["active"], timeout=4)
        time.sleep(0.2)
        st_restored = s.state()
        cam_drift = sum((st_restored["camera"][i] - orig_cam[i]) ** 2 for i in range(3)) ** 0.5
        assert cam_drift < 0.12 and abs(st_restored["p"] - orig_p) < 0.01, f"关闭预览未恢复原位: drift={cam_drift:.3f}m, p={orig_p}->{st_restored['p']}"
        res["checks"]["close_restore_drift_m"] = round(cam_drift, 4)

        # 6. 五个房间 + 30m 第二循环段逐一实测正面镜头对齐 + 门扇平正 + 门牌清晰截图
        targets = [
            ("lab", -4.0, "03-front-preview-lab.png"),
            ("work", -10.0, None),
            ("courtyard", -16.0, "04-front-preview-garden.png"),
            ("notes", -22.0, "05-front-preview-notes.png"),
            ("about", -28.0, "06-front-preview-about.png"),
            ("lab", -34.0, "07-front-preview-loop2-lab.png"),
        ]
        for rid, wz, shot_name in targets:
            s.ev(f"__rizetQA.setGuidedZ({wz + 4.3})")
            time.sleep(0.55)
            st_c = s.state()
            compact_hint = st_c["doorFocus"]["previewCompactHint"]
            s.ev(f"__rizetQA.handleDoorClick('{rid}', {wz})")
            s.wait(lambda: s.state()["doorFocus"]["state"] == "PREVIEW" and s.state()["doorFocus"]["stage"] == "full", timeout=4)
            time.sleep(0.25)
            st_f = s.state()
            df = st_f["doorFocus"]
            assert df["faceAlignmentDot"] >= 0.985, f"{rid}@{wz} 未正对门面: {df['faceAlignmentDot']}"
            assert df["doorAngleDeg"] <= 4.0, f"{rid}@{wz} 门扇未锁定闭合: {df['doorAngleDeg']}°"
            assert df["mappedOnDoor"] is True, f"{rid}@{wz} 桌面端应贴合门面"
            if shot_name:
                s.shot(shot_name)
            res["rooms"][f"{rid}@{wz:.0f}"] = {
                "compactHint": compact_hint,
                "faceAlignmentDot": df["faceAlignmentDot"],
                "doorAngleDeg": df["doorAngleDeg"],
                "mappedOnDoor": df["mappedOnDoor"],
                "camera": [round(v, 3) for v in st_f["camera"]],
                "fov": round(st_f["fov"], 1),
            }
            # 交替测试 Esc 与向上滚轮关闭恢复
            if rid in ("lab", "notes"):
                s.key("Escape")
            else:
                s.wheel(-220)
            s.wait(lambda: not s.state()["doorCameraOverride"]["active"], timeout=4)
            time.sleep(0.15)

        # 7. 测试预览稳定 > 500ms 后新的独立向下滚轮进入房间（验证开门动画与进房）
        s.ev("__rizetQA.setGuidedZ(-5.7)")
        time.sleep(0.45)
        s.ev("__rizetQA.handleDoorClick('work', -10.0)")
        s.wait(lambda: s.state()["doorFocus"]["state"] == "PREVIEW", timeout=4)
        time.sleep(0.62)  # 停顿 > 500ms 构成新独立滚轮会话
        s.wheel(240)
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room" and s.state()["room"] == "work", timeout=6)
        res["checks"]["preview_new_wheel_enter_work"] = True
        s.ev("__rizetQA.leaveRoom(0)")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "guided", timeout=6)

        # 8. 测试对齐动画中途切换 Spaces 与切换 Guided/Explore 异常恢复（零卡死零残留）
        s.ev("__rizetQA.setGuidedZ(-11.7)")
        time.sleep(0.4)
        s.ev("__rizetQA.handleDoorClick('courtyard', -16.0)")
        time.sleep(0.22)
        s.ev("__rizetQA.openSpacesMap()")
        time.sleep(0.22)
        assert not s.state()["doorCameraOverride"]["active"] and not s.state()["doorFocus"]["previewVisible"]
        s.ev("__rizetQA.closeSpacesMap()")
        time.sleep(0.2)

        s.ev("__rizetQA.handleDoorClick('courtyard', -16.0)")
        time.sleep(0.22)
        s.ev("__rizetQA.setNavMode('explore', true)")
        time.sleep(0.35)
        assert not s.state()["doorCameraOverride"]["active"] and s.state()["mode"] == "explore"
        res["checks"]["interrupt_spaces_and_mode_switch_ok"] = True

        # 9. B. Explore 模式完整验证：对准房门渐进提示 -> 点击正面镜头对齐与完整预览 -> 关闭恢复原 Explore 位 -> 点击进入按钮进房
        s.ev("__rizetQA.setNavMode('guided', true)")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "guided", timeout=6)
        s.ev("__rizetQA.setGuidedZ(-6.0)")
        time.sleep(0.35)
        s.ev("document.getElementById('modeExplore').click()")
        s.wait(lambda: s.state()["mode"] == "explore", timeout=5)
        # 稍微转向左侧面对 Work 门 (z=-10, x=-2.06)
        s.ev("__rizetQA.exploreTurn(-190, 0)")
        time.sleep(0.45)
        st_exp_hint = s.state()
        s.shot("08-explore-approaching-compact-work.png")
        exp_orig_pos = st_exp_hint["camera"]
        exp_orig_yaw = st_exp_hint["explore"]["yaw"]

        # 点击 Work 门 -> 正面镜头对齐 ALIGNING -> PREVIEW
        s.ev("__rizetQA.handleDoorClick('work', -10.0)")
        s.wait(lambda: s.state()["doorFocus"]["state"] == "PREVIEW" and s.state()["doorFocus"]["stage"] == "full", timeout=4)
        time.sleep(0.25)
        st_exp_pv = s.state()
        assert st_exp_pv["doorFocus"]["faceAlignmentDot"] >= 0.985, f"Explore 正面未对齐: {st_exp_pv['doorFocus']}"
        assert st_exp_pv["doorFocus"]["doorAngleDeg"] <= 4.0
        s.shot("09-explore-front-preview-work.png")

        # 关闭预览 -> 平滑恢复原 Explore 位置与朝向
        s.key("Escape")
        s.wait(lambda: not s.state()["doorCameraOverride"]["active"], timeout=4)
        time.sleep(0.2)
        st_exp_back = s.state()
        exp_drift = sum((st_exp_back["camera"][i] - exp_orig_pos[i]) ** 2 for i in range(3)) ** 0.5
        assert st_exp_back["mode"] == "explore" and exp_drift < 0.15 and abs(st_exp_back["explore"]["yaw"] - exp_orig_yaw) < 0.08
        res["checks"]["explore_align_preview_restore"] = {
            "faceAlignmentDot": st_exp_pv["doorFocus"]["faceAlignmentDot"],
            "restoreDriftM": round(exp_drift, 4),
        }

        # 再次点击 Work 门 -> 点击「进入空间」按钮正常进房
        s.ev("__rizetQA.handleDoorClick('work', -10.0)")
        s.wait(lambda: s.state()["doorFocus"]["state"] == "PREVIEW", timeout=4)
        time.sleep(0.25)
        s.ev("document.getElementById('dpEnterBtn').click()")
        s.wait(lambda: not s.state()["transitioning"] and (s.state()["room"] == "work" or s.state()["explore"]["zone"] == "work"), timeout=8)
        res["checks"]["explore_button_enter_ok"] = True

        # 10. 五个房间全量可进入回归校验
        s.ev("__rizetQA.setNavMode('guided', true)")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] != "explore", timeout=6)
        entered_all = []
        for rid in ("lab", "work", "courtyard", "notes", "about"):
            s.ev(f"__rizetQA.enterRoom('{rid}')")
            s.wait(lambda r=rid: not s.state()["transitioning"] and s.state()["mode"] == "room" and s.state()["room"] == r, timeout=8)
            entered_all.append(rid)
        res["checks"]["all_5_rooms_regression"] = entered_all

        res["errors"] = s.errors
        res["ok"] = len(s.errors) == 0
    finally:
        s.close()
    return res


def run_four_viewports_door_qa():
    vp_res = []
    specs = [
        ("1920x1080", 1920, 1080, False, "桌面端（Chrome 无头实测）"),
        ("1440x900", 1440, 900, False, "笔记本桌面（Chrome 无头实测）"),
        ("820x1180", 820, 1180, True, "平板竖屏（Chrome DevTools 模拟，非真机）"),
        ("390x844", 390, 844, True, "手机竖屏（Chrome DevTools 模拟，非真机）"),
    ]
    for label, w, h, mob, note in specs:
        s = CDPSession(w, h, mobile=mob)
        try:
            s.call("Page.navigate", {"url": URL})
            s.wait(lambda: s.ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=30)
            time.sleep(0.35)
            # 接近 Garden 门拍渐进紧凑提示
            s.ev("__rizetQA.setGuidedZ(-11.7)")
            time.sleep(0.6)
            st_c = s.state()
            c_shot = s.shot(f"vp-{label}-compact-garden.png")
            # 点击 Garden 门正面镜头对齐并拍完整正面预览
            s.ev("__rizetQA.handleDoorClick('courtyard', -16.0)")
            s.wait(lambda: s.state()["doorFocus"]["state"] == "PREVIEW" and s.state()["doorFocus"]["stage"] == "full", timeout=4)
            time.sleep(0.28)
            st_f = s.state()
            f_shot = s.shot(f"vp-{label}-front-preview-garden.png")
            rect = st_f["doorFocus"]["previewRect"]
            # 确认门牌与按钮完全在视口内未被裁切
            btn_rect = s.ev("(() => { const r = document.getElementById('dpEnterBtn').getBoundingClientRect(); return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height}; })()")
            in_bounds = (
                rect["left"] >= 0 and rect["right"] <= w and rect["top"] >= 0 and rect["bottom"] <= h
                and btn_rect["l"] >= 0 and btn_rect["r"] <= w and btn_rect["t"] >= 0 and btn_rect["b"] <= h
                and btn_rect["w"] >= 50 and btn_rect["h"] >= 22
            )
            assert in_bounds, f"{label} 门牌或按钮越界: rect={rect}, btn={btn_rect}"
            assert st_f["doorFocus"]["faceAlignmentDot"] >= 0.985
            vp_res.append({
                "viewport": label,
                "note": note,
                "compactShot": c_shot,
                "previewShot": f_shot,
                "compactVisible": st_c["doorFocus"]["previewVisible"],
                "faceAlignmentDot": st_f["doorFocus"]["faceAlignmentDot"],
                "mappedOnDoor": st_f["doorFocus"]["mappedOnDoor"],
                "previewRect": rect,
                "enterBtnRect": {k: round(v, 1) for k, v in btn_rect.items()},
                "errors": s.errors,
                "ok": len(s.errors) == 0,
            })
        finally:
            s.close()
    return vp_res


def record_video(name, scenario_fn):
    frames_dir = Path(tempfile.mkdtemp(prefix="v27dvid-", dir=ROOT.parent / "_temp"))
    s = CDPSession(1280, 720, mobile=False)
    frame_idx = 0

    def cap(seconds, fps=12):
        nonlocal frame_idx
        n = max(1, int(round(seconds * fps)))
        dt = 1.0 / fps
        for _ in range(n):
            t0 = time.monotonic()
            (frames_dir / f"f_{frame_idx:05d}.jpg").write_bytes(s.shot_jpg_bytes(86))
            frame_idx += 1
            rem = dt - (time.monotonic() - t0)
            if rem > 0.005:
                time.sleep(rem)

    try:
        s.call("Page.navigate", {"url": URL})
        s.wait(lambda: s.ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=30)
        time.sleep(0.35)
        scenario_fn(s, cap)
        mp4 = OUT / name
        subprocess.run([
            FFMPEG, "-y", "-framerate", "12",
            "-i", str(frames_dir / "f_%05d.jpg"),
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "21", "-movflags", "+faststart",
            str(mp4),
        ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        kb = mp4.stat().st_size // 1024
        print(f"VIDEO_OK: {mp4.name} ({frame_idx} frames, {kb}KB)", flush=True)
        return {"file": mp4.name, "frames": frame_idx, "sizeKB": kb, "errors": s.errors, "ok": len(s.errors) == 0}
    finally:
        s.close()
        shutil.rmtree(frames_dir, ignore_errors=True)


def guided_video_scenario(s, cap):
    s.ev("__rizetQA.enterCorridor()")
    cap(1.6)
    # 滚动接近 Work 门 -> 紧凑门牌渐进出现
    for _ in range(8):
        s.wheel(240)
        cap(0.14)
    cap(0.9)
    # 不点击继续滚动无视经过
    for _ in range(8):
        s.wheel(260)
        cap(0.12)
    cap(0.6)
    # 接近 Garden 门 (z=-16) -> 紧凑门牌出现 -> 点击进入正面镜头对齐 ALIGNING -> 完整正面预览 PREVIEW
    s.ev("__rizetQA.setGuidedZ(-11.7)")
    cap(0.9)
    s.ev("__rizetQA.handleDoorClick('courtyard', -16.0)")
    cap(1.6)
    # 关闭预览平滑恢复原位
    s.ev("document.getElementById('dpCloseBtn').click()")
    cap(1.0)
    # 再次点击正面预览 -> 停顿后新的向下滚轮开门进房
    s.ev("__rizetQA.handleDoorClick('courtyard', -16.0)")
    cap(1.5)
    s.wheel(240)
    cap(1.6)


def explore_video_scenario(s, cap):
    s.ev("__rizetQA.setGuidedZ(-5.9)")
    cap(0.4)
    s.ev("document.getElementById('modeExplore').click()")
    cap(0.5)
    # 第一人称转向面对 Work 门，紧凑门牌浮现
    for _ in range(5):
        s.ev("__rizetQA.exploreTurn(-38, 0)")
        cap(0.14)
    cap(0.9)
    # 点击 Work 门 -> 释放锁定并平滑正面镜头对齐 -> 展开完整正面预览
    s.ev("__rizetQA.handleDoorClick('work', -10.0)")
    cap(1.6)
    # 按 Esc 平滑恢复 Explore 原位与朝向
    s.key("Escape")
    cap(1.0)
    # 再次点击并点击「进入空间」开门进入 Work
    s.ev("__rizetQA.handleDoorClick('work', -10.0)")
    cap(1.3)
    s.ev("document.getElementById('dpEnterBtn').click()")
    cap(1.6)


def main():
    t0 = time.monotonic()
    core = run_guided_and_robustness_qa()
    viewports = run_four_viewports_door_qa()
    v_guided = record_video("guided-door-walkthrough.mp4", guided_video_scenario)
    v_explore = record_video("explore-door-walkthrough.mp4", explore_video_scenario)
    summary = {
        "elapsedSec": round(time.monotonic() - t0, 1),
        "coreQA": core,
        "viewports": viewports,
        "videos": {"guided": v_guided, "explore": v_explore},
        "allOk": core["ok"] and all(v["ok"] for v in viewports) and v_guided["ok"] and v_explore["ok"],
    }
    (OUT / "qa-v27-door-summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print("DOOR_QA_COMPLETE:", json.dumps({"allOk": summary["allOk"], "elapsedSec": summary["elapsedSec"], "videos": summary["videos"]}, ensure_ascii=False))
    if not summary["allOk"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
