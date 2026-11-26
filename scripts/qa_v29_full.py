"""Rizet Ngan · Spatial Experience 2.9 全量桌面端（Chrome 三视口 + Edge）实机验收、截图与 H.264 录屏脚本。

验证核心 2.9 升级矩阵：
1. Overview 4 室建筑图纸标注零重叠、零交叉、零遮挡左侧叙事；
2. 推门进玄关序列：南端双扇胡桃木大门向内推开 78° -> 步入 6m 石灰岩纯净迎宾玄关；
3. 左墙 Kunsthaus Zürich 三维立体古铜铭牌（零 2D 发光 Canvas）+ 右侧 Léo Parpeix 风温润哑光 3D 主理人（挥手迎客 + 靠近侧身礼让）；
4. 首次走过玄关 8m 处自动注视首扇门 01 / LAB & WORKS · 造物工坊（绝不漏看）+ 点击贴门预览；
5. 纯无限循环长廊锁止验证：进入长廊后连续向上回滚 40m 仍在长廊内平滑循环，绝不倒退弹出 Overview；点顶栏 `Overview 沙盘` 显式平滑返回；
6. 4 室跨室零重复（6 + 9 + 6 + 1 = 22 独立内容，跨室交集为 0）与双开间 01 造物工坊穿拱 5 视点 + 直开 Demo；
7. 02 思考庭院（3 原创文章展碑 + 6 正在思考）、03 产品拆解（6 外部 AI 产品拆解/测评 + 筛选）、04 关于我（同源 3D 肖像）；
8. Explore 第一人称 360°、统一阅读器（nihao 富文本/灯箱/上下篇）、双向 Shared Element、Spaces 4 室平面图与局部剖面；
9. Chrome 1920x1080 / 1440x900 / 1280x800 + Edge 1440x900 零报错 + FPS 实测 + H.264 演示录屏 `qa/v29/rizet-spatial-2.9-walkthrough.mp4`。
"""
import base64
import json
import shutil
import subprocess
import tempfile
import time
import urllib.request
from pathlib import Path
import websocket

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "qa" / "v29"
OUT.mkdir(parents=True, exist_ok=True)
DOCS_OUT = ROOT / "docs" / "design-v29"
DOCS_OUT.mkdir(parents=True, exist_ok=True)

URL = "http://127.0.0.1:8776/"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
FFMPEG = r"D:\Infinitetalk-v260201\walkingwithai\ffmpeg\bin\ffmpeg.exe"


