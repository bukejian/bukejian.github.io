"""Rizet Ngan · Spatial Experience 2.8 全量桌面端（Chrome 三视口 + Edge）验收、截图、性能基线与 MP4 演示录屏脚本。

输出目录：qa/v28/
- 01~26：1920x1080 全链路核心体验截图（Overview、无背板悬浮迎宾与视差礼让、五扇门、Explore 360°、五房间实拍、多视点、Lab 直开 Demo、Work vs Garden 阅读器详略、Notes 筛选分页、nihao 富文本多图/灯箱/无封面自动排版/扩展实验、双向 Shared Element、Spaces 地图）
- 27~32：1440x900 与 1280x800 桌面视口布局实测截图
- 33~35：Microsoft Edge 基础兼容性实拍截图
- rizet-spatial-2.8-walkthrough.mp4：1280x720 H.264 核心体验端到端演示录屏
- qa-v28-summary.json 与 docs/design-v28/qa-v28-summary.json：机器可读全量验收汇总报告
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
OUT = ROOT / "qa" / "v28"
OUT.mkdir(parents=True, exist_ok=True)
DOCS_OUT = ROOT / "docs" / "design-v28"
DOCS_OUT.mkdir(parents=True, exist_ok=True)

URL = "http://127.0.0.1:8776/"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
FFMPEG = r"D:\Infinitetalk-v260201\walkingwithai\ffmpeg\bin\ffmpeg.exe"


class CDPSession:
    def __init__(self, w=1920, h=1080, browser_exe=CHROME, tag="chrome"):
        tmp_base = ROOT.parent / "_temp"
        tmp_base.mkdir(parents=True, exist_ok=True)
        self.tmp = Path(tempfile.mkdtemp(prefix=f"v28qa-{tag}-", dir=tmp_base))
        self.errors = []
        self.seq = 0
        self.w = w
        self.h = h
        self.proc = subprocess.Popen(
            [
                browser_exe, "--headless=new", "--remote-debugging-port=0", "--remote-allow-origins=*",
                f"--user-data-dir={self.tmp}", "--no-first-run", "--use-angle=d3d11",
                f"--window-size={w},{h}", "about:blank",
            ],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        pf = self.tmp / "DevToolsActivePort"
        dp = None
        for _ in range(140):
            if pf.exists():
                lines = pf.read_text(encoding="utf-8").splitlines()
                if lines and lines[0].strip().isdigit():
                    dp = lines[0].strip()
                    break
            time.sleep(0.15)
        if not dp:
            raise RuntimeError(f"{tag} DevToolsActivePort 启动超时")
        tabs = json.load(urllib.request.urlopen(f"http://127.0.0.1:{dp}/json/list"))
        tab = next(t for t in tabs if t["type"] == "page")
        self.ws = websocket.create_connection(tab["webSocketDebuggerUrl"], timeout=60, suppress_origin=True)
        self.call("Page.enable")
        self.call("Runtime.enable")
        self.set_viewport(w, h)

    def set_viewport(self, w, h):
        self.w = w
        self.h = h
        self.call("Emulation.setDeviceMetricsOverride", {
            "width": w,
            "height": h,
            "deviceScaleFactor": 1,
            "mobile": False,
        })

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
        raise AssertionError(f"TIMEOUT: {json.dumps(self.state(), ensure_ascii=False)[:700]}")

    def shot(self, name, fmt="png"):
        data = self.call("Page.captureScreenshot", {"format": fmt, "captureBeyondViewport": False})["data"]
        p = OUT / name
        p.write_bytes(base64.b64decode(data))
        print("SHOT:", p.name, flush=True)
        return str(p)

    def shot_bytes(self, fmt="jpeg", quality=86):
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

    def sample_fps(self, duration_ms=1100):
        return self.ev(f"""new Promise(resolve => {{
          const dts = [];
          let last = performance.now();
          const start = last;
          function tick(now) {{
            dts.push(now - last);
            last = now;
            if (now - start >= {duration_ms}) {{
              dts.sort((a, b) => a - b);
              const avg = dts.reduce((s, v) => s + v, 0) / Math.max(1, dts.length);
              const p95 = dts[Math.min(dts.length - 1, Math.floor(dts.length * 0.95))] || avg;
              const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
              resolve({{ frames: dts.length, avgFps: Math.round(1000 / Math.max(1, avg)), p95FrameMs: Math.round(p95 * 10) / 10, heapMB: mem }});
              return;
            }}
            requestAnimationFrame(tick);
          }}
          requestAnimationFrame(tick);
        }})""")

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


def run_desktop_1920_full_qa():
    s = CDPSession(1920, 1080, CHROME, "c1920")
    report = {"viewport": "1920x1080", "browser": "Chrome", "checks": {}, "perf": {}}
    try:
        s.call("Page.navigate", {"url": URL})
        s.wait(lambda: s.ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=30)
        time.sleep(0.55)

        st0 = s.state()
        report["bootMs"] = st0["bootMs"]
        report["warmupMs"] = st0["warmupMs"]
        report["perfTier"] = st0["perfTier"]

        # 1. Overview 首页与图纸标注零重叠检查 + 全景可见性验证
        audit = s.ev("__rizetQA.calloutsAudit()")
        assert audit["textOverlaps"] == 0 and audit["heroOverlaps"] == 0 and audit["lineCrossings"] == 0, f"Overview 标注冲突: {audit}"
        assert st0["cullClosedRoomId"] is None, "Overview 模式下不应裁剪任何房间"
        report["checks"]["overview_callouts"] = audit
        report["perf"]["overview"] = s.sample_fps(1000)
        s.shot("01-overview-1920x1080.png")

        # 2. 首次进入长廊 -> 2.8 新造型无背板空间悬浮迎宾（挥手态 + 靠近 Split & Dodge 双向礼让 + 退回可逆归位）
        s.ev("__rizetQA.enterCorridor()")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "guided", timeout=8)
        s.wait(lambda: s.state()["entranceHost"]["visible"] and s.state()["entranceHost"]["frame"] in (2, 3, 4, 5), timeout=5, step=0.04)
        st_wave = s.state()["entranceHost"]
        assert st_wave["brandPanelVisible"] is True
        s.shot("02-entrance-v28-avatar-waving.png")

        # 滚轮靠近迎宾区触发 Split & Dodge 礼让（人物右退伸手示意，无背板字标柔和散开，且尚未到达 Lab 自动转头区）
        s.ev("__rizetQA.setGuidedZ(-0.18)")
        time.sleep(0.55)
        st_dodge = s.state()["entranceHost"]
        assert st_dodge["splitAmount"] > 0.30 and st_dodge["phase"] == "yielding", f"视差礼让未触发: {st_dodge}"
        s.shot("03-entrance-v28-split-dodge-yield.png")

        # 退回前庭起点，确认可逆归位
        s.ev("__rizetQA.setGuidedZ(1.05)")
        time.sleep(0.55)
        st_rev = s.state()["entranceHost"]
        assert st_rev["splitAmount"] < 0.15 and st_rev["visible"], f"退回前庭未可逆归位: {st_rev}"
        report["checks"]["entrance_v28_spatial_welcome"] = {
            "wavingFrame": st_wave["frame"],
            "splitAmountNear": st_dodge["splitAmount"],
            "yieldPhase": st_dodge["phase"],
            "reversibleBackSplit": st_rev["splitAmount"],
        }

        # 3. 房门 APPROACHING 自动注视 + 直接贴门紧凑介绍卡（绝不自动进房）+ 滚轮继续前进顺畅通过
        s.ev("__rizetQA.setGuidedZ(-6.6)")
        time.sleep(0.55)
        st_app = s.state()
        assert st_app["doorFocus"]["state"] == "APPROACHING" and st_app["doorFocus"]["stage"] == "compact" and st_app["doorFocus"]["mappedOnDoor"], f"APPROACHING 紧凑贴门卡异常: {st_app['doorFocus']}"
        assert abs(st_app["doorAutoLook"][0]) > 0.14
        s.shot("04-door-approaching-compact-on-door.png")
        z_before = st_app["camera"][2]
        for _ in range(9):
            s.wheel(260)
            time.sleep(0.07)
        time.sleep(0.35)
        st_pass = s.state()
        assert st_pass["mode"] == "guided" and st_pass["doorFocus"]["state"] != "PREVIEW" and st_pass["camera"][2] < z_before - 1.8
        report["checks"]["door_approaching_scroll_pass"] = True
        report["perf"]["corridor"] = s.sample_fps(1000)

        # 4. 五扇门 + 30m 第二循环段贴门透视预览校验 + 第二循环不复现迎宾
        door_results = []
        for rid, wz in [("lab", -4.0), ("work", -10.0), ("courtyard", -16.0), ("notes", -22.0), ("about", -28.0), ("lab", -34.0)]:
            s.ev(f"__rizetQA.setGuidedZ({wz + 3.15})")
            time.sleep(0.32)
            s.ev(f"__rizetQA.handleDoorClick('{rid}', {wz})")
            s.wait(lambda: s.state()["doorFocus"]["state"] == "PREVIEW" and s.state()["doorFocus"]["previewVisible"], timeout=4.0, step=0.05)
            time.sleep(0.12)
            st_pv = s.state()
            assert st_pv["doorFocus"]["mappedOnDoor"], f"门牌未映射到门面: {rid}@{wz} -> {st_pv['doorFocus']}"
            if rid == "work" and wz == -10.0:
                s.shot("05-door-preview-work.png")
                rect = st_pv["doorFocus"]["previewRect"]
                s.click(rect["left"] + rect["width"] * 0.5, rect["top"] + 22)
                time.sleep(0.20)
                assert s.state()["mode"] == "guided" and s.state()["doorFocus"]["state"] == "PREVIEW"
            door_results.append({"room": rid, "worldZ": wz, "mappedOnDoor": True})
            s.ev("__rizetQA.closeDoorPreviewAndRestore()")
            s.wait(lambda: s.state()["doorFocus"]["state"] != "PREVIEW", timeout=3.5, step=0.05)
            time.sleep(0.15)
        s.ev("__rizetQA.setGuidedZ(-30.35)")
        time.sleep(0.25)
        st_loop = s.state()["entranceHost"]
        assert not st_loop["visible"] and not st_loop["brandPanelVisible"]
        report["checks"]["doors_all_6_mapped"] = door_results
        report["checks"]["avatar_no_repeat_in_30m_loop"] = True

        # 5. Explore 默认 360° 环视（无 180°/360° 选择按钮 + 左键拖动 > 720° 零回弹）
        has_angle_toggle = s.ev("Boolean(document.querySelector('[data-explore-angle], #exploreAngleToggle')) || /180°|360°/.test(document.getElementById('exploreStartBtn')?.textContent || '')")
        assert not has_angle_toggle, "Explore 仍存在 180°/360° 选择按钮"
        s.ev("document.getElementById('modeExplore').click()")
        time.sleep(0.30)
        yaw0 = s.state()["explore"]["yaw"]
        for _ in range(6):
            s.drag(1200, 540, 400, 540, steps=9)
            time.sleep(0.03)
        time.sleep(0.25)
        yaw1 = s.state()["explore"]["yaw"]
        spin_deg = abs(math.degrees(yaw1 - yaw0))
        assert spin_deg > 720, f"Explore 360° 旋转不足: {spin_deg:.1f}°"
        s.shot("06-explore-360-corridor.png")
        report["checks"]["explore_360_drag_deg"] = round(spin_deg, 1)
        s.ev("__rizetQA.setNavMode('guided', true)")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] != "explore", timeout=6)

        # 6. 五大房间全视点实拍 + 内室可见性裁剪核验 + 各室核心交互验证
        room_stops_verified = {}

        # 6A. LAB · AI 实验室（4 视点 + 点击设备屏直开可玩 Demo + L2 次级按钮直达研究手稿）
        s.ev("__rizetQA.enterRoom('lab')")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room" and s.state()["room"] == "lab", timeout=8)
        time.sleep(0.45)
        st_lab = s.state()
        assert st_lab["cullClosedRoomId"] == "lab", f"进入 Lab 后内室裁剪未生效: {st_lab['cullClosedRoomId']}"
        s.shot("07-room-lab-overview.png")
        lab_ids = []
        for idx in range(4):
            s.ev(f"__rizetQA.setRoomGuideStop({idx})")
            s.wait(lambda t=idx: not s.state()["transitioning"] and s.state()["roomGuide"]["index"] == t, timeout=6)
            time.sleep(0.25)
            lab_ids.append(s.state()["roomGuide"]["stopId"])
            if idx == 1:
                s.shot("08-room-lab-stop-guided-reading.png")
        room_stops_verified["lab"] = lab_ids

        # 停留在实验 01 屏幕视点，测试悬停 L2（主按钮“打开交互 Demo” + 次级按钮“研究手稿”）与点击直开 Demo
        s.ev("__rizetQA.setRoomGuideStop(1)")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["roomGuide"]["index"] == 1, timeout=6)
        time.sleep(0.35)
        pt_scr = s.ev("__rizetQA.projectExhibit('guided-reading')")
        assert pt_scr, "未投影到 Lab 实验屏幕 guided-reading"
        s.move(pt_scr["x"], pt_scr["y"])
        time.sleep(0.35)
        l2_lab_btn = s.ev("document.getElementById('objectTagBtn')?.textContent || ''")
        l2_lab_sec = s.ev("document.getElementById('objectTagSecBtn')?.textContent || ''")
        assert "Demo" in l2_lab_btn and "手稿" in l2_lab_sec, f"Lab L2 双按钮文案异常: {l2_lab_btn} / {l2_lab_sec}"
        s.click(pt_scr["x"], pt_scr["y"])
        s.wait(lambda: s.state()["demoOpen"], timeout=6)
        time.sleep(0.45)
        s.shot("09-lab-direct-demo-guided-reading.png")
        s.ev("__rizetQA.closeDemo(false)")
        s.wait(lambda: not s.state()["demoOpen"], timeout=5)
        # 测试点击 L2 次级按钮直达研究手稿阅读器
        s.move(pt_scr["x"], pt_scr["y"])
        time.sleep(0.30)
        s.ev("document.getElementById('objectTagSecBtn').click()")
        s.wait(lambda: s.state()["reading"] and s.state()["activeReaderContentId"] == "guided-reading", timeout=5)
        time.sleep(0.30)
        s.ev("__rizetQA.closeReader(true)")
        time.sleep(0.20)
        report["checks"]["lab_direct_demo_and_notes"] = {"primaryBtn": l2_lab_btn, "secBtn": l2_lab_sec, "directDemoOk": True}
        report["perf"]["lab"] = s.sample_fps(1000)

        # 6B. WORK · 2.8 美术重塑项目案例室（4 视点 + 完整 10 维深度项目案例默认全展开）
        s.ev("__rizetQA.enterRoom('work')")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room" and s.state()["room"] == "work", timeout=8)
        time.sleep(0.45)
        assert s.state()["cullClosedRoomId"] == "work"
        s.shot("10-room-work-v28-overview.png")
        work_ids = []
        for idx in range(4):
            s.ev(f"__rizetQA.setRoomGuideStop({idx})")
            s.wait(lambda t=idx: not s.state()["transitioning"] and s.state()["roomGuide"]["index"] == t, timeout=6)
            time.sleep(0.25)
            work_ids.append(s.state()["roomGuide"]["stopId"])
            if idx == 1:
                s.shot("11-room-work-v28-stop-actape.png")
        room_stops_verified["work"] = work_ids

        # 从 Work 打开 Actape 案例，验证默认展开 10 维完整深度档案（非精炼卡）
        s.ev("__rizetQA.openReader({ contentId: 'actape', collectionId: 'work', entryContext: 'work' })")
        s.wait(lambda: s.state()["reading"] and s.state()["activeReaderContentId"] == "actape", timeout=5)
        time.sleep(0.35)
        work_reader_info = s.ev("""({
          entryContext: window.__rizetQA.state().activeEntryContext,
          hasHighlightsGrid: Boolean(document.querySelector('.garden-highlight-grid')),
          secCount: document.querySelectorAll('.struct-card').length,
        })""")
        assert work_reader_info["entryContext"] == "work" and not work_reader_info["hasHighlightsGrid"] and work_reader_info["secCount"] >= 8, f"Work 完整案例模式异常: {work_reader_info}"
        s.shot("12-reader-work-full-actape.png")
        s.ev("__rizetQA.closeReader(true)")
        time.sleep(0.20)
        report["perf"]["work"] = s.sample_fps(1000)

        # 6C. GARDEN · 中央主展场（4 视点 + 9 件展品 + Garden 精炼亮点入口模式 + 双向 Shared Element 返回）
        s.ev("__rizetQA.enterRoom('courtyard')")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room" and s.state()["room"] == "courtyard", timeout=8)
        time.sleep(0.45)
        s.shot("13-room-garden-overview.png")
        garden_ids = []
        for idx in range(4):
            s.ev(f"__rizetQA.setRoomGuideStop({idx})")
            s.wait(lambda t=idx: not s.state()["transitioning"] and s.state()["roomGuide"]["index"] == t, timeout=6)
            time.sleep(0.22)
            garden_ids.append(s.state()["roomGuide"]["stopId"])
        room_stops_verified["courtyard"] = garden_ids

        # 校验 Garden 9 件展品注册齐全
        req_garden = ["garden-actape", "garden-snug", "garden-workflow", "thought-01", "thought-02", "thought-03", "thought-04", "thought-05", "thought-06"]
        missing_g = [g for g in req_garden if g not in set(s.state()["activeExhibits"])]
        assert not missing_g, f"Garden 缺失展品: {missing_g}"

        # 在展品近赏视点点击 Actape 验证：1) 默认呈现 Garden 精炼三支柱；2) 关闭触发反向 Shared Element 精确返回原位
        s.ev("__rizetQA.setCourtyardGuideStop(1)")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["courtyardGuide"]["index"] == 1, timeout=6)
        time.sleep(0.35)
        cam_before = s.state()["camera"]
        pt_g = s.ev("__rizetQA.projectExhibit('garden-actape')")
        s.move(pt_g["x"], pt_g["y"])
        time.sleep(0.30)
        s.click(pt_g["x"], pt_g["y"])
        s.wait(lambda: s.state()["reading"] and s.state()["activeReaderContentId"] == "actape", timeout=5)
        time.sleep(0.38)
        garden_reader_info = s.ev("""({
          entryContext: window.__rizetQA.state().activeEntryContext,
          hasHighlightsGrid: Boolean(document.querySelector('.garden-highlight-grid')),
          pillarCount: document.querySelectorAll('.garden-pillar-card').length,
        })""")
        assert garden_reader_info["entryContext"] == "courtyard" and garden_reader_info["hasHighlightsGrid"] and garden_reader_info["pillarCount"] == 3, f"Garden 精炼模式异常: {garden_reader_info}"
        s.shot("14-reader-garden-brief-actape.png")
        s.ev("__rizetQA.closeReader(false)")
        time.sleep(0.55)
        after_st = s.state()
        drift = sum((after_st["camera"][i] - cam_before[i]) ** 2 for i in range(3)) ** 0.5
        assert after_st["reverseSharedPlayed"] >= 1 and not after_st["sharedTransitionActive"] and drift < 0.08
        report["checks"]["work_vs_garden_reader_focus"] = {"work": work_reader_info, "garden": garden_reader_info}
        report["checks"]["bidirectional_shared_element"] = {"reverseCount": after_st["reverseSharedPlayed"], "restoreDriftM": round(drift, 4)}
        report["checks"]["garden_9_exhibits_registered"] = True
        report["perf"]["garden"] = s.sample_fps(1000)

        # 6D. NOTES · 研究阅览室（3 视点 + 分类筛选与分页目录台 + 产品笔记拆解/测评双模板）
        s.ev("__rizetQA.enterRoom('notes')")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room" and s.state()["room"] == "notes", timeout=8)
        time.sleep(0.45)
        assert s.state()["cullClosedRoomId"] == "notes"
        s.shot("15-room-notes-overview.png")
        notes_ids = []
        for idx in range(3):
            s.ev(f"__rizetQA.setRoomGuideStop({idx})")
            s.wait(lambda t=idx: not s.state()["transitioning"] and s.state()["roomGuide"]["index"] == t, timeout=6)
            time.sleep(0.22)
            notes_ids.append(s.state()["roomGuide"]["stopId"])
        room_stops_verified["notes"] = notes_ids

        # 打开 Notes 全量目录台并逐个切换分类筛选（全部 / 文章 / 拆解 / 测评）
        s.ev("__rizetQA.openRoomDrawer('notes')")
        time.sleep(0.28)
        s.shot("16-drawer-notes-filter-all.png")
        filter_counts = {}
        for fkey in ("全部", "文章", "拆解", "测评"):
            s.ev(f"document.querySelector('#roomDrawerBody .rd-filter-tab[data-notes-filter=\"{fkey}\"]')?.click()")
            time.sleep(0.18)
            ids = s.ev("Array.from(document.querySelectorAll('#roomDrawerBody [data-content-id]')).map(el => el.dataset.contentId)")
            assert len(ids) == len(set(ids)), f"Notes 筛选 {fkey} 存在重复项: {ids}"
            filter_counts[fkey] = len(ids)
        assert filter_counts["全部"] >= 6 and filter_counts["文章"] >= 2 and filter_counts["拆解"] >= 2 and filter_counts["测评"] >= 1, f"Notes 筛选计数异常: {filter_counts}"
        s.ev("__rizetQA.closeRoomDrawer()")
        time.sleep(0.15)

        # 打开一篇产品拆解（Readwise）验证双模板渲染
        s.ev("__rizetQA.openReader({ contentId: 'note-readwise-breakdown', collectionId: 'notes', entryContext: 'notes' })")
        s.wait(lambda: s.state()["reading"] and s.state()["activeReaderContentId"] == "note-readwise-breakdown", timeout=5)
        time.sleep(0.32)
        teardown_ok = s.ev("Boolean(document.querySelector('.note-dl-grid') && document.querySelector('.note-question-box'))")
        assert teardown_ok, "产品拆解双模板卡片未渲染"
        s.shot("17-reader-notes-teardown.png")
        s.ev("__rizetQA.closeReader(true)")
        time.sleep(0.15)
        report["checks"]["notes_filter_counts"] = filter_counts

        # 6E. ABOUT · 2.8 本人新造型肖像主角个人品牌展厅（3 视点 + 职业脉络/时间轴阅读器）
        s.ev("__rizetQA.enterRoom('about')")
        s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room" and s.state()["room"] == "about", timeout=8)
        time.sleep(0.45)
        assert s.state()["cullClosedRoomId"] == "about"
        s.shot("18-room-about-v28-overview.png")
        about_ids = []
        for idx in range(3):
            s.ev(f"__rizetQA.setRoomGuideStop({idx})")
            s.wait(lambda t=idx: not s.state()["transitioning"] and s.state()["roomGuide"]["index"] == t, timeout=6)
            time.sleep(0.25)
            about_ids.append(s.state()["roomGuide"]["stopId"])
            if idx == 1:
                s.shot("19-room-about-v28-portrait-focus.png")
        room_stops_verified["about"] = about_ids
        report["checks"]["all_5_rooms_guided_stops"] = room_stops_verified

        # 验证 About 自由时间轴与标签卡片渲染
        s.ev("__rizetQA.openReader({ contentId: 'about-me', collectionId: 'about', entryContext: 'about' })")
        s.wait(lambda: s.state()["reading"] and s.state()["activeReaderContentId"] == "about-me", timeout=5)
        time.sleep(0.32)
        about_tl_cnt = s.ev("document.querySelectorAll('.about-tl-item').length")
        assert about_tl_cnt >= 3, f"About 时间轴未渲染: {about_tl_cnt}"
        s.shot("20-reader-about-timeline.png")
        s.ev("__rizetQA.closeReader(true)")
        time.sleep(0.18)
        report["perf"]["about"] = s.sample_fps(1000)

        # 7. nihao 全内容体系动态兼容性实测（HTML 多图长文 + 图片灯箱 + 无封面自动文字封面 + 待写隐藏草稿 + 外部 3+N 实验）
        nihao_res = s.ev("""(() => {
          const S = window.RIZET_STORE;
          // 1) 注入 nihao 原生 window.ARTICLES 格式 HTML 多图长文（且 cover 为空自动触发文字封面）
          window.ARTICLES = window.ARTICLES || {};
          window.ARTICLES['qa-nihao-rich'] = `
            <p>这是兼容 <code>nihao</code> 体系的 HTML 富文本多图测试长文。</p>
            <h2>一、图片灯箱与文字排版</h2>
            <p>点击下方图片应自动弹出全屏放大灯箱，按 ESC 或点击空白关闭。</p>
            <img src="assets/actape-windows-preview.png" alt="Actape 实拍验证图" />
            <blockquote>好的内容载体应当让创作者无痛持续更新，而不被模板绑架。</blockquote>
          `;
          S.registerContent({
            id: 'qa-nihao-rich',
            roomId: 'notes',
            type: 'essay',
            order: 20,
            title: 'AI 工具长文多图排版测试',
            subtitle: '验证 window.ARTICLES HTML 渲染与无封面自动文字封面生成',
            summary: '验证富文本 HTML 多图长文、图片放大灯箱与无封面自动编辑式文字封面。',
            date: '2026-04-20',
            cover: '',
            coverText: 'AI 长文\\n自动排版封面',
          }, {
            categoryLabel: '行业研究',
            readTime: '3 分钟',
          });
          // 2) 注入一条含“待写”的测评草稿
          S.registerContent({
            id: 'qa-nihao-wip-review',
            roomId: 'notes',
            type: 'product-note',
            order: 21,
            title: '某新 AI 产品体验测评（草稿）',
            subtitle: '体验测评',
            summary: '体验记录整理中，完成后同步更新结构化测评要点。',
            date: '2026-04-19',
            cover: '',
          }, {
            noteKind: '测评',
            period: '待写',
            verdict: '待写',
            feeling: '待写',
            rating: '待写',
          });
          // 3) 注入第 4 个外部链接 + wip 实验（验证 3+N 动态扩容）
          S.registerContent({
            id: 'qa-ext-exp-04',
            roomId: 'lab',
            type: 'experiment',
            order: 4,
            title: 'Prompt 变更回归监测小工具',
            subtitle: '验证 3+N 扩展实验、wip 进行中脉冲点、points 要点与外部链接直达',
            summary: '用于验证实验目录台在 3 个 3D 实验台之外可无限扩展站内/外部原型。',
            status: '进行中',
            tag: '评估实验',
            wip: true,
            art: 'grid',
            link: 'https://github.com/rizetngan',
            points: [{ k: '边界', v: '自动化对比 30 组核心测试集输出漂移' }],
            date: '2026-04',
            cover: '',
          }, {
            demoUrl: 'https://github.com/rizetngan',
            hypothesis: '自动化检测模型升级后的提示词漂移。',
          });
          const autoCov = S.resolveCover(S.getContent('qa-nihao-rich'));
          return {
            autoCoverIsSvgDataUri: typeof autoCov === 'string' && autoCov.startsWith('data:image/svg+xml'),
            notesCount: S.getCollectionContents('notes').length,
            labCount: S.getCollectionContents('lab').length,
          };
        })()""")
        assert nihao_res["autoCoverIsSvgDataUri"] and nihao_res["notesCount"] >= 8 and nihao_res["labCount"] >= 4, f"nihao 动态注入失败: {nihao_res}"

        # 打开 Lab 目录台验证 3+N 扩展实验（wip 脉冲点 + points + 艺术占位 + 外部访问）
        s.ev("__rizetQA.openRoomDrawer('lab')")
        time.sleep(0.28)
        lab_ext_ok = s.ev("Boolean(document.querySelector('#roomDrawerBody .rd-wip-dot.is-wip') && document.querySelector('#roomDrawerBody .rd-exp-points'))")
        assert lab_ext_ok, "Lab 3+N 扩展实验 wip/points 未渲染"
        s.shot("21-drawer-lab-3plusN-nihao.png")
        s.ev("__rizetQA.closeRoomDrawer()")

        # 打开刚刚注入的 nihao HTML 多图长文，并点击图片弹出放大灯箱
        s.ev("__rizetQA.openReader({ contentId: 'qa-nihao-rich', collectionId: 'notes', entryContext: 'notes' })")
        s.wait(lambda: s.state()["reading"] and s.state()["activeReaderContentId"] == "qa-nihao-rich", timeout=5)
        time.sleep(0.35)
        has_rich_img = s.ev("Boolean(document.querySelector('.article-rich-html img'))")
        assert has_rich_img, "nihao HTML 多图长文未渲染图片"
        s.shot("22-reader-nihao-html-rich.png")
        s.ev("document.querySelector('.article-rich-html img').click()")
        time.sleep(0.25)
        assert s.state()["lightboxOpen"] is True, "点击长文图片未打开放大灯箱"
        s.shot("23-image-lightbox-open.png")
        s.ev("__rizetQA.closeImageLightbox()")
        time.sleep(0.18)
        assert s.state()["lightboxOpen"] is False
        s.ev("__rizetQA.closeReader(true)")

        # 打开待写测评草稿，确认“待写”字段自动隐藏且展示“撰写中”占位
        s.ev("__rizetQA.openReader({ contentId: 'qa-nihao-wip-review', collectionId: 'notes', entryContext: 'notes' })")
        s.wait(lambda: s.state()["reading"] and s.state()["activeReaderContentId"] == "qa-nihao-wip-review", timeout=5)
        time.sleep(0.28)
        wip_note_ok = s.ev("Boolean(document.querySelector('.note-draft-placeholder')) && !document.getElementById('readerArticle').textContent.includes('待写')")
        assert wip_note_ok, "待写草稿自动隐藏逻辑异常"
        s.ev("__rizetQA.closeReader(true)")
        report["checks"]["nihao_full_compatibility"] = {**nihao_res, "lab3PlusNOk": True, "richHtmlLightboxOk": True, "wipDraftHideOk": True}

        # 8. Spaces 建筑平面图（验证干式庭院新 SVG 与 5 张最新 3D 剖面图全部加载无裂图）
        s.ev("__rizetQA.openSpacesMap()")
        time.sleep(0.30)
        s.ev("__rizetQA.selectSpacesRoom('courtyard')")
        time.sleep(0.35)
        map_check = s.ev("""({
          hasPlanSvg: Boolean(document.querySelector('#spacesPlanCanvas svg')),
          cutawayNaturalW: document.querySelector('#spacesCutawayStage img')?.naturalWidth || 0,
        })""")
        assert map_check["hasPlanSvg"] and map_check["cutawayNaturalW"] > 200, f"Spaces 剖面图加载失败: {map_check}"
        s.shot("24-spaces-map-garden-v28.png")
        s.ev("__rizetQA.selectSpacesRoom('work')")
        time.sleep(0.25)
        s.shot("25-spaces-map-work-v28.png")
        s.ev("__rizetQA.closeSpacesMap()")

        # 9. 确认 3 个在线 Demo HTTP 200
        demo_urls = s.ev("Object.fromEntries(['guided-reading','expression-mirror','workflow-sandbox'].map(id => [id, window.RIZET_STORE.getDetail(id)?.demoUrl || '']))")
        for did, durl in demo_urls.items():
            with urllib.request.urlopen(URL + durl.lstrip("/")) as r:
                assert r.status == 200
        report["checks"]["demos_http_200"] = demo_urls

        report["errors"] = s.errors
        report["ok"] = len(s.errors) == 0
    finally:
        s.close()
    return report


def run_desktop_multi_viewports_and_edge():
    results = []
    # Chrome 1440x900 + Chrome 1280x800 + Edge 1440x900
    configs = [
        ("Chrome-1440x900", 1440, 900, CHROME, "c1440", [
            ("27-vp-1440x900-overview.png", "overview"),
            ("28-vp-1440x900-entrance.png", "entrance"),
            ("29-vp-1440x900-work.png", "work"),
        ]),
        ("Chrome-1280x800", 1280, 800, CHROME, "c1280", [
            ("30-vp-1280x800-overview.png", "overview"),
            ("31-vp-1280x800-about.png", "about"),
            ("32-vp-1280x800-reader.png", "reader"),
        ]),
        ("Edge-1440x900", 1440, 900, EDGE, "edge1440", [
            ("33-edge-overview.png", "overview"),
            ("34-edge-entrance.png", "entrance"),
            ("35-edge-work.png", "work"),
        ]),
    ]
    for label, w, h, exe, tag, stages in configs:
        if not Path(exe).exists():
            results.append({"target": label, "skipped": True, "reason": f"未找到浏览器: {exe}"})
            continue
        s = CDPSession(w, h, exe, tag)
        try:
            s.call("Page.navigate", {"url": URL})
            s.wait(lambda: s.ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=35)
            time.sleep(0.5)
            audit = s.ev("__rizetQA.calloutsAudit()")
            shots = []
            for fname, stage in stages:
                if stage == "overview":
                    pass
                elif stage == "entrance":
                    s.ev("__rizetQA.enterCorridor()")
                    s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "guided", timeout=8)
                    time.sleep(0.65)
                elif stage == "work":
                    s.ev("__rizetQA.enterRoom('work')")
                    s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room" and s.state()["room"] == "work", timeout=8)
                    time.sleep(0.45)
                elif stage == "about":
                    s.ev("__rizetQA.enterRoom('about')")
                    s.wait(lambda: not s.state()["transitioning"] and s.state()["mode"] == "room" and s.state()["room"] == "about", timeout=8)
                    time.sleep(0.45)
                elif stage == "reader":
                    s.ev("__rizetQA.openReader({ contentId: 'actape', collectionId: 'work', entryContext: 'work' })")
                    s.wait(lambda: s.state()["reading"], timeout=5)
                    time.sleep(0.35)
                s.shot(fname)
                shots.append(fname)
            fps = s.sample_fps(900)
            results.append({
                "target": label,
                "viewport": f"{w}x{h}",
                "calloutsAudit": audit,
                "perf": fps,
                "shots": shots,
                "errors": s.errors,
                "ok": len(s.errors) == 0 and audit["textOverlaps"] == 0 and audit["heroOverlaps"] == 0,
            })
        finally:
            s.close()
    return results


def record_walkthrough_video():
    """录制 1280x720 完整端到端 Spatial Experience 2.8 核心演示视频（H.264 MP4）。"""
    tmp_base = ROOT.parent / "_temp"
    tmp_base.mkdir(parents=True, exist_ok=True)
    frames_dir = Path(tempfile.mkdtemp(prefix="v28vid-", dir=tmp_base))
    s = CDPSession(1280, 720, CHROME, "v28vid")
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

        # 1. Overview 建筑剖面全景
        capture_span(1.1)

        # 2. 进入长廊 -> 2.8 无背板空间悬浮迎宾挥手 -> 滚轮前进触发 Split & Dodge 礼让
        s.ev("__rizetQA.enterCorridor()")
        capture_span(2.4)
        for _ in range(7):
            s.wheel(240)
            capture_span(0.14)
        capture_span(0.7)

        # 3. 进入 Lab 实验室 -> 推镜至实验 01 -> 点击直开交互 Demo
        s.ev("__rizetQA.enterRoom('lab')")
        capture_span(1.4)
        s.ev("__rizetQA.setRoomGuideStop(1)")
        capture_span(1.1)
        s.ev("__rizetQA.openDemo('guided-reading', 'space')")
        capture_span(1.4)
        s.ev("__rizetQA.closeDemo(false)")
        capture_span(0.5)

        # 4. 进入重塑后的 Work 2.8 案例室 -> 切至 Actape 展面 -> 打开 10 维深度阅读器
        s.ev("__rizetQA.enterRoom('work')")
        capture_span(1.5)
        s.ev("__rizetQA.setRoomGuideStop(1)")
        capture_span(1.0)
        s.ev("__rizetQA.openReader({ contentId: 'actape', collectionId: 'work', entryContext: 'work' })")
        capture_span(1.3)
        s.ev("__rizetQA.closeReader(false)")
        capture_span(0.8)

        # 5. 进入 Garden 中央主展场 -> 切换 2 个策展视点
        s.ev("__rizetQA.enterRoom('courtyard')")
        capture_span(1.4)
        s.ev("__rizetQA.setRoomGuideStop(1)")
        capture_span(1.1)

        # 6. 进入 Notes 阅览室 -> 呼出目录台切换筛选
        s.ev("__rizetQA.enterRoom('notes')")
        capture_span(1.2)
        s.ev("__rizetQA.openRoomDrawer('notes')")
        capture_span(1.0)
        s.ev("__rizetQA.closeRoomDrawer()")
        capture_span(0.4)

        # 7. 进入 About 2.8 本人新造型肖像主角展厅 -> 推镜至主角肖像
        s.ev("__rizetQA.enterRoom('about')")
        capture_span(1.4)
        s.ev("__rizetQA.setRoomGuideStop(1)")
        capture_span(1.3)

        mp4_path = OUT / "rizet-spatial-2.8-walkthrough.mp4"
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
    desktop1920 = run_desktop_1920_full_qa()
    other_vps = run_desktop_multi_viewports_and_edge()
    video = record_walkthrough_video()
    summary = {
        "version": "Spatial Experience 2.8",
        "elapsedSec": round(time.monotonic() - t0, 1),
        "desktop1920": desktop1920,
        "desktopMatrix": other_vps,
        "walkthroughVideo": video,
        "allOk": desktop1920["ok"] and all(v.get("ok", False) for v in other_vps if not v.get("skipped")) and video["ok"],
    }
    txt = json.dumps(summary, ensure_ascii=False, indent=2)
    (OUT / "qa-v28-summary.json").write_text(txt, encoding="utf-8")
    (DOCS_OUT / "qa-v28-summary.json").write_text(txt, encoding="utf-8")
    print("QA_V28_COMPLETE:", json.dumps({"allOk": summary["allOk"], "elapsedSec": summary["elapsedSec"], "video": video}, ensure_ascii=False))
    if not summary["allOk"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
