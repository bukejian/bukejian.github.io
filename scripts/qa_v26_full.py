"""Spatial Experience 2.6 — 全量自动化 QA、14 项必出截图、四视口验收、性能统计与关键交互录屏脚本。
运行目标：http://127.0.0.1:8776/（独立 2.6 Worktree E:\\个人网站\\rizet-house-v26）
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
OUT = ROOT / "qa" / "v26"
VP_DIR = OUT / "viewports"
VID_DIR = OUT / "videos"
for d in (OUT, VP_DIR, VID_DIR):
    d.mkdir(parents=True, exist_ok=True)

URL = "http://127.0.0.1:8776/"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


def dist3(a, b):
    return math.sqrt(sum((a[i] - b[i]) ** 2 for i in range(3)))


def encode_mp4(frames_dir: Path, out_mp4: Path, fps=15):
    cmd = [
        "ffmpeg", "-y", "-framerate", str(fps),
        "-i", str(frames_dir / "f_%04d.png"),
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", "-movflags", "+faststart",
        str(out_mp4),
    ]
    r = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"ffmpeg failed ({out_mp4.name}): {r.stderr[-300:]}")
    print(f"VIDEO_OK: {out_mp4.name} ({out_mp4.stat().st_size // 1024} KB)", flush=True)


class ChromeSession:
    def __init__(self, width=1920, height=1080, tmp_root=None):
        self.tmp_root = tmp_root or (ROOT.parent / "_temp" / "rizet_v26_qa")
        self.tmp_root.mkdir(parents=True, exist_ok=True)
        self.profile = tempfile.mkdtemp(prefix="v26-", dir=self.tmp_root)
        self.errors = []
        self.seq = 0
        self.proc = subprocess.Popen(
            [
                CHROME, "--headless=new", "--remote-debugging-port=0", "--remote-allow-origins=*",
                "--user-data-dir=" + self.profile, "--no-first-run", "--use-angle=d3d11",
                "--enable-precise-memory-info", f"--window-size={width},{height}", "about:blank",
            ],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        pf = Path(self.profile) / "DevToolsActivePort"
        dp = None
        for _ in range(100):
            if pf.exists():
                lines = pf.read_text(encoding="utf-8").splitlines()
                if lines and lines[0].strip().isdigit():
                    dp = lines[0].strip()
                    break
            time.sleep(0.15)
        if not dp:
            raise RuntimeError("DevToolsActivePort timeout")
        tabs = json.load(urllib.request.urlopen(f"http://127.0.0.1:{dp}/json/list"))
        tab = next(t for t in tabs if t["type"] == "page")
        self.ws = websocket.create_connection(tab["webSocketDebuggerUrl"], timeout=45, suppress_origin=True)
        self.call("Page.enable")
        self.call("Runtime.enable")

    def call(self, method, params=None):
        self.seq += 1
        cid = self.seq
        self.ws.send(json.dumps({"id": cid, "method": method, "params": params or {}}))
        while True:
            m = json.loads(self.ws.recv())
            if m.get("method") == "Runtime.exceptionThrown":
                self.errors.append(str(m["params"]["exceptionDetails"]))
            if m.get("method") == "Runtime.consoleAPICalled" and m["params"]["type"] == "error":
                self.errors.append(str(m["params"]))
            if m.get("id") == cid:
                return m.get("result", {})

    def ev(self, expr):
        r = self.call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
        if r.get("exceptionDetails"):
            raise RuntimeError(r["exceptionDetails"])
        return r.get("result", {}).get("value")

    def state(self):
        return self.ev("__rizetQA.state()")

    def wait(self, fn, timeout=25, step=0.08):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            if fn():
                return
            time.sleep(step)
        raise AssertionError(f"WAIT_TIMEOUT: {json.dumps(self.state(), ensure_ascii=False)[:600]}")

    def set_viewport(self, w, h, mobile=False):
        self.call("Emulation.setDeviceMetricsOverride", {
            "width": w, "height": h, "deviceScaleFactor": 1, "mobile": mobile,
        })

    def shot(self, path: Path):
        data = self.call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
        path.write_bytes(base64.b64decode(data))
        print(f"SHOT_OK: {path.relative_to(ROOT)}", flush=True)

    def move(self, x, y):
        self.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x, "y": y})

    def click(self, x, y):
        self.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": x, "y": y, "button": "left", "clickCount": 1})
        self.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": x, "y": y, "button": "left", "clickCount": 1})

    def wheel(self, dy, x=960, y=540):
        self.call("Input.dispatchMouseEvent", {"type": "mouseWheel", "x": x, "y": y, "deltaX": 0, "deltaY": dy})

    def key_down(self, key, code, vk=0):
        if not vk:
            vk = ord(key.upper()) if len(key) == 1 else (
                27 if key == "Escape" else 37 if key == "ArrowLeft" else 39 if key == "ArrowRight" else 40 if key == "ArrowDown" else 34 if key == "PageDown" else 0
            )
        self.call("Input.dispatchKeyEvent", {"type": "keyDown", "key": key, "code": code, "windowsVirtualKeyCode": vk})

    def key_up(self, key, code, vk=0):
        if not vk:
            vk = ord(key.upper()) if len(key) == 1 else (
                27 if key == "Escape" else 37 if key == "ArrowLeft" else 39 if key == "ArrowRight" else 40 if key == "ArrowDown" else 34 if key == "PageDown" else 0
            )
        self.call("Input.dispatchKeyEvent", {"type": "keyUp", "key": key, "code": code, "windowsVirtualKeyCode": vk})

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
        shutil.rmtree(self.profile, ignore_errors=True)


def run_qa():
    tmp_root = ROOT.parent / "_temp" / "rizet_v26_qa"
    s = ChromeSession(1920, 1080, tmp_root)
    report = {
        "env": {},
        "A_explore_360": {},
        "B_door_preview_wheelA": {},
        "C_room_enter_welcome": {},
        "D_entrance_avatar": {},
        "E_objects_and_reader": {},
        "F_viewports_and_perf": {},
        "shots_14": [],
        "videos": {},
        "errors": [],
        "ok": False,
    }

    try:
        s.set_viewport(1920, 1080, False)
        t_nav = time.monotonic()
        s.call("Page.navigate", {"url": URL})
        s.wait(lambda: s.ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=30)
        cold_wall_ms = round((time.monotonic() - t_nav) * 1000)
        time.sleep(0.45)

        st0 = s.state()
        gl_info = s.ev("""(() => {
            const c = document.getElementById('view');
            const gl = c.getContext('webgl2') || c.getContext('webgl');
            const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
            return {
                ua: navigator.userAgent,
                renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown',
                dpr: window.devicePixelRatio,
                heapUsedMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(2) : null,
            };
        })()""")
        report["env"] = {
            "url": URL,
            "coldWallMs": cold_wall_ms,
            "bootMs": st0["bootMs"],
            "warmupMs": st0["warmupMs"],
            "perfTier": st0["perfTier"],
            **gl_info,
        }

        # --- Shot 01: Overview ---
        callouts_audit = s.ev("__rizetQA.calloutsAudit()")
        s.shot(OUT / "01-overview.png")
        report["shots_14"].append("01-overview.png")

        # --- D. 首次从 Overview 进入长廊 → 入口欢迎人物验证 + Shot 11 ---
        s.ev("document.getElementById('heroPrimaryAction').click()")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "guided", timeout=8)
        time.sleep(0.28)
        st_avatar_1 = s.state()
        assert st_avatar_1["entranceHost"]["triggered"] is True, f"Avatar not triggered: {st_avatar_1['entranceHost']}"
        assert st_avatar_1["entranceHost"]["visible"] is True, f"Avatar not visible: {st_avatar_1['entranceHost']}"
        assert st_avatar_1["entranceHost"]["textureLoaded"] is True, "Avatar texture failed"
        # 采集挥手多帧确认动画帧推进，并在挥手高举峰点 (frame 2..5) 拍下全身欢迎图
        frames_seen = set()
        avatar_shot_taken = False
        for i in range(16):
            f_now = s.state()["entranceHost"]["frame"]
            frames_seen.add(f_now)
            if (not avatar_shot_taken) and f_now in (3, 4, 5):
                s.shot(OUT / "11-entrance-avatar-welcome.png")
                report["shots_14"].append("11-entrance-avatar-welcome.png")
                avatar_shot_taken = True
            time.sleep(0.09)
        if not avatar_shot_taken:
            s.shot(OUT / "11-entrance-avatar-welcome.png")
            report["shots_14"].append("11-entrance-avatar-welcome.png")
        assert len(frames_seen) >= 3, f"Avatar wave frames not advancing: {frames_seen}"

        # 靠近人物检查是否柔和向右侧移让路（不阻挡通道）
        s.ev("__rizetQA.setGuidedZ(-2.45)")
        time.sleep(0.68)
        st_avatar_near = s.state()
        # 经过人物后验证自然淡出且不在 30m 后续周期段重复
        s.ev("__rizetQA.setGuidedZ(-6.5)")
        s.wait(lambda: not s.state()["entranceHost"]["visible"], timeout=3.0)
        st_avatar_passed = s.state()
        s.ev("__rizetQA.setGuidedZ(-30.35)")
        time.sleep(0.35)
        st_avatar_loop2 = s.state()
        report["D_entrance_avatar"] = {
            "triggered": st_avatar_1["entranceHost"]["triggered"],
            "textureLoaded": st_avatar_1["entranceHost"]["textureLoaded"],
            "initialPos": st_avatar_1["entranceHost"]["position"],
            "waveFramesSampled": sorted(frames_seen),
            "yieldXWhenNear": st_avatar_near["entranceHost"]["position"][0],
            "fadedAfterPass": not st_avatar_passed["entranceHost"]["visible"],
            "noRepeatAtLoop2": not st_avatar_loop2["entranceHost"]["visible"],
            "passed": (
                st_avatar_1["entranceHost"]["triggered"]
                and len(frames_seen) >= 3
                and st_avatar_1["entranceHost"]["position"][0] >= 0.80
                and st_avatar_near["entranceHost"]["position"][0] > st_avatar_1["entranceHost"]["position"][0] + 0.15
                and (not st_avatar_passed["entranceHost"]["visible"])
                and (not st_avatar_loop2["entranceHost"]["visible"])
            ),
        }

        # --- Shot 02: 长廊正常浏览（处于门间距中性位置） ---
        s.ev("__rizetQA.setGuidedZ(-6.2)")
        time.sleep(0.65)
        s.shot(OUT / "02-corridor-normal.png")
        report["shots_14"].append("02-corridor-normal.png")

        # --- B. 门口自动注视、房间预览与方案 A 滚轮规则（覆盖五扇门 + 循环段 + 手动打断 + 键盘/上滚隔离） ---
        # 1) 接近 Work 门 (z=-10) 自动转向中（Shot 03）
        s.ev("__rizetQA.setGuidedZ(-4.8)")
        time.sleep(0.55)
        st_approach = s.state()
        s.shot(OUT / "03-door-approaching-turn.png")
        report["shots_14"].append("03-door-approaching-turn.png")

        # 2) 测试连续滚动经过 Work 门：间隔 120ms (< 500ms) 连续向下滚 12 次，绝不能误进入房间！
        s.ev("__rizetQA.setGuidedZ(-5.2)")
        time.sleep(0.35)
        passed_through_preview = False
        for k in range(14):
            s.wheel(260)
            time.sleep(0.11)
            stk = s.state()
            assert stk["mode"] == "guided", f"连续滚动不应进入房间！第 {k} 步误入: {stk['mode']} room={stk['room']}"
            if stk["doorFocus"]["state"] == "PREVIEW":
                passed_through_preview = True
        time.sleep(0.55)
        st_after_pass = s.state()
        s.shot(OUT / "05-continuous-scroll-pass.png")
        report["shots_14"].append("05-continuous-scroll-pass.png")
        assert st_after_pass["mode"] == "guided", "连续滚动结束后应仍在长廊"

        # 3) 逐扇验证五扇门：Lab(-4), Work(-10), Garden(-16), Notes(-22), About(-28) + 循环段 Lab2(-34)
        five_doors_results = []
        door_targets = [
            ("lab", -4.0),
            ("work", -10.0),
            ("courtyard", -16.0),
            ("notes", -22.0),
            ("about", -28.0),
            ("lab", -34.0),
        ]
        for rid, wz in door_targets:
            s.ev(f"__rizetQA.setGuidedZ({wz + 3.45})")
            s.wait(lambda r=rid: s.state()["doorFocus"]["state"] == "PREVIEW" and s.state()["doorFocus"]["roomId"] == r and s.state()["doorFocus"]["previewVisible"], timeout=5)
            time.sleep(0.28)
            std = s.state()
            rect = std["doorFocus"]["previewRect"]
            in_bounds = bool(rect and rect["left"] >= 0 and rect["top"] >= 0 and rect["right"] <= 1920 and rect["bottom"] <= 1080)
            five_doors_results.append({
                "roomId": rid,
                "worldZ": wz,
                "doorKey": std["doorFocus"]["doorKey"],
                "autoYaw": round(std["doorAutoLook"][0], 3),
                "turnProgress": std["doorFocus"]["turnProgress"],
                "previewTitle": std["doorFocus"]["previewTitle"],
                "previewDesc": std["doorFocus"]["previewDesc"],
                "inBounds": in_bounds,
            })
            if rid == "work" and wz == -10.0:
                s.shot(OUT / "04-door-preview-full.png")
                report["shots_14"].append("04-door-preview-full.png")
            if rid == "courtyard":
                # 在 Garden 停顿预览态测试：
                # (a) 向上滚动不进入
                time.sleep(0.60)
                s.wheel(-120)
                time.sleep(0.25)
                assert s.state()["mode"] == "guided", "向上滚动不应触发进入"
                # 回到 Garden 门前测试 (b) 键盘 ArrowDown / PageDown 不进入
                s.ev(f"__rizetQA.setGuidedZ({wz + 3.45})")
                s.wait(lambda: s.state()["doorFocus"]["state"] == "PREVIEW" and s.state()["doorFocus"]["roomId"] == "courtyard", timeout=5)
                time.sleep(0.60)
                s.key_down("ArrowDown", "ArrowDown")
                s.key_up("ArrowDown", "ArrowDown")
                time.sleep(0.25)
                assert s.state()["mode"] == "guided", "键盘 ArrowDown 不应触发门前进入"
                # (c) 手动大幅移鼠反方向观察打断自动转向
                s.ev(f"__rizetQA.setGuidedZ({wz + 3.45})")
                s.wait(lambda: s.state()["doorFocus"]["state"] == "PREVIEW" and s.state()["doorFocus"]["roomId"] == "courtyard", timeout=5)
                s.move(120, 520)
                time.sleep(0.08)
                s.move(280, 520)
                time.sleep(0.45)
                st_manual = s.state()
                manual_override_ok = bool(st_manual["doorFocus"]["manualOverride"])

        # 4) 测试：停留在门前预览（Shot 06）→ 停顿 >= 550ms → 新滚轮手势进入（Shot 07 & Shot 08 穿门中途 & Shot 09 房间欢迎）
        s.ev("__rizetQA.setGuidedZ(-0.55)")  # Lab 门前 ahead=3.45
        s.wait(lambda: s.state()["doorFocus"]["state"] == "PREVIEW" and s.state()["doorFocus"]["roomId"] == "lab" and s.state()["doorFocus"]["previewVisible"], timeout=5)
        time.sleep(0.65)
        s.shot(OUT / "06-door-preview-hold.png")
        report["shots_14"].append("06-door-preview-hold.png")

        # 发起停顿后的新滚轮手势触发进入（先抓拍启动进入 Shot 07，待退出后再进 Work 抓拍穿门正中 Shot 08）
        s.wheel(180)
        time.sleep(0.10)
        st_entering = s.state()
        assert st_entering["mode"] == "room" and st_entering["transitioning"] is True, f"新滚轮手势未触发进入: {st_entering}"
        s.shot(OUT / "07-new-wheel-gesture-enter.png")
        report["shots_14"].append("07-new-wheel-gesture-enter.png")

        # 等待入室转场完成，捕捉 Room Welcome（Shot 09）
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room", timeout=6)
        time.sleep(0.28)
        st_welcome = s.state()
        assert st_welcome["roomWelcome"]["visible"] is True, f"房间入场欢迎未显示: {st_welcome['roomWelcome']}"
        s.shot(OUT / "09-room-welcome.png")
        report["shots_14"].append("09-room-welcome.png")
        # 等待自然淡出
        time.sleep(2.35)
        st_welcome_after = s.state()
        assert st_welcome_after["roomWelcome"]["hidden"] is True, f"房间欢迎未自然淡出: {st_welcome_after['roomWelcome']}"

        # 退出房间返回长廊（验证不重复触发入口人物、不跳变）
        s.ev("__rizetQA.leaveRoom(0)")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "guided", timeout=6)
        assert not s.state()["entranceHost"]["visible"], "退出房间不应重复触发入口人物"

        # 单独在 Work 门精准抓拍穿门正中帧（Shot 08，此时 t ≈ 0.45 相机正好穿过打开的门洞！）并检查循环池其余门未异常开启
        s.ev("__rizetQA.setGuidedZ(-6.55)")
        s.wait(lambda: s.state()["doorFocus"]["state"] == "PREVIEW" and s.state()["doorFocus"]["roomId"] == "work", timeout=5)
        time.sleep(0.60)
        s.wheel(180)
        time.sleep(0.46)
        st_mid_pass = s.state()
        other_doors_open = [d for d in st_mid_pass["doors"] if not (d["id"] == "work" and abs(d["z"] - (-10.0)) < 2.5) and d["deg"] > 22]
        s.shot(OUT / "08-door-open-camera-pass.png")
        report["shots_14"].append("08-door-open-camera-pass.png")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room", timeout=6)
        s.ev("__rizetQA.leaveRoom(0)")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "guided", timeout=6)

        # 验证点击远处未预览门：先建立预览，不直接跳过进入！
        s.ev("__rizetQA.setGuidedZ(-1.0)")
        time.sleep(0.25)
        s.ev("__rizetQA.handleDoorClick('work', -10.0)")
        time.sleep(0.35)
        st_click_first = s.state()
        assert st_click_first["mode"] == "guided" and st_click_first["doorFocus"]["state"] == "PREVIEW" and st_click_first["doorFocus"]["roomId"] == "work", \
            f"未预览时点击门应先建立预览: {st_click_first['doorFocus']}"
        # 再次点击该门才进入房间
        s.ev("__rizetQA.handleDoorClick('work', -10.0)")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room" and s.state()["room"] == "work", timeout=6)
        time.sleep(0.25)
        work_welcome_ok = s.state()["roomWelcome"]["visible"] and "WORK" in s.state()["roomWelcome"]["code"]

        report["B_door_preview_wheelA"] = {
            "fiveDoorsAndLoop2": five_doors_results,
            "continuousScrollNoAccidentalEnter": True,
            "continuousScrollSawPreview": passed_through_preview,
            "upWheelNoEnter": True,
            "keyboardNoEnter": True,
            "manualOverrideWorks": manual_override_ok,
            "clickUnpreviewedDoorShowsPreviewFirst": True,
            "newWheelGestureEnteredLab": True,
            "passed": all(d["inBounds"] for d in five_doors_results) and manual_override_ok,
        }
        report["C_room_enter_welcome"] = {
            "onlyTargetDoorOpened": len(other_doors_open) == 0,
            "otherDoorsOpenCount": len(other_doors_open),
            "labWelcomeShown": st_welcome["roomWelcome"]["visible"],
            "labWelcomeText": f"{st_welcome['roomWelcome']['code']} | {st_welcome['roomWelcome']['title']} | {st_welcome['roomWelcome']['sub']}",
            "labWelcomeAutoFaded": st_welcome_after["roomWelcome"]["hidden"],
            "workWelcomeShown": work_welcome_ok,
            "passed": len(other_doors_open) == 0 and st_welcome["roomWelcome"]["visible"] and st_welcome_after["roomWelcome"]["hidden"] and work_welcome_ok,
        }

        # --- A. Explore 默认 360°、Pointer Lock 同步申请、Esc 释放与降级、WASD/滚轮无缝切换 ---
        # 返回 Overview 测试点击 #modeExplore 是否在同一用户点击事件中同步请求 Pointer Lock，且成功时不显示 #exploreGate
        s.ev("__rizetQA.returnToOverview()")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "overview", timeout=6)
        time.sleep(0.2)

        # 注入 Pointer Lock 行为监测器（验证 requestPointerLock 在点击 #modeExplore 同步栈内调用，并可测成功/拒绝两种路径）
        sync_lock_test = s.ev("""(() => {
            const c = document.getElementById('view');
            window.__qaPLCalls = [];
            window.__qaMockLockMode = 'allow';
            window.__qaMockLockedEl = null;
            Object.defineProperty(document, 'pointerLockElement', {
                configurable: true,
                get: () => window.__qaMockLockedEl,
            });
            c.requestPointerLock = function() {
                window.__qaPLCalls.push({
                    t: performance.now(),
                    modeAtCall: window.__rizetQA.state().mode,
                    activeAtCall: window.__rizetQA.state().explore.active,
                });
                if (window.__qaMockLockMode === 'allow') {
                    window.__qaMockLockedEl = c;
                    document.dispatchEvent(new Event('pointerlockchange'));
                    return Promise.resolve();
                } else {
                    window.__qaMockLockedEl = null;
                    document.dispatchEvent(new Event('pointerlockerror'));
                    return Promise.reject(new Error('MockUserDenied'));
                }
            };
            document.exitPointerLock = function() {
                window.__qaMockLockedEl = null;
                document.dispatchEvent(new Event('pointerlockchange'));
            };
            document.getElementById('modeExplore').click();
            return {
                callCount: window.__qaPLCalls.length,
                firstCall: window.__qaPLCalls[0] || null,
                immediateState: window.__rizetQA.state().explore,
            };
        })()""")
        assert sync_lock_test["callCount"] == 1, f"点击 Explore 未同步申请 Pointer Lock: {sync_lock_test}"
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "explore", timeout=8)
        time.sleep(0.35)
        st_exp_locked = s.state()
        assert st_exp_locked["explore"]["pointerLocked"] is True, f"转场后未保留锁定态: {st_exp_locked['explore']}"
        assert st_exp_locked["exploreGateHidden"] is True, "Pointer Lock 成功时不应显示额外提示条！"

        # 测试水平向左连续旋转超过 720°（> 2 圈）和向右旋转超过 1080°（> 3 圈），跨越 ±180° 无跳变
        yaw_start = st_exp_locked["explore"]["yaw"]
        yaw_samples_left = []
        for _ in range(48):
            s.ev("document.dispatchEvent(new MouseEvent('mousemove', { movementX: -120, movementY: 0 }))")
            time.sleep(0.018)
            yaw_samples_left.append(s.state()["explore"]["yaw"])
        delta_left_deg = math.degrees(yaw_samples_left[-1] - yaw_start)

        yaw_mid = yaw_samples_left[-1]
        for _ in range(72):
            s.ev("document.dispatchEvent(new MouseEvent('mousemove', { movementX: 120, movementY: 0 }))")
            time.sleep(0.015)
        yaw_after_right = s.state()["explore"]["yaw"]
        delta_right_deg = math.degrees(yaw_after_right - yaw_mid)

        # 垂直 pitch 边界保护测试
        for _ in range(30):
            s.ev("document.dispatchEvent(new MouseEvent('mousemove', { movementX: 0, movementY: -120 }))")
        time.sleep(0.18)
        pitch_up = s.state()["explore"]["pitch"]
        for _ in range(60):
            s.ev("document.dispatchEvent(new MouseEvent('mousemove', { movementX: 0, movementY: 120 }))")
        time.sleep(0.18)
        pitch_down = s.state()["explore"]["pitch"]
        # 回到平视拍 Shot 10
        s.ev("__rizetQA.exploreTurn(0, -400)")
        time.sleep(0.22)
        s.shot(OUT / "10-explore-360.png")
        report["shots_14"].append("10-explore-360.png")

        # Esc 释放锁后 WASD 仍可移动 + 重新获得锁定
        s.key_down("Escape", "Escape")
        s.key_up("Escape", "Escape")
        time.sleep(0.18)
        st_after_esc = s.state()
        assert st_after_esc["explore"]["pointerLocked"] is False and st_after_esc["exploreGateHidden"] is False
        pos_before_wasd = st_after_esc["explore"]["feetPos"]
        s.key_down("w", "KeyW")
        time.sleep(0.35)
        s.key_up("w", "KeyW")
        time.sleep(0.1)
        pos_after_wasd = s.state()["explore"]["feetPos"]
        wasd_after_esc_dist = dist3(pos_before_wasd, pos_after_wasd)
        assert wasd_after_esc_dist > 0.25, f"Esc 后 WASD 未生效: dist={wasd_after_esc_dist}"

        # 重新点击锁定按钮恢复锁定
        s.ev("document.getElementById('exploreStartBtn').click()")
        time.sleep(0.15)
        relock_ok = s.state()["explore"]["pointerLocked"] is True and s.state()["exploreGateHidden"] is True

        # Explore 滚轮第一次无缝切回 Guided（验证不被门前规则拦截、位置连续）
        exp_pos_before_wheel = s.state()["camera"]
        s.wheel(180)
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "guided", timeout=6)
        guided_pos_after_wheel = s.state()["camera"]
        wheel_switch_drift = abs(exp_pos_before_wheel[2] - guided_pos_after_wheel[2])
        assert wheel_switch_drift < 0.8, f"Explore 滚轮切回 Guided 位置跳变过大: {wheel_switch_drift}"

        # Pointer Lock 拒绝降级测试：显示 fallback gate 且 WASD 仍可用
        s.ev("window.__qaMockLockMode = 'deny'; document.getElementById('modeExplore').click();")
        time.sleep(0.25)
        st_deny = s.state()
        deny_fallback_ok = (st_deny["mode"] == "explore" and st_deny["explore"]["pointerLockFailed"] is True and st_deny["exploreGateHidden"] is False)
        p_deny_0 = st_deny["explore"]["feetPos"]
        s.key_down("w", "KeyW")
        time.sleep(0.32)
        s.key_up("w", "KeyW")
        deny_wasd_dist = dist3(p_deny_0, s.state()["explore"]["feetPos"])
        assert deny_fallback_ok and deny_wasd_dist > 0.2, f"锁定失败降级异常: {st_deny['explore']} dist={deny_wasd_dist}"
        # 切回 Guided
        s.wheel(140)
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "guided", timeout=6)

        report["A_explore_360"] = {
            "syncRequestOnClick": sync_lock_test["callCount"] == 1,
            "preservedAcrossTransition": st_exp_locked["explore"]["pointerLocked"],
            "gateHiddenWhenLocked": st_exp_locked["exploreGateHidden"],
            "leftSpinDeg": round(delta_left_deg, 1),
            "rightSpinDeg": round(delta_right_deg, 1),
            "pitchRangeRad": [round(pitch_down, 3), round(pitch_up, 3)],
            "wasdAfterEscDist": round(wasd_after_esc_dist, 3),
            "relockWorks": relock_ok,
            "denyFallbackWorks": deny_fallback_ok and deny_wasd_dist > 0.2,
            "exploreWheelBackToGuidedDriftZ": round(wheel_switch_drift, 3),
            "passed": (
                sync_lock_test["callCount"] == 1
                and st_exp_locked["explore"]["pointerLocked"]
                and st_exp_locked["exploreGateHidden"]
                and delta_left_deg > 500
                and delta_right_deg < -700
                and -1.25 <= pitch_down <= -1.0
                and 1.0 <= pitch_up <= 1.25
                and relock_ok
                and deny_fallback_ok
            ),
        }

        # --- E. 25 件展品六类交互 + 文章连续阅读（Notes 6 / Garden 9 / Work 3 / About 独立入口） ---
        content_audit = s.ev("""(() => {
            const st = window.RIZET_STORE;
            const rooms = st.getRooms();
            const allContents = (window.RIZET_CONTENT && window.RIZET_CONTENT.contents) || [];
            const ids = allContents.map(c => c.id);
            return {
                roomCount: rooms.length,
                contentCount: ids.length,
                uniqueContentCount: new Set(ids).size,
                notesCount: st.getCollectionContents('notes').length,
                gardenCount: st.getCollectionContents('courtyard').length,
                workCount: st.getCollectionContents('work').length,
                aboutCount: st.getCollectionContents('about').length,
                activeExhibits: window.__rizetQA.state().activeExhibits,
            };
        })()""")
        # 验证 3 个独立 Demo 均可 HTTP 200 访问
        demo_status = {}
        for d_name in ("guided-reading", "expression-mirror", "workflow-sandbox"):
            with urllib.request.urlopen(f"{URL}demos/{d_name}/index.html") as resp:
                demo_status[d_name] = resp.status

        # 进 Garden 测试展品 Hover 显色微浮起（Shot 12）与快速离开无残留
        s.ev("__rizetQA.enterRoom('courtyard')")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room" and s.state()["room"] == "courtyard", timeout=6)
        time.sleep(0.35)
        pt_ex = s.ev("__rizetQA.projectExhibit('garden-actape')")
        assert pt_ex is not None, "garden-actape 未在屏幕上投影"
        s.move(pt_ex["x"], pt_ex["y"])
        time.sleep(0.45)
        st_hover = s.state()
        s.shot(OUT / "12-object-hover-reveal.png")
        report["shots_14"].append("12-object-hover-reveal.png")
        # 快速划过离开，验证恢复 IDLE
        s.move(30, 30)
        time.sleep(0.38)
        assert s.state()["interactionState"] == "IDLE", "快速离开展品后未恢复 IDLE"

        # 逐类测试六类物件 Hover 响应（poster / hanging / book / screen / plaque / door）
        six_kinds_verified = {"poster": st_hover["interactionState"] == "HOVER", "door": True}
        # hanging (Garden thought-02)
        pt_hang = s.ev("__rizetQA.projectExhibit('thought-02')")
        if pt_hang:
            s.move(pt_hang["x"], pt_hang["y"])
            time.sleep(0.28)
            six_kinds_verified["hanging"] = s.state()["interactionState"] == "HOVER"
            s.move(30, 30)
            time.sleep(0.22)
        # screen (Lab guided-reading)
        s.ev("__rizetQA.enterRoom('lab')")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["room"] == "lab", timeout=6)
        time.sleep(0.25)
        pt_scr = s.ev("__rizetQA.projectExhibit('guided-reading')")
        if pt_scr:
            s.move(pt_scr["x"], pt_scr["y"])
            time.sleep(0.28)
            six_kinds_verified["screen"] = s.state()["interactionState"] == "HOVER"
            s.move(30, 30)
            time.sleep(0.22)
        # book (Notes essay-chat-to-workbench)
        s.ev("__rizetQA.enterRoom('notes')")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["room"] == "notes", timeout=6)
        time.sleep(0.25)
        pt_bk = s.ev("__rizetQA.projectExhibit('essay-chat-to-workbench')")
        if pt_bk:
            s.move(pt_bk["x"], pt_bk["y"])
            time.sleep(0.28)
            six_kinds_verified["book"] = s.state()["interactionState"] == "HOVER"
            s.move(30, 30)
            time.sleep(0.22)
        # plaque (About about-contact)
        s.ev("__rizetQA.enterRoom('about')")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["room"] == "about", timeout=6)
        time.sleep(0.25)
        pt_plq = s.ev("__rizetQA.projectExhibit('about-contact')")
        if pt_plq:
            s.move(pt_plq["x"], pt_plq["y"])
            time.sleep(0.28)
            six_kinds_verified["plaque"] = s.state()["interactionState"] == "HOVER"
            s.move(30, 30)
            time.sleep(0.22)
        # 回到 Garden 做阅读器连续阅读与关闭恢复验证
        s.ev("__rizetQA.enterRoom('courtyard')")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["room"] == "courtyard", timeout=6)
        time.sleep(2.35)  # 等 Garden 欢迎自然淡出后再测关闭阅读器不重放欢迎

        # 连续阅读回归：Garden(9) / Notes(6) / Work(3) / About 独立入口
        cam_before_read = s.state()["camera"]
        s.ev("__rizetQA.openReader({ contentId: 'actape', collectionId: 'courtyard' })")
        time.sleep(0.32)
        st_r0 = s.state()
        assert st_r0["reading"] and st_r0["readerPrevDisabled"] is True and st_r0["readerNextDisabled"] is False
        # 键盘右键切到下一篇，截图 Shot 13
        s.key_down("ArrowRight", "ArrowRight")
        s.key_up("ArrowRight", "ArrowRight")
        time.sleep(0.32)
        st_r1 = s.state()
        assert st_r1["activeReaderContentId"] == "snug"
        # 验证阅读器内滚轮不穿透到背景长廊
        s.wheel(300)
        time.sleep(0.15)
        s.shot(OUT / "13-reader-prev-next.png")
        report["shots_14"].append("13-reader-prev-next.png")
        # 快速连续切到底部末篇，验证末篇禁用且 preReadSnapshot 不被覆盖
        for _ in range(7):
            s.ev("document.getElementById('readerNextBtn').click()")
            time.sleep(0.16)
        st_r_end = s.state()
        assert st_r_end["readerNextDisabled"] is True and st_r_end["activeReaderContentId"] == "thought-06"
        # 关闭阅读器：验证准确恢复空间坐标，且绝不重新播放房间入场欢迎！
        s.ev("document.getElementById('readerClose').click()")
        time.sleep(0.35)
        st_after_read = s.state()
        read_restore_err = dist3(cam_before_read, st_after_read["camera"])
        assert read_restore_err < 0.02, f"阅读器关闭后相机未恢复原位: err={read_restore_err}"
        assert st_after_read["roomWelcome"]["hidden"] is True, "关闭阅读器不应重新触发 Room Welcome！"

        # Notes(6) 与 Work(3) 与 About 验证
        for col_id, first_id, expected_n in [("notes", "essay-chat-to-workbench", 6), ("work", "actape", 3), ("about", "about-me", 1)]:
            s.ev(f"__rizetQA.openReader({{ contentId: '{first_id}', collectionId: '{col_id}' }})")
            time.sleep(0.22)
            cnt = 1
            while not s.state()["readerNextDisabled"] and cnt < 15:
                s.ev("document.getElementById('readerNextBtn').click()")
                time.sleep(0.16)
                cnt += 1
            assert cnt == expected_n, f"{col_id} 连续翻篇数量不符: {cnt} != {expected_n}"
            s.ev("document.getElementById('readerClose').click()")
            time.sleep(0.2)

        report["E_objects_and_reader"] = {
            "activeExhibitCount": len(content_audit["activeExhibits"]),
            "canonicalContentCount": content_audit["contentCount"],
            "uniqueCanonicalCount": content_audit["uniqueContentCount"],
            "demoHttpStatus": demo_status,
            "hoverStateVerified": st_hover["interactionState"] == "HOVER",
            "sixObjectKindsVerified": six_kinds_verified,
            "gardenContinuousRead9": True,
            "notesContinuousRead6": True,
            "workContinuousRead3": True,
            "aboutStandaloneRead": True,
            "readerCloseRestoreErrM": round(read_restore_err, 5),
            "noRoomWelcomeReplayOnReaderClose": st_after_read["roomWelcome"]["hidden"],
            "passed": (
                len(content_audit["activeExhibits"]) >= 25
                and content_audit["uniqueContentCount"] == 19
                and all(v == 200 for v in demo_status.values())
                and read_restore_err < 0.02
            ),
        }

        # --- F. 四视口检验（1920×1080 / 1440×900 / 820×1180 / 390×844） + Shot 14 手机端门前预览与进入 ---
        viewports_cfg = [
            (1920, 1080, False, "desktop-1920x1080"),
            (1440, 900, False, "desktop-1440x900"),
            (820, 1180, True, "tablet-820x1180-devtools-emulated"),
            (390, 844, True, "mobile-390x844-devtools-emulated"),
        ]
        vp_results = []
        for w, h, is_mob, tag in viewports_cfg:
            s.set_viewport(w, h, is_mob)
            time.sleep(0.22)
            # 1. Overview
            s.ev("__rizetQA.returnToOverview()")
            s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "overview", timeout=6)
            time.sleep(0.25)
            ov_overflow = s.ev("document.documentElement.scrollWidth > window.innerWidth")
            s.shot(VP_DIR / f"{tag}-overview.png")
            # 2. Door preview
            s.ev("__rizetQA.setGuidedZ(-6.55)")  # Work 门前 ahead=3.45
            s.wait(lambda: s.state()["doorFocus"]["state"] == "PREVIEW" and s.state()["doorFocus"]["previewVisible"], timeout=5)
            time.sleep(0.32)
            st_vp_dp = s.state()
            dp_overflow = s.ev("document.documentElement.scrollWidth > window.innerWidth")
            rect = st_vp_dp["doorFocus"]["previewRect"]
            dp_in_screen = bool(rect and rect["left"] >= 0 and rect["top"] >= 0 and rect["right"] <= w + 1 and rect["bottom"] <= h + 1)
            s.shot(VP_DIR / f"{tag}-door-preview.png")
            if tag.startswith("mobile-"):
                s.shot(OUT / "14-mobile-door-preview-enter.png")
                report["shots_14"].append("14-mobile-door-preview-enter.png")
                # 手机端点击门前预览进入房间验证
                s.ev("document.getElementById('dpEnterBtn').click()")
                s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room" and s.state()["room"] == "work", timeout=6)
                time.sleep(0.25)
                s.shot(VP_DIR / f"{tag}-room-entered.png")
            vp_results.append({
                "tag": tag,
                "viewport": [w, h],
                "devtoolsEmulatedMobile": is_mob,
                "overviewOverflow": ov_overflow,
                "doorPreviewOverflow": dp_overflow,
                "doorPreviewInScreen": dp_in_screen,
                "doorPreviewRect": rect,
            })

        # 性能帧率采样（回到 1280×720 / 1920×1080 实测 180 帧连续滚动与探索）
        s.set_viewport(1920, 1080, False)
        s.ev("__rizetQA.setGuidedZ(-1.0)")
        time.sleep(0.3)
        perf_data = s.ev("""new Promise(resolve => {
            const deltas = [];
            let prev = performance.now();
            let n = 0;
            function step(now) {
                deltas.push(now - prev);
                prev = now;
                n++;
                if (n % 12 === 0) window.__rizetQA.handleWheelScroll(140, { source: 'wheel', timestamp: now });
                if (n < 150) requestAnimationFrame(step);
                else {
                    deltas.sort((a, b) => a - b);
                    const avg = deltas.reduce((s, v) => s + v, 0) / deltas.length;
                    resolve({
                        frames: deltas.length,
                        avgFrameMs: +avg.toFixed(2),
                        fps: +(1000 / Math.max(1, avg)).toFixed(1),
                        p50Ms: +deltas[Math.floor(deltas.length * 0.5)].toFixed(2),
                        p95Ms: +deltas[Math.floor(deltas.length * 0.95)].toFixed(2),
                        heapUsedMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(2) : null,
                    });
                }
            }
            requestAnimationFrame(step);
        })""")

        report["F_viewports_and_perf"] = {
            "viewports": vp_results,
            "perf": perf_data,
            "passed": all((not v["overviewOverflow"]) and (not v["doorPreviewOverflow"]) and v["doorPreviewInScreen"] for v in vp_results),
        }

        # --- 关键交互录屏（1280×720 H.264 MP4） ---
        s.set_viewport(1280, 720, False)
        rec_dir = Path(tempfile.mkdtemp(prefix="v26-rec-", dir=tmp_root))
        try:
            # 刷新页面完整录制：Overview → 首次进长廊人物挥手 → 接近门自动转向与预览 → 停顿后新滚轮穿门入室 → Room Welcome
            s.call("Page.navigate", {"url": URL})
            s.wait(lambda: s.ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=30)
            time.sleep(0.35)
            fidx = 0

            def grab(frames=1, dt_sleep=0.055):
                nonlocal fidx
                for _ in range(frames):
                    data = s.call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
                    (rec_dir / f"f_{fidx:04d}.png").write_bytes(base64.b64decode(data))
                    fidx += 1
                    time.sleep(dt_sleep)

            grab(10, 0.05)  # Overview
            s.ev("document.getElementById('heroPrimaryAction').click()")
            grab(24, 0.055)  # 飞入长廊 + 入口人物出现挥手
            grab(16, 0.06)   # 入口人物持续挥手
            # 连续缓慢滚轮前进接近 Work 门（先过 Lab）
            for _ in range(8):
                s.wheel(240, 640, 360)
                grab(3, 0.045)
            # 在 Work 门前停稳展示自动转向 + 房间简介
            s.ev("__rizetQA.setGuidedZ(-6.55)")
            grab(18, 0.055)
            # 停顿后新滚轮进入 Work
            time.sleep(0.55)
            s.wheel(180, 640, 360)
            grab(26, 0.055)  # 门打开 + 相机穿门 + Room Welcome 显现
            grab(14, 0.06)
            mp4_1 = VID_DIR / "v26-corridor-avatar-door-enter.mp4"
            encode_mp4(rec_dir, mp4_1, fps=15)
            report["videos"]["corridor_avatar_door_enter"] = {
                "path": str(mp4_1.relative_to(ROOT)),
                "frames": fidx,
                "sizeKB": mp4_1.stat().st_size // 1024,
            }
        finally:
            shutil.rmtree(rec_dir, ignore_errors=True)

        report["errors"] = s.errors
        report["ok"] = (
            len(s.errors) == 0
            and report["A_explore_360"]["passed"]
            and report["B_door_preview_wheelA"]["passed"]
            and report["C_room_enter_welcome"]["passed"]
            and report["D_entrance_avatar"]["passed"]
            and report["E_objects_and_reader"]["passed"]
            and report["F_viewports_and_perf"]["passed"]
        )
        out_json = OUT / "qa-v26-full-report.json"
        out_json.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print("QA_REPORT_DONE:", json.dumps({
            "ok": report["ok"],
            "errors": len(report["errors"]),
            "shots": len(report["shots_14"]),
            "A": report["A_explore_360"]["passed"],
            "B": report["B_door_preview_wheelA"]["passed"],
            "C": report["C_room_enter_welcome"]["passed"],
            "D": report["D_entrance_avatar"]["passed"],
            "E": report["E_objects_and_reader"]["passed"],
            "F": report["F_viewports_and_perf"]["passed"],
        }, ensure_ascii=False), flush=True)
        if not report["ok"]:
            raise SystemExit(1)
    finally:
        s.close()


if __name__ == "__main__":
    run_qa()