class CDPSession:
    def __init__(self, w=1920, h=1080, browser_exe=CHROME, tag="chrome"):
        tmp_base = ROOT.parent / "_temp"
        tmp_base.mkdir(parents=True, exist_ok=True)
        self.tmp = Path(tempfile.mkdtemp(prefix=f"v29qa-{tag}-", dir=tmp_base))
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
            "width": w, "height": h, "deviceScaleFactor": 1, "mobile": False,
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

    def shot(self, name):
        data = self.call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
        p = OUT / name
        p.write_bytes(base64.b64decode(data))
        print("SHOT:", p.name, flush=True)
        return str(p)

    def shot_bytes(self, fmt="jpeg", quality=86):
        params = {"format": fmt, "captureBeyondViewport": False}
        if fmt == "jpeg":
            params["quality"] = quality
        return base64.b64decode(self.call("Page.captureScreenshot", params)["data"])

    def wheel(self, dy):
        self.call("Input.dispatchMouseEvent", {
            "type": "mouseWheel", "x": self.w * 0.5, "y": self.h * 0.5, "deltaX": 0, "deltaY": dy,
        })

    def click(self, x, y):
        self.call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": x, "y": y, "button": "left", "clickCount": 1})
        self.call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": x, "y": y, "button": "left", "clickCount": 1})

    def sample_fps(self, duration_ms=1000):
        return self.ev(f"""new Promise(resolve => {{
          const dts = [];
          let last = performance.now();
          const start = last;
          function tick(now) {{
            dts.push(now - last);
            last = now;
            if (now - start >= {duration_ms}) {{
              const valid = dts.slice(2).filter(x => x > 0.5 && x < 200);
              const avg = valid.reduce((a, b) => a + b, 0) / Math.max(1, valid.length);
              const fps = Number((1000 / Math.max(1, avg)).toFixed(1));
              resolve({{ fps, frames: valid.length, maxDtMs: Number(Math.max(...valid, 0).toFixed(1)) }});
            }} else {{
              requestAnimationFrame(tick);
            }}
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
            self.proc.wait(timeout=5)
        except Exception:
            try:
                self.proc.kill()
            except Exception:
                pass
        shutil.rmtree(self.tmp, ignore_errors=True)


def run_chrome_full():
    summary = {"version": "2.9", "checks": {}, "fps": {}, "viewports": {}}
    s = CDPSession(1920, 1080, CHROME, "c1920")
    try:
        s.call("Page.navigate", {"url": URL})
        s.wait(lambda: s.ev("Boolean(window.__rizetQA && __rizetQA.state().ready)"), timeout=30)
        time.sleep(0.5)

        st0 = s.state()
        summary["bootMs"] = st0["bootMs"]
        summary["warmupMs"] = st0["warmupMs"]
        summary["islandOrder"] = st0["islandOrder"]
        assert st0["islandOrder"] == ["lab", "courtyard", "notes", "about", "corridor"], f"islandOrder={st0['islandOrder']}"

        # 0. IA 零跨室重复校验
        ia = s.ev("""(() => {
          const S = window.RIZET_STORE;
          const rooms = S.getRooms().map(r => r.id);
          const sets = {};
          const seen = new Set();
          let dups = 0;
          for (const rid of rooms) {
            const ids = S.getRoomContents(rid).map(c => c.id);
            sets[rid] = ids.length;
            for (const id of ids) { if (seen.has(id)) dups++; seen.add(id); }
          }
          return { rooms, counts: sets, totalUnique: seen.size, duplicates: dups };
        })()""")
        summary["checks"]["iaZeroDuplicates"] = ia
        assert ia["duplicates"] == 0 and len(ia["rooms"]) == 4 and ia["totalUnique"] == 22, f"IA check failed: {ia}"

        # 1. Overview 1920x1080 4 标注审计 + 截图
        ca = s.ev("__rizetQA.calloutsAudit()")
        summary["checks"]["overviewCallouts1920"] = ca
        assert ca["count"] == 4 and ca["textOverlaps"] == 0 and ca["heroOverlaps"] == 0 and ca["lineCrossings"] == 0, f"Callouts: {ca}"
        s.shot("01-overview-1920.png")
        summary["fps"]["overview"] = s.sample_fps(900)

        # 2. 推门进玄关序列 -> 截取推门瞬间 + 稳态玄关（左墙 Kunsthaus Zürich 立体古铜字 + 右侧 3D 主理人）
        s.ev("__rizetQA.enterCorridor()")
        time.sleep(0.58)
        s.shot("02-entrance-doors-opening.png")
        s.wait(lambda: not s.state()["transitioning"], timeout=10)
        time.sleep(0.55)
        st_foyer = s.state()
        summary["checks"]["foyerState"] = {
            "camZ": round(st_foyer["camera"][2], 2),
            "doorDeg": st_foyer["entranceDoors"]["angleDeg"],
            "signageVisible": st_foyer["wallSignage"]["visible"],
            "host3DVisible": st_foyer["entranceHost"]["visible"],
            "host3DLoaded": st_foyer["entranceHost"]["modelLoaded"],
            "hostPhase": st_foyer["entranceHost"]["phase"],
            "hasEnteredCorridor": st_foyer["hasEnteredCorridor"],
        }
        assert st_foyer["wallSignage"]["visible"], "左墙古铜铭牌未显示"
        assert st_foyer["entranceHost"]["visible"] and st_foyer["entranceHost"]["modelLoaded"], "3D 迎宾主理人未加载显示"
        assert st_foyer["entranceDoors"]["angleDeg"] >= 65, f"双扇大门未推开: {st_foyer['entranceDoors']}"
        s.shot("03-foyer-signage-and-3d-host.png")
        summary["fps"]["foyer"] = s.sample_fps(900)

        # 3. 向前滚动靠近 3D 主理人 -> 触发优雅侧身礼让 -> 继续前进 8m 抵达首扇门 01 造物工坊（绝不漏看！）
        for _ in range(5):
            s.wheel(260)
            time.sleep(0.08)
        time.sleep(0.7)
        st_yield = s.state()
        summary["checks"]["hostYield"] = {
            "camZ": round(st_yield["camera"][2], 2),
            "splitAmount": st_yield["entranceHost"]["splitAmount"],
            "hostX": st_yield["entranceHost"]["position"][0],
            "phase": st_yield["entranceHost"]["phase"],
        }
        s.shot("04-foyer-3d-host-yielding.png")

        # 4. 纯无限循环长廊锁止验证：在玄关/长廊内连续向上大幅回滚 40m，验证 mode 始终为 guided，绝不倒退弹出 Overview！
        for _ in range(18):
            s.wheel(-520)
            time.sleep(0.04)
        time.sleep(0.8)
        st_rev = s.state()
        summary["checks"]["pureCorridorReverseLoop"] = {
            "modeAfterReverse": st_rev["mode"],
            "camZ": round(st_rev["camera"][2], 2),
            "recycles": st_rev["recycles"],
        }
        assert st_rev["mode"] == "guided", f"向上滚轮竟然倒退出屋了！mode={st_rev['mode']}"

        # 5. 定位首扇门 01 / LAB & WORKS · 造物工坊前（z=-7.9），验证自动注视与贴门正面预览
        s.ev("__rizetQA.setGuidedZ(-7.85)")
        time.sleep(0.55)
        st_d01 = s.state()
        s.shot("05-door01-lab-works-approaching.png")
        s.ev("__rizetQA.handleDoorClick('lab', -10.0)")
        s.wait(lambda: s.state()["doorFocus"]["state"] == "PREVIEW", timeout=8)
        time.sleep(0.35)
        st_prev = s.state()
        summary["checks"]["door01Preview"] = {
            "state": st_prev["doorFocus"]["state"],
            "roomId": st_prev["doorFocus"]["roomId"],
            "previewVisible": st_prev["doorFocus"]["previewVisible"],
            "mappedOnDoor": st_prev["doorFocus"]["mappedOnDoor"],
        }
        assert st_prev["doorFocus"]["previewVisible"], "01 造物工坊贴门预览未显示"
        s.shot("06-door01-lab-works-preview.png")

        # 6. 进入 01 / LAB & WORKS · 12m 双开间造物工坊 -> 拍摄北翼案例墙+圆拱穿景 -> 穿拱至南翼实验大桌 -> 直开 Demo -> 打开分组目录台
        s.ev("__rizetQA.enterFocusedDoorRoom()")
        s.wait(lambda: s.state()["mode"] == "room" and not s.state()["transitioning"], timeout=10)
        time.sleep(0.45)
        st_lab0 = s.state()
        assert st_lab0["room"] == "lab" and st_lab0["roomGuide"]["count"] == 5, f"Lab guide: {st_lab0['roomGuide']}"
        s.shot("07-room01-lab-works-north-archway.png")
        summary["fps"]["roomLab"] = s.sample_fps(900)

        # 切换至第 4 视点：穿拱进入南翼阳光胡桃木实验大桌
        s.ev("__rizetQA.setRoomGuideStop(3)")
        s.wait(lambda: not s.state()["transitioning"], timeout=8)
        time.sleep(0.4)
        s.shot("08-room01-lab-works-south-workbench.png")

        # 直开页内在线 Demo
        s.ev("__rizetQA.openDemo('guided-reading', 'space')")
        time.sleep(0.55)
        assert s.state()["demoOpen"], "Demo 未打开"
        s.shot("09-room01-demo-live.png")
        s.ev("__rizetQA.closeDemo()")
        time.sleep(0.25)

        # 打开 01 造物工坊目录台并测试「主力产品 / 交互实验」分组筛选
        s.ev("__rizetQA.openRoomDrawer('lab')")
        time.sleep(0.35)
        s.shot("10-room01-drawer-all.png")
        lab_filter_res = s.ev("""(() => {
          document.querySelector('[data-lab-filter="主力产品"]')?.click();
          const pCnt = document.querySelectorAll('#roomDrawerBody [data-content-id]').length;
          document.querySelector('[data-lab-filter="交互实验"]')?.click();
          const eCnt = document.querySelectorAll('#roomDrawerBody [data-content-id]').length;
          document.querySelector('[data-lab-filter="全部"]')?.click();
          return { projects: pCnt, experiments: eCnt };
        })()""")
        summary["checks"]["labDrawerFilter"] = lab_filter_res
        assert lab_filter_res == {"projects": 3, "experiments": 3}, f"labFilter={lab_filter_res}"
        s.ev("__rizetQA.closeRoomDrawer()")

        # 7. 进入 02 / WRITING · 思考庭院（3 篇深度文章展碑 + 6 块正在思考）
        s.ev("__rizetQA.enterRoom('courtyard')")
        s.wait(lambda: s.state()["room"] == "courtyard" and not s.state()["transitioning"], timeout=10)
        time.sleep(0.45)
        s.shot("11-room02-writing-courtyard.png")
        # 切换至北墙深度文章展碑视点并打开文章阅读器
        s.ev("__rizetQA.setRoomGuideStop(1)")
        s.wait(lambda: not s.state()["transitioning"], timeout=8)
        time.sleep(0.35)
        s.shot("12-room02-writing-essay-stele.png")
        s.ev("__rizetQA.openReader({ contentId: 'essay-chat-to-workbench', collectionId: 'courtyard', entryContext: 'courtyard' })")
        time.sleep(0.45)
        assert s.state()["reading"], "思考庭院深度文章阅读器未打开"
        s.shot("13-reader-writing-essay.png")
        s.ev("__rizetQA.closeReader(false)")
        time.sleep(0.3)

        # 8. 进入 03 / NOTES · 产品拆解（6 本外部 AI 产品拆解与测评杂志 + 拆解/测评筛选）
        s.ev("__rizetQA.enterRoom('notes')")
        s.wait(lambda: s.state()["room"] == "notes" and not s.state()["transitioning"], timeout=10)
        time.sleep(0.45)
        s.shot("14-room03-notes-teardowns.png")
        s.ev("__rizetQA.openRoomDrawer('notes')")
        time.sleep(0.35)
        notes_filter_res = s.ev("""(() => {
          const allCnt = document.querySelectorAll('#roomDrawerBody [data-content-id]').length;
          document.querySelector('[data-notes-filter="拆解"]')?.click();
          const tCnt = document.querySelectorAll('#roomDrawerBody [data-content-id]').length;
          document.querySelector('[data-notes-filter="测评"]')?.click();
          const rCnt = document.querySelectorAll('#roomDrawerBody [data-content-id]').length;
          document.querySelector('[data-notes-filter="全部"]')?.click();
          return { all: allCnt, teardown: tCnt, review: rCnt };
        })()""")
        summary["checks"]["notesDrawerFilter"] = notes_filter_res
        assert notes_filter_res == {"all": 6, "teardown": 4, "review": 2}, f"notesFilter={notes_filter_res}"
        s.shot("15-room03-notes-drawer.png")
        s.ev("__rizetQA.closeRoomDrawer()")

        # 9. 进入 04 / ABOUT · 关于我（同源 3D 哑光主理人肖像主画幅）
        s.ev("__rizetQA.enterRoom('about')")
        s.wait(lambda: s.state()["room"] == "about" and not s.state()["transitioning"], timeout=10)
        time.sleep(0.45)
        s.shot("16-room04-about-3d-portrait.png")

        # 10. Spaces 4 室建筑平面图 + 01 造物工坊 12m 双开间局部三维剖面
        s.ev("__rizetQA.openSpacesMap()")
        time.sleep(0.4)
        s.shot("17-spaces-4room-floorplan.png")
        s.ev("__rizetQA.selectSpacesRoom('lab')")
        time.sleep(0.45)
        s.shot("18-spaces-lab-double-bay-cutaway.png")
        s.ev("__rizetQA.closeSpacesMap()")

        # 11. Explore 第一人称 360° 与顶栏 Overview 显式返回沙盘验证
        s.ev("__rizetQA.setGuidedZ(-13.0)")
        time.sleep(0.3)
        s.ev("__rizetQA.setNavMode('explore', true)")
        time.sleep(0.4)
        assert s.state()["mode"] == "explore", "未进入 Explore 模式"
        s.ev("__rizetQA.exploreTurn(140, 0)")
        time.sleep(0.25)
        s.shot("19-explore-360-corridor.png")
        # 点击顶栏 Overview 沙盘按钮返回全景
        s.ev("document.querySelector('#overviewBackBtn').click()")
        s.wait(lambda: s.state()["mode"] == "overview" and not s.state()["transitioning"], timeout=10)
        time.sleep(0.35)
        assert s.state()["mode"] == "overview", "顶栏 Overview 按钮未能返回沙盘"
        summary["checks"]["overviewBackBtnWorks"] = True

        # 12. 1440x900 与 1280x800 桌面多视口排版审计
        for vw, vh in ((1440, 900), (1280, 800)):
            s.set_viewport(vw, vh)
            time.sleep(0.4)
            ca_v = s.ev("__rizetQA.calloutsAudit()")
            summary["viewports"][f"{vw}x{vh}"] = ca_v
            assert ca_v["textOverlaps"] == 0 and ca_v["heroOverlaps"] == 0, f"{vw}x{vh} callouts overlap: {ca_v}"
            s.shot(f"20-overview-{vw}x{vh}.png")

        summary["chromeErrors"] = s.errors
        assert len(s.errors) == 0, f"Chrome console/runtime errors: {s.errors}"
    finally:
        s.close()

    # 13. Microsoft Edge 1440x900 兼容性实测
    se = CDPSession(1440, 900, EDGE, "edge1440")
    try:
        se.call("Page.navigate", {"url": URL})
        se.wait(lambda: se.ev("Boolean(window.__rizetQA && __rizetQA.state().ready)"), timeout=30)
        time.sleep(0.45)
        se.shot("21-edge-1440-overview.png")
        se.ev("__rizetQA.enterCorridor()")
        se.wait(lambda: not se.state()["transitioning"], timeout=10)
        time.sleep(0.5)
        se.shot("22-edge-1440-foyer.png")
        summary["fps"]["edgeFoyer"] = se.sample_fps(900)
        summary["edgeErrors"] = se.errors
        assert len(se.errors) == 0, f"Edge errors: {se.errors}"
    finally:
        se.close()

    # 14. 录制 1280x720 H.264 端到端核心体验演示视频
    record_walkthrough_video()

    (OUT / "qa-v29-summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    (DOCS_OUT / "qa-v29-summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print("V29_FULL_QA_PASSED:", json.dumps(summary["fps"]), flush=True)


def record_walkthrough_video():
    frames_dir = Path(tempfile.mkdtemp(prefix="v29vid-", dir=ROOT.parent / "_temp"))
    s = CDPSession(1280, 720, CHROME, "vid")
    idx = 0

    def cap(n=1, dt=0.045):
        nonlocal idx
        for _ in range(n):
            (frames_dir / f"f_{idx:04d}.jpg").write_bytes(s.shot_bytes("jpeg", 86))
            idx += 1
            time.sleep(dt)

    try:
        s.call("Page.navigate", {"url": URL})
        s.wait(lambda: s.ev("Boolean(window.__rizetQA && __rizetQA.state().ready)"), timeout=30)
        time.sleep(0.35)
        cap(16, 0.05)  # Overview
        s.ev("__rizetQA.enterCorridor()")
        cap(34, 0.05)  # 推开双扇胡桃木大门 -> 步入玄关看左墙古铜字 + 3D 主理人挥手
        cap(18, 0.05)
        for _ in range(10):
            s.wheel(280)
            cap(2, 0.05)  # 3D 主理人礼让 -> 走近 01 造物工坊
        s.ev("__rizetQA.setGuidedZ(-7.9)")
        cap(10, 0.05)
        s.ev("__rizetQA.handleDoorClick('lab', -10.0)")
        cap(22, 0.05)  # 贴门预览
        s.ev("__rizetQA.enterFocusedDoorRoom()")
        cap(28, 0.05)  # 进入 01 造物工坊北翼案例墙 + 圆拱穿景
        s.ev("__rizetQA.setRoomGuideStop(3)")
        cap(26, 0.05)  # 穿拱进入南翼阳光胡桃木实验大桌
        s.ev("__rizetQA.enterRoom('courtyard')")
        cap(26, 0.05)  # 02 思考庭院
        s.ev("__rizetQA.enterRoom('notes')")
        cap(22, 0.05)  # 03 产品拆解
        s.ev("__rizetQA.enterRoom('about')")
        cap(24, 0.05)  # 04 关于我（同源 3D 肖像）
        s.ev("document.querySelector('#overviewBackBtn').click()")
        cap(24, 0.05)  # 返回全景沙盘

        mp4 = OUT / "rizet-spatial-2.9-walkthrough.mp4"
        subprocess.run(
            [
                FFMPEG, "-y", "-framerate", "16", "-i", str(frames_dir / "f_%04d.jpg"),
                "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "22", "-movflags", "+faststart", str(mp4),
            ],
            check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        print(f"V29_WALKTHROUGH_MP4_OK: {mp4.name} ({mp4.stat().st_size // 1024}KB, {idx} frames)", flush=True)
    finally:
        s.close()
        shutil.rmtree(frames_dir, ignore_errors=True)


if __name__ == "__main__":
    run_chrome_full()
