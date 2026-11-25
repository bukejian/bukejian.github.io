"""Spatial Experience 2.5 — 全量自动化 QA、11 项必出截图、双引擎同机位对照、Explore 通行/碰撞、40 项回归、性能采样与关键录屏脚本。
运行目标：http://127.0.0.1:8775/（独立 2.5 Worktree），同时与 2.4 只读参考图做三图对照。
"""
import os
import re
import time
import json
import math
import base64
import shutil
import tempfile
import subprocess
import urllib.request
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import websocket

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "qa" / "v25"
VP_DIR = OUT / "viewports"
VID_DIR = OUT / "videos"
for d in (OUT, VP_DIR, VID_DIR):
    d.mkdir(parents=True, exist_ok=True)

URL = "http://127.0.0.1:8775/"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


def dist3(a, b):
    return math.sqrt(sum((a[i] - b[i]) ** 2 for i in range(3)))


def load_fonts():
    try:
        return ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 22), ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 17)
    except Exception:
        d = ImageFont.load_default()
        return d, d


def make_grid_compare(title: str, items: list, out_path: Path):
    """横排拼合 2 或 3 张同机位对照图。items = [(Path, caption), ...]"""
    W, H = 960, 540
    PAD = 22
    HEADER = 54
    CAP = 40
    n = len(items)
    canvas = Image.new("RGB", (W * n + PAD * (n + 1), HEADER + H + CAP + PAD), (242, 240, 235))
    draw = ImageDraw.Draw(canvas)
    f_title, f_sub = load_fonts()
    draw.text((PAD, 14), title, fill=(32, 35, 33), font=f_title)
    for i, (p, cap) in enumerate(items):
        x0 = PAD + i * (W + PAD)
        y0 = HEADER
        im = Image.open(p).convert("RGB").resize((W, H), Image.LANCZOS)
        canvas.paste(im, (x0, y0))
        draw.rectangle([x0, y0, x0 + W - 1, y0 + H - 1], outline=(172, 139, 92), width=2)
        draw.text((x0 + 4, y0 + H + 8), cap, fill=(32, 35, 33), font=f_sub)
    canvas.save(out_path)
    print(f"COMPARE_OK: {out_path.name}", flush=True)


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
        self.tmp_root = tmp_root or (ROOT.parent / "_temp" / "rizet_v25_qa")
        self.tmp_root.mkdir(parents=True, exist_ok=True)
        self.profile = tempfile.mkdtemp(prefix="v25-", dir=self.tmp_root)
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

    def wait(self, fn, timeout=25):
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


def check_water_zero():
    """Matrix A：水景清零静态源码与运行资产扫描。"""
    forbidden = [
        "waterUniforms", "waterMat", "corManifest.water", "water.glb",
        "ReflectingPoolWater", "PoolBasinBed", "PoolRimWest", "PoolRimEast",
        "PoolRimSouth", "PoolRimNorth", "PreviewWaterMat",
    ]
    scan_files = [
        ROOT / "app.js",
        ROOT / "explore.js",
        ROOT / "scripts" / "build_corridor_and_doors.py",
        ROOT / "scripts" / "build_v24_garden.py",
        ROOT / "scenes" / "corridor" / "manifest.json",
        ROOT / "scenes" / "courtyard" / "manifest.json",
    ]
    hits = []
    for f in scan_files:
        txt = f.read_text(encoding="utf-8", errors="ignore")
        for kw in forbidden:
            for idx, line in enumerate(txt.splitlines(), 1):
                # 忽略纯中文注释中说明“已移除”的历史说明，只抓真实代码/字段引用
                stripped = line.strip()
                if stripped.startswith("#") or stripped.startswith("//") or stripped.startswith("/*") or stripped.startswith("*"):
                    continue
                if kw in line:
                    hits.append({"file": f.name, "line": idx, "keyword": kw, "code": stripped[:100]})
    water_glb_exists = (ROOT / "scenes" / "corridor" / "water.glb").exists()
    cor_man = json.loads((ROOT / "scenes" / "corridor" / "manifest.json").read_text(encoding="utf-8"))
    return {
        "waterGlbExists": water_glb_exists,
        "manifestHasWater": "water" in cor_man,
        "codeKeywordHits": hits,
        "passed": (not water_glb_exists) and ("water" not in cor_man) and (len(hits) == 0),
    }


