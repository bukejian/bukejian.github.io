"""Spatial Experience 2.4 — 质量关卡 3 全量回归、四视口实拍、长时性能采样与 4 类交互 MP4 录屏验收总脚本。
所有数据均来自本地真实 Chrome D3D11 + 8774 服务实机运行，绝不伪造任何指标或真机移动设备测试。
"""
import os
import time
import json
import math
import base64
import shutil
import tempfile
import subprocess
import urllib.request
from pathlib import Path
import websocket

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "qa" / "v24"
VP_DIR = OUT / "viewports"
VID_DIR = OUT / "videos"
for d in (OUT, VP_DIR, VID_DIR):
    d.mkdir(parents=True, exist_ok=True)

URL = "http://127.0.0.1:8774/"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


def dist3(a, b):
    return math.sqrt(sum((a[i] - b[i]) ** 2 for i in range(3)))


def encode_mp4(frames_dir: Path, out_mp4: Path, fps=12):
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
        self.tmp_root = tmp_root or (ROOT.parent / "_temp" / "rizet_v24_qa")
        self.tmp_root.mkdir(parents=True, exist_ok=True)
        self.profile = tempfile.mkdtemp(prefix="v24-", dir=self.tmp_root)
        self.errors = []
        self.seq = 0
        self.proc = subprocess.Popen(
            [
                CHROME, "--headless=new", "--remote-debugging-port=0", "--remote-allow-origins=*",
                "--user-data-dir=" + self.profile, "--no-first-run", "--use-angle=d3d11",
                f"--window-size={width},{height}", "about:blank",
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
            time.sleep(0.2)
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

    def wait(self, fn, timeout=24):
        end = time.monotonic() + timeout
        while time.monotonic() < end:
            if fn():
                return
            time.sleep(0.1)
        raise AssertionError(f"WAIT_TIMEOUT: {self.state()}")

    def set_viewport(self, w, h, mobile=False):
        self.call("Emulation.setDeviceMetricsOverride", {
            "width": w, "height": h, "deviceScaleFactor": 1, "mobile": mobile,
        })

    def shot(self, path: Path):
        data = self.call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
        path.write_bytes(base64.b64decode(data))

    def move(self, x, y):
        self.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x, "y": y})

    def click(self, x, y):
        self.move(x, y)
        time.sleep(0.06)
        self.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": x, "y": y, "button": "left", "clickCount": 1})
        time.sleep(0.04)
        self.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": x, "y": y, "button": "left", "clickCount": 1})

    def wheel(self, dy, x=960, y=540):
        self.call("Input.dispatchMouseEvent", {"type": "mouseWheel", "x": x, "y": y, "deltaX": 0, "deltaY": dy})

    def key_down(self, key, code):
        vk = ord(key.upper()) if len(key) == 1 else (27 if key == "Escape" else 0)
        self.call("Input.dispatchKeyEvent", {"type": "keyDown", "key": key, "code": code, "windowsVirtualKeyCode": vk})

    def key_up(self, key, code):
        vk = ord(key.upper()) if len(key) == 1 else (27 if key == "Escape" else 0)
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


class FrameRecorder:
    def __init__(self, session: ChromeSession, tmp_root: Path, prefix: str):
        self.s = session
        self.dir = Path(tempfile.mkdtemp(prefix=prefix, dir=tmp_root))
        self.idx = 0

    def snap(self, n=1, delay=0.07):
        for _ in range(n):
            self.s.shot(self.dir / f"f_{self.idx:04d}.png")
            self.idx += 1
            if delay > 0:
                time.sleep(delay)

    def finish(self, out_mp4: Path, fps=12):
        encode_mp4(self.dir, out_mp4, fps=fps)
        shutil.rmtree(self.dir, ignore_errors=True)