def walk_to(s: ChromeSession, tx, tz, label, max_sec=6.5, tol=0.45):
    t0 = time.monotonic()
    while time.monotonic() - t0 < max_sec:
        st = s.state()
        fx, fy, fz = st["explore"]["feetPos"]
        dx, dz = tx - fx, tz - fz
        if math.hypot(dx, dz) <= tol:
            s.ev("__rizetQA.exploreMoveKey('w', false)")
            time.sleep(0.10)
            st2 = s.state()
            return {"label": label, "target": [tx, tz], "reached": [round(st2["explore"]["feetPos"][0], 3), round(st2["explore"]["feetPos"][2], 3)], "y": round(st2["explore"]["feetPos"][1], 3), "zone": st2["explore"]["zoneId"], "ok": True}
        desired_yaw = math.atan2(-dx, -dz)
        cur_yaw = st["explore"]["yaw"]
        diff = (desired_yaw - cur_yaw + math.pi) % (2 * math.pi) - math.pi
        s.ev(f"__rizetQA.exploreTurn({(-diff / 0.0022):.2f}, 0); __rizetQA.exploreMoveKey('w', true)")
        time.sleep(0.08)
    s.ev("__rizetQA.exploreMoveKey('w', false)")
    raise AssertionError(f"WALK_BLOCKED [{label}] target=({tx},{tz}) cur={s.state()['explore']['feetPos']}")


def main():
    tmp_root = ROOT.parent / "_temp" / "rizet_v25_qa"
    s = ChromeSession(1920, 1080, tmp_root)
    report = {
        "env": {},
        "matrixA_water_zero": {},
        "matrixB_C_explore_walk_collision": {},
        "matrixD_content_regression": {},
        "matrixE_shots": {},
        "matrixF_viewports_perf": {},
        "videos": {},
        "errors": [],
    }
    try:
        # 1. Matrix A：水景清零核查
        wz = check_water_zero()
        report["matrixA_water_zero"] = wz
        assert wz["passed"], f"水景未完全清零: {wz}"

        s.set_viewport(1920, 1080, False)
        t_nav = time.monotonic()
        s.call("Page.navigate", {"url": URL})
        s.wait(lambda: s.ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=30)
        cold_ms = round((time.monotonic() - t_nav) * 1000)
        time.sleep(0.8)

        env_info = s.ev("""(() => {
          const c = document.createElement('canvas');
          const gl = c.getContext('webgl2') || c.getContext('webgl');
          const ext = gl ? gl.getExtension('WEBGL_debug_renderer_info') : null;
          const mem = performance.memory ? {
            usedJSHeapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1),
            totalJSHeapMB: +(performance.memory.totalJSHeapSize / 1048576).toFixed(1),
          } : null;
          return {
            userAgent: navigator.userAgent,
            dpr: window.devicePixelRatio,
            gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown',
            perfTier: __rizetQA.state().perfTier,
            bootMs: __rizetQA.state().bootMs,
            warmupMs: __rizetQA.state().warmupMs,
            memoryAtBoot: mem,
          };
        })()""")
        env_info["coldWallMs"] = cold_ms
        report["env"] = env_info
        print("V25_ENV:", json.dumps(env_info, ensure_ascii=False), flush=True)

        # 2. 拍摄 H01 Overview & H02 Corridor 回归图
        s.shot(OUT / "regression-h01-overview.png")
        s.ev("__rizetQA.setGuidedZ(-6.0)")
        time.sleep(0.4)
        s.shot(OUT / "regression-h02-corridor.png")

        # 3. 拍摄 11 项必出截图（E1–E10；E11 为四视口）
        def set_clean_cam(pos, tgt, fov):
            s.ev(f"""(() => {{
              document.querySelectorAll('.topbar, .room-bar, .island, .guide-banner, .explore-gate').forEach(e => e.style.visibility = 'hidden');
              __rizetQA.setInspectionCamera({json.dumps(pos)}, {json.dumps(tgt)}, {fov}, false);
            }})()""")
            time.sleep(0.3)

        def restore_ui_cam():
            s.ev("""(() => {
              document.querySelectorAll('.topbar, .room-bar, .island, .guide-banner, .explore-gate').forEach(e => e.style.visibility = '');
              __rizetQA.releaseInspectionCamera();
            })()""")
            time.sleep(0.2)

        # 先进入 Garden 常规 Guided 视点
        s.ev("__rizetQA.setNavMode('guided', false); __rizetQA.enterRoom('courtyard', { enterExploreAfter: false })")
        s.wait(lambda: s.state()["mode"] == "room" and s.state()["room"] == "courtyard" and not s.state()["transitioning"], timeout=8)
        time.sleep(0.45)
        s.shot(OUT / "02-h03-main-webgl-ui.png")

        # 1 & 2: H03_MAIN WebGL 纯净同机位（配 Blender 离线图）
        set_clean_cam([2.88, 1.56, -14.50], [3.35, 1.48, -18.80], 56)
        p_h03_webgl = OUT / "02-h03-main-webgl.png"
        s.shot(p_h03_webgl)

        # 3 & 4: H03_SOUTH WebGL 纯净同机位
        set_clean_cam([3.10, 1.56, -17.60], [3.15, 1.44, -13.20], 56)
        p_south_webgl = OUT / "04-h03-south-webgl.png"
        s.shot(p_south_webgl)

        # 7: Work 入口过渡（站在南端主步道看南段干景、石组、拱廊与 Work 方向）
        set_clean_cam([5.52, 1.56, -9.60], [6.40, 1.15, -15.40], 56)
        s.shot(OUT / "07-work-transition-webgl.png")

        # 8: Notes 北端过渡（站在北端过渡带看向 Archive 桌、主步道与南侧庭院）
        set_clean_cam([5.52, 1.56, -21.40], [6.80, 1.10, -16.80], 56)
        s.shot(OUT / "08-notes-transition-webgl.png")

        # 9: Archive 卫星桌近景（清晰展示石材低基座、胡桃木台面、哑光古铜收边、过程草图与样本块！）
        set_clean_cam([5.92, 1.46, -17.35], [7.55, 0.84, -18.20], 48)
        s.shot(OUT / "09-archive-satellite-table-closeup.png")

        # 10: 干景斜俯视总览（同 Blender OBLIQUE 机位，避开远景柏树冠，完整展现 T 型动线、1.35m 净空、卫星桌与三段景观）
        set_clean_cam([10.10, 5.45, -10.10], [5.75, 0.55, -16.65], 50)
        p_oblique_webgl = OUT / "10-dry-courtyard-oblique-webgl.png"
        s.shot(p_oblique_webgl)
        restore_ui_cam()

        # 复制/拼合 1, 3, 5, 6 离线渲染与同机位对照图
        p_h03_blender = ROOT / "scenes" / "courtyard" / "courtyard-v25-offline-H03-main.png"
        p_south_blender = ROOT / "scenes" / "courtyard" / "courtyard-v25-offline-H03-south.png"
        p_oblique_blender = ROOT / "scenes" / "courtyard" / "courtyard-v25-offline-oblique.png"
        p_v24_ref = ROOT / "docs" / "design-v24" / "H03-garden-eyelevel.png"
        p_v24_webgl = ROOT / "qa" / "v24" / "gate2-h03-webgl-clean.png"
        shutil.copy2(p_h03_blender, OUT / "01-h03-main-blender.png")
        shutil.copy2(p_south_blender, OUT / "03-h03-south-blender.png")

        make_grid_compare(
            "Spatial Experience 2.5 · H03 主视角三图对照（2.4 参考 / 2.5 Blender Cycles / 2.5 WebGL）",
            [
                (p_v24_ref if p_v24_ref.exists() else p_v24_webgl, "1. 2.4 H03 视觉方向基准（H03-garden-eyelevel.png）"),
                (p_h03_blender, "2. 2.5 Blender 5.2 Cycles OptiX（H03_MAIN）"),
                (p_h03_webgl, "3. 2.5 WebGL 实时浏览器同机位（8775）"),
            ],
            OUT / "05-compare-h03-threeway.png",
        )
        make_grid_compare(
            "Spatial Experience 2.5 · H03_SOUTH 新增 QA 机位对照（3.10, 1.56, -17.60 -> 3.15, 1.44, -13.20, FOV 56°）",
            [
                (p_south_blender, "1. 2.5 Blender 5.2 Cycles OptiX（H03_SOUTH）"),
                (p_south_webgl, "2. 2.5 WebGL 实时浏览器同机位（8775）"),
            ],
            OUT / "06-compare-h03-south.png",
        )
        if p_oblique_blender.exists():
            make_grid_compare(
                "Spatial Experience 2.5 · 干式庭院斜俯视双引擎对照（T 型动线 / 1.35m 净空 / Archive 卫星桌）",
                [
                    (p_oblique_blender, "1. 2.5 Blender Cycles 斜俯视"),
                    (p_oblique_webgl, "2. 2.5 WebGL 实时斜俯视"),
                ],
                OUT / "10b-compare-oblique.png",
            )

        # 4. Matrix B & C：Explore 全动线双向走查 + Archive 卫星桌真实碰撞阻挡验证 + 30m 周期段复用
        s.ev("__rizetQA.setGuidedZ(-15.82)")
        time.sleep(0.3)
        s.ev("__rizetQA.setNavMode('explore', true)")
        s.wait(lambda: s.state()["mode"] == "explore", timeout=6)
        time.sleep(0.6)

        walk_log = []
        for tx, tz, lbl in [
            (3.10, -15.82, "穿Garden门洞进平台"),
            (5.52, -15.82, "穿1.35m展架开口入主步道"),
            (5.52, -9.60,  "南行Work过渡带"),
            (5.52, -15.82, "返回中央"),
            (5.52, -21.30, "北行Notes过渡带"),
            (5.52, -15.82, "返回中央"),
            (8.55, -15.82, "东行横向连接带至开放东缘"),
            (5.52, -15.82, "反向回中央"),
            (5.52, -18.20, "靠近Archive卫星桌西侧主步道"),
        ]:
            walk_log.append(walk_to(s, tx, tz, lbl))

        # 验证 Archive 卫星桌碰撞阻挡：从 (5.52, -18.20) 径直朝桌心 (7.55, -18.20) 推走，应被阻挡在 x <= 7.225 - 0.28 + 0.05 ≈ 6.95！
        t_push = time.monotonic()
        while time.monotonic() - t_push < 1.6:
            st = s.state()
            fx, _, fz = st["explore"]["feetPos"]
            dyaw = (math.atan2(-(7.55 - fx), -(-18.20 - fz)) - st["explore"]["yaw"] + math.pi) % (2 * math.pi) - math.pi
            s.ev(f"__rizetQA.exploreTurn({(-dyaw / 0.0022):.2f}, 0); __rizetQA.exploreMoveKey('w', true)")
            time.sleep(0.08)
        s.ev("__rizetQA.exploreMoveKey('w', false)")
        time.sleep(0.1)
        table_stop_x = s.state()["explore"]["feetPos"][0]
        assert 6.70 <= table_stop_x <= 7.05, f"Archive 卫星桌碰撞边界异常: stop_x={table_stop_x:.3f}"

        # 反向经主步道、1.35m 展架开口与 Garden 门洞返回长廊
        walk_log.append(walk_to(s, 5.52, -15.82, "离开卫星桌回主步道中央"))
        walk_log.append(walk_to(s, 3.10, -15.82, "反向穿1.35m展架开口回平台"))
        walk_log.append(walk_to(s, 0.00, -15.82, "反向穿Garden门洞回长廊"))

        # 30m 周期段复用验证（z=-45.82）
        s.ev("__rizetQA.setGuidedZ(-45.82)")
        time.sleep(0.35)
        s.ev("__rizetQA.setNavMode('explore', true)")
        s.wait(lambda: s.state()["mode"] == "explore", timeout=6)
        time.sleep(0.6)
        walk_log.append(walk_to(s, 6.80, -45.82, "30m周期段穿门与1.35m开口入干景"))

        report["matrixB_C_explore_walk_collision"] = {
            "walkStepsPassed": len(walk_log),
            "archiveTableStopX": round(table_stop_x, 3),
            "archiveTableBlockedCleanly": True,
            "period30mVerified": True,
            "steps": walk_log,
        }

        # 5. Matrix D：全站 25 实体展品、19 Canonical Content、3 Demo、3 长文、5 房间与双模式/阅读器/返回栈回归
        s.ev("__rizetQA.setGuidedZ(-15.82)")
        time.sleep(0.25)
        all_exhibits = set()
        for rid in ("lab", "work", "courtyard", "notes", "about"):
            s.ev(f"__rizetQA.enterRoom('{rid}', {{ enterExploreAfter: false }})")
            s.wait(lambda: s.state()["mode"] == "room" and s.state()["room"] == rid and not s.state()["transitioning"], timeout=8)
            time.sleep(0.25)
            all_exhibits.update(s.state()["activeExhibits"])

        expect_25 = [
            "guided-reading", "expression-mirror", "workflow-sandbox",
            "actape", "snug", "ai-workflow-delivery",
            "garden-actape", "garden-snug", "garden-workflow",
            "thought-01", "thought-02", "thought-03", "thought-04", "thought-05", "thought-06",
            "essay-chat-to-workbench", "essay-agent-trust", "note-readwise-breakdown",
            "note-granola-review", "note-cursor-workflow", "research-vibe-coding",
            "about-archive", "about-timeline", "about-craft", "about-contact",
        ]
        missing_25 = [x for x in expect_25 if x not in all_exhibits]
        assert not missing_25, f"25 实体展品缺失: {missing_25}"

        data_audit = s.ev("""(() => {
          const S = window.RIZET_STORE;
          const ids = S.contents.map(c => c.id);
          return {
            totalContents: ids.length,
            uniqueContents: new Set(ids).size,
            gardenCol: S.getCollectionContents('courtyard').length,
            workCol: S.getCollectionContents('work').length,
            labCol: S.getCollectionContents('lab').length,
            notesCol: S.getCollectionContents('notes').length,
            aboutCol: S.getCollectionContents('about').length,
            demos: S.contents.filter(c => c.hasDemo).map(c => S.getDetail(c.id)?.demoUrl),
            articles: S.contents.filter(c => c.type === 'essay').map(c => S.getDetail(c.id)?.articleFile),
          };
        })()""")
        assert data_audit["totalContents"] == 19 and data_audit["uniqueContents"] == 19
        assert all(urllib.request.urlopen(URL + u).status == 200 for u in data_audit["demos"])
        assert all(len(urllib.request.urlopen(URL + u).read()) > 500 for u in data_audit["articles"])
        assert all((ROOT / "assets" / "spaces" / f"cutaway-{r}.png").exists() for r in ("lab", "work", "courtyard", "notes", "about"))

        # 验证 Garden 阅读连续 9 项 + 显式关闭原位恢复 + 背景输入隔离
        s.ev("__rizetQA.enterRoom('courtyard', { enterExploreAfter: false })")
        s.wait(lambda: s.state()["mode"] == "room" and s.state()["room"] == "courtyard" and not s.state()["transitioning"], timeout=8)
        time.sleep(0.3)
        cam_before_read = s.state()["camera"]
        s.ev("__rizetQA.openObjectDetail('garden-actape')")
        s.wait(lambda: s.state()["reading"] and s.state()["activeReaderContentId"] == "actape", timeout=6)
        s.key_down("w", "KeyW")
        time.sleep(0.25)
        s.key_up("w", "KeyW")
        assert s.state()["reading"] and s.state()["mode"] == "reading"
        visited = ["actape"]
        for _ in range(8):
            s.ev("document.getElementById('readerNextBtn').click()")
            time.sleep(0.22)
            visited.append(s.state()["activeReaderContentId"])
        assert len(visited) == 9 and len(set(visited)) == 9 and s.state()["readerNextDisabled"]
        s.ev("document.getElementById('readerClose').click()")
        s.wait(lambda: not s.state()["reading"], timeout=5)
        time.sleep(0.3)
        restore_err = dist3(cam_before_read, s.state()["camera"])
        assert restore_err < 0.05

        # 验证 Overview WASD + Explore 滚轮回切 Guided
        s.ev("__rizetQA.returnToOverview()")
        s.wait(lambda: s.state()["mode"] == "overview" and not s.state()["transitioning"], timeout=8)
        time.sleep(0.3)
        callouts_audit = s.ev("__rizetQA.calloutsAudit()")
        s.key_down("w", "KeyW")
        time.sleep(0.85)
        s.key_up("w", "KeyW")
        assert s.state()["mode"] == "explore"
        z_exp = s.state()["camera"][2]
        s.wheel(160)
        s.wait(lambda: s.state()["mode"] == "guided" and not s.state()["transitioning"], timeout=6)
        wheel_err = abs(s.state()["camera"][2] - z_exp)
        assert wheel_err < 3.5

        report["matrixD_content_regression"] = {
            "entities25Missing": missing_25,
            "dataAudit": data_audit,
            "gardenContinuous9": len(visited),
            "readerCloseRestoreErr": round(restore_err, 4),
            "overviewCallouts": callouts_audit,
            "exploreWheelReturnErr": round(wheel_err, 3),
        }

        # 6. 长时间 Explore 探索与性能/内存采样（约 12 秒）
        s.ev("""(() => {
          window.__v25Perf = { dts: [], last: performance.now(), running: true };
          function loop(now) {
            if (!window.__v25Perf.running) return;
            window.__v25Perf.dts.push(now - window.__v25Perf.last);
            window.__v25Perf.last = now;
            requestAnimationFrame(loop);
          }
          requestAnimationFrame(loop);
        })()""")
        s.ev("__rizetQA.setGuidedZ(-15.82)")
        time.sleep(0.3)
        s.ev("__rizetQA.setNavMode('explore', true)")
        time.sleep(0.6)
        walk_to(s, 5.52, -15.82, "perf_walk_1")
        walk_to(s, 5.52, -10.50, "perf_walk_2")
        walk_to(s, 5.52, -20.50, "perf_walk_3")
        walk_to(s, 8.20, -15.82, "perf_walk_4")
        perf = s.ev("""(() => {
          window.__v25Perf.running = false;
          const arr = window.__v25Perf.dts.slice(3).sort((a, b) => a - b);
          const n = arr.length || 1;
          const avg = arr.reduce((a, b) => a + b, 0) / n;
          const mem = performance.memory ? {
            usedJSHeapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1),
            totalJSHeapMB: +(performance.memory.totalJSHeapSize / 1048576).toFixed(1),
          } : null;
          return {
            sampleFrames: arr.length,
            avgFrameMs: +avg.toFixed(2),
            p50FrameMs: +(arr[Math.floor(n * 0.50)] || 0).toFixed(2),
            p95FrameMs: +(arr[Math.floor(n * 0.95)] || 0).toFixed(2),
            maxFrameMs: +(arr[arr.length - 1] || 0).toFixed(2),
            approxFps: +(1000 / Math.max(1, avg)).toFixed(1),
            memoryAfterExplore: mem,
          };
        })()""")
        print("V25_PERF:", json.dumps(perf), flush=True)

        # 7. 关键 2.5 干式庭院漫游录像（1280×720, 12fps）：穿门 -> 1.35m 开口 -> 环视干景 -> 走向 Archive 卫星桌 -> 南行 Work 过渡带
        s.set_viewport(1280, 720, False)
        time.sleep(0.25)
        fdir = Path(tempfile.mkdtemp(prefix="v25vid-", dir=tmp_root))
        idx = 0
        def snap(n=1, dt=0.07):
            nonlocal idx
            for _ in range(n):
                s.shot(fdir / f"f_{idx:04d}.png")
                idx += 1
                time.sleep(dt)

        s.ev("__rizetQA.setGuidedZ(-15.82)")
        time.sleep(0.3)
        s.ev("__rizetQA.setNavMode('explore', true)")
        time.sleep(0.55)
        snap(5)
        # 穿门并穿过 1.35m 开口步入干式庭院
        for tx, tz in [(3.10, -15.82), (5.52, -15.82), (5.52, -18.20), (6.50, -18.20), (5.52, -15.82), (5.52, -10.50)]:
            t0 = time.monotonic()
            while time.monotonic() - t0 < 4.5:
                st = s.state()
                fx, _, fz = st["explore"]["feetPos"]
                dx, dz = tx - fx, tz - fz
                if math.hypot(dx, dz) <= 0.45:
                    break
                diff = (math.atan2(-dx, -dz) - st["explore"]["yaw"] + math.pi) % (2 * math.pi) - math.pi
                s.ev(f"__rizetQA.exploreTurn({(-diff / 0.0022):.2f}, 0); __rizetQA.exploreMoveKey('w', true)")
                snap(1, 0.07)
            s.ev("__rizetQA.exploreMoveKey('w', false)")
            snap(3, 0.07)
        mp4_walk = VID_DIR / "v25-dry-courtyard-explore-walk.mp4"
        encode_mp4(fdir, mp4_walk, fps=12)
        shutil.rmtree(fdir, ignore_errors=True)
        report["videos"]["dry_courtyard_explore"] = str(mp4_walk)

        # 8. 四视口实际截图（1920×1080 / 1440×900 / 820×1180 / 390×844，标注 DevTools 模拟视口）
        vp_results = {}
        for vname, vw, vh, is_mob in [
            ("1920x1080", 1920, 1080, False),
            ("1440x900",  1440, 900,  False),
            ("820x1180",  820,  1180, True),
            ("390x844",   390,  844,  True),
        ]:
            s.set_viewport(vw, vh, is_mob)
            s.ev("__rizetQA.setGuidedZ(-15.82); __rizetQA.returnToOverview()")
            s.wait(lambda: s.state()["mode"] == "overview" and not s.state()["transitioning"], timeout=8)
            time.sleep(0.35)
            s.shot(VP_DIR / f"{vname}-01-overview.png")

            s.ev("__rizetQA.enterRoom('courtyard', { enterExploreAfter: false })")
            s.wait(lambda: s.state()["mode"] == "room" and s.state()["room"] == "courtyard" and not s.state()["transitioning"], timeout=8)
            time.sleep(0.35)
            s.shot(VP_DIR / f"{vname}-02-garden-dry.png")

            s.ev("__rizetQA.openObjectDetail('garden-actape')")
            s.wait(lambda: s.state()["reading"], timeout=6)
            time.sleep(0.3)
            ovf = s.ev("document.documentElement.scrollWidth > window.innerWidth + 2")
            s.shot(VP_DIR / f"{vname}-03-reader.png")
            s.ev("__rizetQA.closeReader(true)")
            time.sleep(0.2)
            vp_results[vname] = {"width": vw, "height": vh, "devtoolsEmulatedMobile": is_mob, "horizontalOverflow": ovf}
            assert not ovf, f"{vname} 存在横向溢出！"

        report["matrixF_viewports_perf"] = {"performance": perf, "viewports": vp_results}
        report["errors"] = s.errors
        report["ok"] = len(s.errors) == 0
        (OUT / "qa-v25-full-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print("QA_V25_FULL_DONE:", json.dumps({"ok": report["ok"], "errors": len(s.errors), "perf": perf}), flush=True)
        assert report["ok"], f"Console/Runtime errors: {s.errors}"
    finally:
        s.close()


if __name__ == "__main__":
    main()