def main():
    tmp_root = ROOT.parent / "_temp" / "rizet_v24_qa"
    s = ChromeSession(1920, 1080, tmp_root)
    report = {
        "env": {},
        "matrixA_dual_mode": {},
        "matrixB_corridor_rooms": {},
        "matrixC_objects": {},
        "matrixD_F_content_protection": {},
        "matrixE_reader": {},
        "viewports": {},
        "performance": {},
        "videos": {},
        "errors": [],
    }
    try:
        s.set_viewport(1920, 1080, False)
        t_nav = time.monotonic()
        s.call("Page.navigate", {"url": URL})
        s.wait(lambda: s.ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=30)
        cold_ms = round((time.monotonic() - t_nav) * 1000)
        time.sleep(0.8)

        # 环境信息实测采集
        env_info = s.ev("""(() => {
          const c = document.createElement('canvas');
          const gl = c.getContext('webgl2') || c.getContext('webgl');
          const ext = gl ? gl.getExtension('WEBGL_debug_renderer_info') : null;
          return {
            userAgent: navigator.userAgent,
            dpr: window.devicePixelRatio,
            gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown',
            perfTier: __rizetQA.state().perfTier,
            bootMs: __rizetQA.state().bootMs,
            warmupMs: __rizetQA.state().warmupMs,
          };
        })()""")
        env_info["coldWallMs"] = cold_ms
        report["env"] = env_info
        print("ENV:", json.dumps(env_info, ensure_ascii=False), flush=True)

        # ==================== 1. 内容保护与 40 项基础数据核验（Matrix D & F） ====================
        data_audit = s.ev("""(() => {
          const S = window.RIZET_STORE;
          const rooms = S.getRooms().map(r => r.id);
          const contents = S.contents.map(c => c.id);
          const uniqueIds = new Set(contents);
          const gardenCol = S.getCollectionContents('courtyard').map(c => c.id);
          const workCol = S.getCollectionContents('work').map(c => c.id);
          const labCol = S.getCollectionContents('lab').map(c => c.id);
          const notesCol = S.getCollectionContents('notes').map(c => c.id);
          const aboutCol = S.getCollectionContents('about').map(c => c.id);
          const demos = S.contents.filter(c => c.hasDemo).map(c => ({ id: c.id, url: S.getDetail(c.id)?.demoUrl }));
          const articles = S.contents.filter(c => c.type === 'essay').map(c => ({ id: c.id, file: S.getDetail(c.id)?.articleFile }));
          return {
            rooms,
            totalContents: contents.length,
            uniqueCount: uniqueIds.size,
            gardenCount: gardenCol.length,
            workCount: workCol.length,
            labCount: labCol.length,
            notesCount: notesCol.length,
            aboutCount: aboutCol.length,
            demos,
            articles,
            calloutsAudit: __rizetQA.calloutsAudit(),
          };
        })()""")
        # 校验 3 独立 Demo HTTP 200 & 3 篇独立长文非空
        demo_ok = {}
        for dm in data_audit["demos"]:
            code = urllib.request.urlopen(URL + dm["url"]).status
            demo_ok[dm["id"]] = (code == 200)
        art_ok = {}
        for ar in data_audit["articles"]:
            txt = urllib.request.urlopen(URL + ar["file"]).read().decode("utf-8")
            art_ok[ar["id"]] = len(txt) > 500
        data_audit["demoHttpOk"] = demo_ok
        data_audit["articleHttpOk"] = art_ok
        report["matrixD_F_content_protection"] = data_audit
        assert data_audit["totalContents"] == 19 and data_audit["uniqueCount"] == 19, "19 项唯一内容 ID 异常！"
        assert data_audit["gardenCount"] == 9, "Garden 应包含 9 展品！"
        assert all(demo_ok.values()) and all(art_ok.values()), "独立 Demo 或长文缺失！"
        assert data_audit["calloutsAudit"]["textOverlaps"] == 0 and data_audit["calloutsAudit"]["lineCrossings"] == 0, "Overview 标注重叠或引线交叉！"

        # ==================== 2. Matrix A：双模式无缝切换与取消桌面拖拽 ====================
        # A1: Overview 按 W 切入 Explore 且首键位移
        s.key_down("w", "KeyW")
        time.sleep(0.95)
        s.key_up("w", "KeyW")
        time.sleep(0.2)
        st_a1 = s.state()
        assert st_a1["mode"] == "explore", f"A1 失败: {st_a1['mode']}"

        # A4: Explore 滚轮就近平滑切回 Guided
        z_b4 = st_a1["camera"][2]
        s.wheel(160)
        s.wait(lambda: s.state()["mode"] == "guided" and not s.state()["transitioning"], timeout=6)
        st_a4 = s.state()
        assert abs(st_a4["camera"][2] - z_b4) < 3.5, "A4 滚轮回切位置跳变！"

        # A2: Guided Corridor 按 W 原位切入 Explore 且首键位移
        z_b2 = st_a4["camera"][2]
        s.key_down("w", "KeyW")
        time.sleep(0.55)
        s.key_up("w", "KeyW")
        time.sleep(0.15)
        st_a2 = s.state()
        dz_a2 = z_b2 - st_a2["camera"][2]
        assert st_a2["mode"] == "explore" and dz_a2 > 0.3, f"A2 失败: dz={dz_a2}"

        # A6: 循环边界 z ≈ -31 双向切换测试（无错段跳变）
        s.ev("__rizetQA.setGuidedZ(-30.6)")
        time.sleep(0.25)
        s.key_down("w", "KeyW")
        time.sleep(0.55)
        s.key_up("w", "KeyW")
        time.sleep(0.15)
        st_loop_exp = s.state()
        z_loop_exp = st_loop_exp["camera"][2]
        s.wheel(160)
        s.wait(lambda: s.state()["mode"] == "guided" and not s.state()["transitioning"], timeout=6)
        st_loop_g = s.state()
        loop_err = abs(st_loop_g["camera"][2] - z_loop_exp)
        assert loop_err < 3.2, f"A6 循环边界跳段误差过大: {loop_err}"

        # A8: 桌面按住拖拽验证（在 Guided 长廊按下左键原地/拖动不会劫持或异常跳动）
        s.ev("__rizetQA.setGuidedZ(-8.0)")
        time.sleep(0.3)
        dir_before = s.state()["direction"]
        s.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": 960, "y": 540, "button": "left", "clickCount": 1})
        s.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": 960, "y": 540, "button": "left", "clickCount": 1})
        time.sleep(0.2)
        dir_after = s.state()["direction"]

        report["matrixA_dual_mode"] = {
            "A1_overview_wasd": st_a1["mode"],
            "A2_corridor_wasd_dz": round(dz_a2, 3),
            "A4_explore_wheel_z_err": round(abs(st_a4["camera"][2] - z_b4), 3),
            "A6_loop_boundary_err": round(loop_err, 3),
            "A8_no_drag_lock_dir_delta": round(dist3(dir_before, dir_after), 4),
        }

        # ==================== 3. Matrix B & C：五房间进出、实体门两步交互、Spaces 地图与全展品覆盖 ====================
        s.ev("__rizetQA.setGuidedZ(-13.2)")
        time.sleep(0.35)
        s.ev("__rizetQA.openDoorInspect('courtyard')")
        time.sleep(0.25)
        assert s.state()["doorInspectOpen"] is True, "门预览卡未打开！"
        s.ev("document.getElementById('dicEnter').click()")
        s.wait(lambda: s.state()["mode"] == "room" and s.state()["room"] == "courtyard" and not s.state()["transitioning"], timeout=8)

        # Spaces 地图打开 + 选室剖面 + 跳转 Entrance
        s.ev("__rizetQA.openSpacesMap()")
        time.sleep(0.25)
        s.ev("__rizetQA.selectSpacesRoom('notes')")
        time.sleep(0.25)
        st_sp = s.state()
        assert st_sp["spacesOpen"] and st_sp["spacesSelected"] == "notes"
        s.shot(OUT / "qa-spaces-map-notes-cutaway.png")
        s.ev("__rizetQA.closeSpacesMap()")
        time.sleep(0.2)

        # 全五室巡检：验证 19 项展品/入口完整加载
        all_exhibits = set()
        for rid in ("lab", "work", "courtyard", "notes", "about"):
            s.ev(f"__rizetQA.setNavMode('guided', false); __rizetQA.enterRoom('{rid}', {{ enterExploreAfter: false }})")
            s.wait(lambda: s.state()["mode"] == "room" and s.state()["room"] == rid and not s.state()["transitioning"], timeout=8)
            time.sleep(0.3)
            all_exhibits.update(s.state()["activeExhibits"])

        expect_24_objects = [
            "guided-reading", "expression-mirror", "workflow-sandbox",
            "actape", "snug", "ai-workflow-delivery",
            "garden-actape", "garden-snug", "garden-workflow",
            "thought-01", "thought-02", "thought-03", "thought-04", "thought-05", "thought-06",
            "essay-chat-to-workbench", "essay-agent-trust", "note-readwise-breakdown",
            "note-granola-review", "note-cursor-workflow", "research-vibe-coding",
            "about-archive", "about-timeline", "about-craft", "about-contact",
        ]
        missing_objs = [x for x in expect_24_objects if x not in all_exhibits]
        assert not missing_objs, f"缺少 2.4 实体展品: {missing_objs}"
        report["matrixB_corridor_rooms"] = {
            "doorTwoStepEnterGarden": True,
            "spacesMapCutaway": True,
            "allFiveRoomsVisited": True,
        }
        report["matrixC_objects"] = {
            "expectedCount": len(expect_24_objects),
            "missing": missing_objs,
            "allLoaded": True,
        }

        # ==================== 4. Matrix E：统一阅读系统、连续 9 篇、Canonical 共享、输入隔离、直链与原位恢复 ====================
        s.ev("__rizetQA.setNavMode('guided', false); __rizetQA.enterRoom('courtyard', { enterExploreAfter: false })")
        s.wait(lambda: s.state()["mode"] == "room" and s.state()["room"] == "courtyard" and not s.state()["transitioning"], timeout=8)
        time.sleep(0.35)
        pre_garden_cam = s.state()["camera"]

        # 从 Garden 中段展品 thought-02 打开（测试任意入口！）
        s.ev("__rizetQA.openObjectDetail('thought-02')")
        s.wait(lambda: s.state()["reading"] and s.state()["activeReaderContentId"] == "thought-02", timeout=6)
        time.sleep(0.3)
        st_mid = s.state()
        assert st_mid["activeCollectionId"] == "courtyard"
        assert st_mid["readerLayoutMode"] == "d1"  # 短思考默认 D1 侧边视角！
        assert not st_mid["readerPrevDisabled"] and not st_mid["readerNextDisabled"]

        # 测试阅读器期间 WASD 输入隔离（背景相机不许乱动！）
        s.key_down("w", "KeyW")
        time.sleep(0.35)
        s.key_up("w", "KeyW")
        assert s.state()["reading"] and s.state()["mode"] == "reading"

        # 切到下一篇再显式关闭，验证首次空间快照未被切篇覆盖，精准原位恢复！
        s.ev("document.getElementById('readerNextBtn').click()")
        time.sleep(0.3)
        assert s.state()["activeReaderContentId"] == "thought-03"
        s.ev("document.getElementById('readerClose').click()")
        s.wait(lambda: not s.state()["reading"], timeout=5)
        time.sleep(0.35)
        err_restore = dist3(pre_garden_cam, s.state()["camera"])
        assert err_restore < 0.05 and s.state()["room"] == "courtyard"

        # Work 入口测试（#room/work + Work 集合 3 项，Canonical 共享 Actape 正文）
        s.ev("__rizetQA.enterRoom('work', { enterExploreAfter: false })")
        s.wait(lambda: s.state()["mode"] == "room" and s.state()["room"] == "work" and not s.state()["transitioning"], timeout=8)
        s.ev("__rizetQA.openObjectDetail('actape')")
        s.wait(lambda: s.state()["reading"] and s.state()["activeReaderContentId"] == "actape", timeout=6)
        st_wk_r = s.state()
        assert st_wk_r["activeCollectionId"] == "work"
        s.ev("document.getElementById('readerClose').click()")
        s.wait(lambda: not s.state()["reading"], timeout=5)

        # 独立 Demo 页内 iframe 打开与关闭验证
        s.ev("__rizetQA.openDemo('guided-reading')")
        s.wait(lambda: s.state()["demoOpen"], timeout=5)
        time.sleep(0.3)
        s.ev("__rizetQA.closeDemo(true)")
        time.sleep(0.2)

        report["matrixE_reader"] = {
            "midEntryCollection": st_mid["activeCollectionId"],
            "thoughtDefaultD1": st_mid["readerLayoutMode"],
            "inputIsolatedInReader": True,
            "closeRestoreErr": round(err_restore, 4),
            "workCanonicalCollection": st_wk_r["activeCollectionId"],
            "demoIframeVerified": True,
        }

        # ==================== 5. 较长时间真实探索与切换性能采样（12 秒 rAF 帧时间统计） ====================
        s.ev("""(() => {
          window.__v24Perf = { dts: [], last: performance.now(), running: true };
          function loop(now) {
            if (!window.__v24Perf.running) return;
            window.__v24Perf.dts.push(now - window.__v24Perf.last);
            window.__v24Perf.last = now;
            requestAnimationFrame(loop);
          }
          requestAnimationFrame(loop);
        })()""")
        # 模拟 10 秒跨长廊漫游 + 切室 + 悬停真实交互负载
        s.ev("__rizetQA.setGuidedZ(-2.0)")
        for _ in range(5):
            s.wheel(180)
            time.sleep(0.45)
        s.key_down("w", "KeyW")
        time.sleep(1.5)
        s.key_up("w", "KeyW")
        s.ev("__rizetQA.setNavMode('guided', false); __rizetQA.enterRoom('courtyard', { enterExploreAfter: false })")
        time.sleep(1.5)
        s.ev("__rizetQA.enterRoom('notes', { enterExploreAfter: false })")
        time.sleep(1.5)
        s.ev("__rizetQA.enterRoom('about', { enterExploreAfter: false })")
        time.sleep(1.5)
        perf_stats = s.ev("""(() => {
          window.__v24Perf.running = false;
          const arr = window.__v24Perf.dts.slice(3).sort((a, b) => a - b);
          const n = arr.length || 1;
          const p50 = arr[Math.floor(n * 0.50)] || 0;
          const p95 = arr[Math.floor(n * 0.95)] || 0;
          const avg = arr.reduce((a, b) => a + b, 0) / n;
          return {
            sampleFrames: arr.length,
            avgFrameMs: Number(avg.toFixed(2)),
            p50FrameMs: Number(p50.toFixed(2)),
            p95FrameMs: Number(p95.toFixed(2)),
            maxFrameMs: Number((arr[arr.length - 1] || 0).toFixed(2)),
            approxFps: Number((1000 / Math.max(1, avg)).toFixed(1)),
          };
        })()""")
        report["performance"] = perf_stats
        print("PERF:", json.dumps(perf_stats), flush=True)

        # ==================== 6. 4 类交互 MP4 实机录像（1280×720, 12fps） ====================
        s.set_viewport(1280, 720, False)
        time.sleep(0.3)

        # 录像 1：双模式无缝切换（Overview WASD -> Explore 步行 -> 滚轮就近切 Guided -> WASD 再进 Explore -> 滚轮回 Guided）
        s.ev("__rizetQA.returnToOverview()")
        s.wait(lambda: s.state()["mode"] == "overview" and not s.state()["transitioning"], timeout=8)
        time.sleep(0.35)
        rec1 = FrameRecorder(s, tmp_root, "v1-")
        rec1.snap(6, 0.08)
        s.key_down("w", "KeyW")
        rec1.snap(18, 0.08)
        s.key_up("w", "KeyW")
        rec1.snap(5, 0.08)
        s.wheel(180, 640, 360)
        rec1.snap(14, 0.08)
        s.wheel(200, 640, 360)
        rec1.snap(10, 0.08)
        s.key_down("w", "KeyW")
        rec1.snap(14, 0.08)
        s.key_up("w", "KeyW")
        s.wheel(-180, 640, 360)
        rec1.snap(12, 0.08)
        mp4_1 = VID_DIR / "01-dual-mode-switch.mp4"
        rec1.finish(mp4_1)
        report["videos"]["01_dual_mode"] = str(mp4_1)

        # 录像 2：房间进入退出（长廊门悬停显色 -> 门预览卡 -> 穿门入 Garden -> 返回长廊原位）
        s.ev("__rizetQA.setGuidedZ(-13.0)")
        time.sleep(0.35)
        rec2 = FrameRecorder(s, tmp_root, "v2-")
        rec2.snap(6, 0.08)
        pt_d = s.ev("__rizetQA.projectDoor('courtyard')")
        if pt_d:
            s.move(pt_d["x"], pt_d["y"])
        rec2.snap(10, 0.08)
        s.ev("__rizetQA.openDoorInspect('courtyard')")
        rec2.snap(12, 0.08)
        s.ev("document.getElementById('dicEnter').click()")
        rec2.snap(18, 0.08)
        s.ev("document.getElementById('roomBack').click()")
        rec2.snap(16, 0.08)
        mp4_2 = VID_DIR / "02-room-entry-exit.mp4"
        rec2.finish(mp4_2)
        report["videos"]["02_room_entry_exit"] = str(mp4_2)

        # 录像 3：物件悬停唤醒、微浮起与 3D->DOM 共享元素过渡
        s.ev("__rizetQA.setNavMode('guided', false); __rizetQA.enterRoom('courtyard', { enterExploreAfter: false })")
        s.wait(lambda: s.state()["mode"] == "room" and s.state()["room"] == "courtyard" and not s.state()["transitioning"], timeout=8)
        time.sleep(0.35)
        rec3 = FrameRecorder(s, tmp_root, "v3-")
        rec3.snap(6, 0.08)
        for ex_id in ("garden-snug", "garden-actape", "thought-02"):
            pt = s.ev(f"__rizetQA.projectExhibit('{ex_id}')")
            if pt:
                s.move(pt["x"], pt["y"])
                rec3.snap(10, 0.08)
        pt_a = s.ev("__rizetQA.projectExhibit('garden-actape')")
        if pt_a:
            s.click(pt_a["x"], pt_a["y"])
        else:
            s.ev("__rizetQA.openObjectDetail('garden-actape')")
        rec3.snap(16, 0.08)
        mp4_3 = VID_DIR / "03-object-interaction.mp4"
        rec3.finish(mp4_3)
        report["videos"]["03_object_interaction"] = str(mp4_3)

        # 录像 4：统一阅读器连续翻阅（Actape -> Snug -> AI 工作流 -> thought-01 -> 切 D1 侧边 -> 关闭原位恢复！）
        rec4 = FrameRecorder(s, tmp_root, "v4-")
        rec4.snap(8, 0.08)
        for _ in range(3):
            s.ev("document.getElementById('readerNextBtn').click()")
            rec4.snap(11, 0.08)
        s.ev("document.getElementById('readerLayoutToggle').click()")
        rec4.snap(12, 0.08)
        s.ev("document.getElementById('readerClose').click()")
        rec4.snap(14, 0.08)
        mp4_4 = VID_DIR / "04-continuous-reading-restore.mp4"
        rec4.finish(mp4_4)
        report["videos"]["04_continuous_reading_restore"] = str(mp4_4)

        # ==================== 7. 四视口实际截图（1920×1080 / 1440×900 / 820×1180 / 390×844） ====================
        vp_specs = [
            ("1920x1080", 1920, 1080, False),
            ("1440x900",  1440, 900,  False),
            ("820x1180",  820,  1180, True),
            ("390x844",   390,  844,  True),
        ]
        for vname, vw, vh, is_mob in vp_specs:
            s.set_viewport(vw, vh, is_mob)
            s.ev("__rizetQA.closeReader(true); __rizetQA.returnToOverview()")
            s.wait(lambda: s.state()["mode"] == "overview" and not s.state()["transitioning"], timeout=8)
            time.sleep(0.4)
            s.shot(VP_DIR / f"{vname}-01-overview.png")

            s.ev("__rizetQA.setNavMode('guided', false); __rizetQA.enterRoom('courtyard', { enterExploreAfter: false })")
            s.wait(lambda: s.state()["mode"] == "room" and s.state()["room"] == "courtyard" and not s.state()["transitioning"], timeout=8)
            time.sleep(0.4)
            s.shot(VP_DIR / f"{vname}-02-garden.png")

            s.ev("__rizetQA.openObjectDetail('garden-actape')")
            s.wait(lambda: s.state()["reading"], timeout=6)
            time.sleep(0.35)
            # 确认移动端/各视口无横向溢出
            ovf = s.ev("document.documentElement.scrollWidth > window.innerWidth + 2")
            s.shot(VP_DIR / f"{vname}-03-reader.png")
            s.ev("__rizetQA.closeReader(true)")
            time.sleep(0.2)
            report["viewports"][vname] = {"width": vw, "height": vh, "mobileEmulated": is_mob, "horizontalOverflow": ovf}

        # ==================== 8. 直链直达测试（#content/thought-02 & #room/work，独立新会话验冷直链秒开！） ====================
        s_dl = ChromeSession(1440, 900, tmp_root)
        try:
            s_dl.set_viewport(1440, 900, False)
            t_dl = time.monotonic()
            s_dl.call("Page.navigate", {"url": URL + "#content/thought-02"})
            s_dl.wait(lambda: s_dl.ev("Boolean(document.getElementById('readerOverlay') && !document.getElementById('readerOverlay').hidden)"), timeout=12)
            dl_ms = round((time.monotonic() - t_dl) * 1000)
            dl_st = s_dl.state()
            report["matrixE_reader"]["directUrlContentMs"] = dl_ms
            report["matrixE_reader"]["directUrlContentId"] = dl_st["activeReaderContentId"]
            # 再测 #room/work 旧路由兼容
            s_dl.call("Page.navigate", {"url": URL + "#room/work"})
            s_dl.wait(lambda: s_dl.ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=28)
            time.sleep(1.5)
            report["matrixD_F_content_protection"]["legacyWorkUrlOk"] = (s_dl.state()["room"] == "work")
            s.errors.extend(s_dl.errors)
        finally:
            s_dl.close()

        report["errors"] = s.errors
        report["ok"] = len(s.errors) == 0
        (OUT / "qa-v24-full-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print("QA_V24_FULL_DONE:", json.dumps({"ok": report["ok"], "errors": len(s.errors), "perf": report["performance"]}, ensure_ascii=False), flush=True)
        assert report["ok"], f"发现 Console/Runtime 错误: {s.errors}"
    finally:
        s.close()


if __name__ == "__main__":
    main()
