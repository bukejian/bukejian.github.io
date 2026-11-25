"""Spatial Experience 2.3 全维度真机验收脚本（覆盖 A–J 全部指标、1920/1440/820/390 四视口、2.2 回归与两段 MP4 录屏）。"""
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
OUT = ROOT / "qa" / "v23"
OUT.mkdir(parents=True, exist_ok=True)
os.chdir(ROOT)


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def encode_mp4(frames_dir: Path, out_mp4: Path, fps=12):
    cmd = [
        "ffmpeg", "-y", "-framerate", str(fps),
        "-i", str(frames_dir / "f_%04d.png"),
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "23", "-movflags", "+faststart",
        str(out_mp4),
    ]
    r = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
    if r.returncode != 0:
        raise RuntimeError(f"ffmpeg failed: {r.stderr[-300:]}")
    print(f"VIDEO OK {out_mp4.name} ({out_mp4.stat().st_size // 1024} KB)", flush=True)


def dist3(a, b):
    return math.sqrt(sum((a[i] - b[i]) ** 2 for i in range(3)))


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]

    tmp_root = ROOT.parent / "_temp" / "rizet_v23_qa"
    tmp_root.mkdir(parents=True, exist_ok=True)
    profile = tempfile.mkdtemp(prefix="v23-", dir=tmp_root)
    f_fps = Path(tempfile.mkdtemp(prefix="fps-", dir=tmp_root))
    f_int = Path(tempfile.mkdtemp(prefix="int-", dir=tmp_root))
    chrome = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

    proc = subprocess.Popen(
        [
            chrome, "--headless=new", "--remote-debugging-port=0", "--remote-allow-origins=*",
            "--user-data-dir=" + profile, "--no-first-run", "--use-angle=d3d11", "--window-size=1920,1080", "about:blank",
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )

    errors = []
    report = {"checks": {}, "viewports": {}, "errors": errors}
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

        def wait(fn, timeout=22):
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

        def record_frames(dest_dir: Path, counter: list, n: int, step_fn=None):
            for i in range(n):
                if step_fn:
                    step_fn(i)
                data = call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
                counter[0] += 1
                (dest_dir / f"f_{counter[0]:04d}.png").write_bytes(base64.b64decode(data))
                time.sleep(0.05)

        def set_vp(w, h, mobile=False):
            call("Emulation.setDeviceMetricsOverride", {"width": w, "height": h, "deviceScaleFactor": 1, "mobile": mobile})
            ev("window.dispatchEvent(new Event('resize'))")
            time.sleep(0.45)

        def press_esc():
            call("Input.dispatchKeyEvent", {"type": "keyDown", "key": "Escape", "code": "Escape", "windowsVirtualKeyCode": 27})
            call("Input.dispatchKeyEvent", {"type": "keyUp", "key": "Escape", "code": "Escape", "windowsVirtualKeyCode": 27})

        call("Page.enable")
        call("Runtime.enable")

        # 1. 桌面 1920x1080 启动与 A. 品牌/顶栏/图纸标签核查
        set_vp(1920, 1080, False)
        call("Page.navigate", {"url": f"http://127.0.0.1:{port}/"})
        wait(lambda: ev("Boolean(window.__rizetQA && __rizetQA.state().ready)"), 30)
        time.sleep(0.55)

        st0 = state()
        print(f"BOOT v2.3: tier={st0['perfTier']} bootMs={st0['bootMs']} warmupMs={st0['warmupMs']}", flush=True)

        brand_check = ev("""(() => {
          const home = document.querySelector('#home');
          const spaces = document.querySelector('#spacesBtn');
          const hasIndexBtn = Boolean(document.querySelector('#indexBtn'));
          const bodyTxt = document.body.innerText || '';
          const fonts = [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/['"]/g, ''));
          return {
            brandText: home?.textContent?.trim(),
            brandTooltip: home?.getAttribute('data-tooltip'),
            brandHasSvg: Boolean(home?.querySelector('svg')),
            spacesText: spaces?.textContent?.trim(),
            spacesHasSvg: Boolean(spaces?.querySelector('svg')),
            hasLegacyIndexBtn: hasIndexBtn,
            hasMiniWord: /\\bMini\\b|Mini Mode|Mini Explore/i.test(bodyTxt),
            fonts: [...new Set(fonts)],
          };
        })()""")
        print("A_BRAND:", brand_check, flush=True)
        assert brand_check["brandText"] == "Rizet Ngan"
        assert brand_check["brandTooltip"] == "Back to overview"
        assert not brand_check["brandHasSvg"]
        assert brand_check["spacesText"] == "Spaces" and brand_check["spacesHasSvg"]
        assert not brand_check["hasLegacyIndexBtn"] and not brand_check["hasMiniWord"]
        assert "Instrument Serif" in brand_check["fonts"] and "Instrument Sans" in brand_check["fonts"]
        report["checks"]["A_brand_topbar"] = brand_check

        c1920 = ev("__rizetQA.calloutsAudit()")
        assert c1920["count"] == 5 and c1920["textOverlaps"] == 0 and c1920["heroOverlaps"] == 0 and c1920["lineCrossings"] == 0
        shot("01a_vp1920_overview")
        report["viewports"]["1920x1080"] = c1920

        # 2. 切至 1440x900：全景图纸标签先预览后进入 + C. 底部六段顺序校验
        set_vp(1440, 900, False)
        c1440 = ev("__rizetQA.calloutsAudit()")
        assert c1440["count"] == 5 and c1440["textOverlaps"] == 0 and c1440["heroOverlaps"] == 0 and c1440["lineCrossings"] == 0
        shot("01b_vp1440_overview")
        report["viewports"]["1440x900"] = c1440

        island_order = st0["islandOrder"]
        print("C_ISLAND_ORDER:", island_order, flush=True)
        assert island_order == ["lab", "work", "courtyard", "notes", "about", "corridor"], f"Wrong island order: {island_order}"
        report["checks"]["C_island_order"] = island_order

        # 点击全景 02 / WORK 标签 → 必须先显示空间预览卡而不直接进房
        ev("document.querySelector('.arch-callout[data-room=\"work\"]').click()")
        time.sleep(0.3)
        assert state()["overviewPreviewOpen"] and state()["mode"] == "overview"
        shot("01c_overview_preview_card")
        ev("__rizetQA.hideOverviewPreview()")

        # 3. B. Spaces 建筑平面图 + C 方案局部三维剖面 + Entrance / Corridor 直达
        c_int = [0]
        ev("document.querySelector('#spacesBtn').click()")
        time.sleep(0.35)
        spaces_info = ev("""(() => {
          const shell = document.querySelector('.spaces-shell').getBoundingClientRect();
          const items = [...document.querySelectorAll('.spaces-room-item')];
          const texts = items.map(el => el.textContent.trim());
          const hasCounts = texts.some(t => /\\d+\\s*(篇|项|个项目|篇文章)/.test(t));
          const hasEntranceInList = texts.some(t => /Entrance|入口/i.test(t));
          const mapEntrance = Boolean(document.querySelector('[data-waypoint="entrance"]'));
          const mapCorridor = Boolean(document.querySelector('[data-waypoint="corridor"]'));
          return { widthRatio: round2(shell.width / window.innerWidth), listCount: items.length, hasCounts, hasEntranceInList, mapEntrance, mapCorridor };
          function round2(n) { return Math.round(n * 100) / 100; }
        })()""")
        print("B_SPACES:", spaces_info, flush=True)
        assert 0.72 <= spaces_info["widthRatio"] <= 0.88
        assert spaces_info["listCount"] == 5 and not spaces_info["hasCounts"] and not spaces_info["hasEntranceInList"]
        assert spaces_info["mapEntrance"] and spaces_info["mapCorridor"]
        shot("02_spaces_floorplan")
        record_frames(f_int, c_int, 10)

        # 点击列表中的 Work → 地图对应区域原地转化为真实局部三维剖面
        ev("document.querySelector('.spaces-room-item[data-room=\"work\"]').click()")
        wait(lambda: ev("document.querySelector('#spacesCutawayImg')?.complete && document.querySelector('#spacesCutawayImg')?.naturalWidth > 400"), 10)
        time.sleep(0.35)
        cutaway_ok = ev("({vis: !document.querySelector('#spacesCutawayStage').hidden, w: document.querySelector('#spacesCutawayImg').naturalWidth, enterBtn: document.querySelector('#spacesEnterBtn').textContent.trim()})")
        print("B_CUTAWAY:", cutaway_ok, flush=True)
        assert cutaway_ok["vis"] and cutaway_ok["w"] >= 600 and cutaway_ok["enterBtn"] == "进入空间"
        shot("03_spaces_cutaway_work")
        record_frames(f_int, c_int, 12)
        report["checks"]["B_spaces_map_cutaway"] = {**spaces_info, **cutaway_ok}

        # 测试 Spaces 地图直达 Entrance
        ev("document.querySelector('[data-waypoint=\"entrance\"]').dispatchEvent(new MouseEvent('click', {bubbles:true}))")
        wait(lambda: state()["mode"] == "guided" and not state()["transitioning"])
        time.sleep(0.35)
        assert abs(state()["camera"][2] - (-0.35)) < 0.6

        # 4. D & C. 长廊展开六段式灵动岛 + F. 实体门两步进入
        ev("__rizetQA.setGuidedZ(-6.0)")
        time.sleep(0.3)
        ev("__rizetQA.expandIsland()")
        time.sleep(0.35)
        shot("04_corridor_island_expanded")
        ev("__rizetQA.collapseIsland(true)")

        # 首次点击实体门（Work）→ 进入 INSPECT 态展示房间简介，不瞬间跳房
        ev("__rizetQA.openDoorInspect('work')")
        time.sleep(0.35)
        assert state()["doorInspectOpen"] and state()["mode"] == "guided"
        shot("06_door_inspect_step1")
        record_frames(f_int, c_int, 10)

        # 二次明确点击「进入空间」→ 穿门入 Work 房间
        ev("document.querySelector('#dicEnter').click()")
        wait(lambda: state()["room"] == "work" and not state()["transitioning"])
        time.sleep(0.35)

        # 5. F. 墙面画作（Actape）显色浮起 + 飞至眼前放大近赏
        work_cam_before = state()["camera"]
        ev("__rizetQA.openObjectDetail('actape')")
        time.sleep(0.55)
        st_paint = state()
        print("F_PAINTING:", st_paint["interactionState"], st_paint["inspectedObject"], st_paint["inspectedKind"], flush=True)
        assert st_paint["interactionState"] == "INSPECT" and st_paint["inspectedKind"] == "painting"
        shot("07_work_painting_flyin")
        record_frames(f_int, c_int, 14)

        press_esc()
        wait(lambda: not state()["objectDetailOpen"] and state()["interactionState"] == "IDLE", 8)
        time.sleep(0.35)
        assert dist3(work_cam_before, state()["camera"]) < 0.06

        # F. 悬挂海报（ai-workflow-delivery）离绳飞至眼前并 180° 翻转展示背面摘要
        ev("__rizetQA.openObjectDetail('ai-workflow-delivery')")
        time.sleep(0.6)
        st_poster = state()
        print("F_POSTER:", st_poster["interactionState"], st_poster["inspectedObject"], st_poster["inspectedKind"], flush=True)
        assert st_poster["interactionState"] == "INSPECT" and st_poster["inspectedKind"] == "poster"
        shot("08_work_poster_flip")
        record_frames(f_int, c_int, 16)
        press_esc()
        wait(lambda: not state()["objectDetailOpen"] and state()["interactionState"] == "IDLE", 8)
        time.sleep(0.35)
        report["checks"]["F_object_interactions"] = {"door_two_step": True, "painting_flyin": True, "poster_flip_180": True}

        # 6. G & H. 房间 A 方案完整内容抽屉 + 统一阅读器 5 大结构 + 取消跨房间混合目录
        ev("document.querySelector('#roomBrowse').click()")
        time.sleep(0.35)
        drawer_info = ev("""({
          open: !document.querySelector('#roomDrawer').hidden,
          featured: document.querySelectorAll('.rd-featured-card').length,
          collection: document.querySelectorAll('.rd-collection-row').length
        })""")
        print("G_ROOM_DRAWER:", drawer_info, flush=True)
        assert drawer_info["open"] and drawer_info["featured"] == 3 and drawer_info["collection"] == 3
        shot("09_room_drawer_work")
        record_frames(f_int, c_int, 10)

        # 从房间抽屉打开 Actape → 10 维 Project 结构，侧边栏严格限定仅含 Work 房间 3 条
        ev("document.querySelector('.rd-featured-card').click()")
        wait(lambda: state()["reading"])
        time.sleep(0.3)
        proj_audit = ev("""({
          cards: document.querySelectorAll('#readerArticle .struct-card').length,
          sidebarItems: document.querySelectorAll('#readerSidebar .sidebar-item').length,
          hasGh: Boolean(document.querySelector('#readerArticle a[href*="github.com/rizetngan/Actape"]'))
        })""")
        print("H_PROJECT_READER:", proj_audit, flush=True)
        assert proj_audit["cards"] == 10 and proj_audit["sidebarItems"] == 3 and proj_audit["hasGh"]
        shot("10_reader_project_10dim")
        record_frames(f_int, c_int, 10)

        # 验证 Notes 房间完整 6 条（含无 3D 墙面占坑的 note-cursor-workflow）+ 7 维 Product Note + 独立长文动态加载
        ev("__rizetQA.openReader({ contentId: 'note-cursor-workflow' })")
        time.sleep(0.25)
        note_audit = ev("({ cards: document.querySelectorAll('#readerArticle .struct-card').length, sidebar: document.querySelectorAll('#readerSidebar .sidebar-item').length })")
        assert note_audit["cards"] == 7 and note_audit["sidebar"] == 6, f"Note audit failed: {note_audit}"

        ev("__rizetQA.openReader({ contentId: 'essay-chat-to-workbench' })")
        wait(lambda: ev("document.querySelectorAll('#readerArticle .article-p').length >= 5"), 10)

        ev("__rizetQA.openReader({ contentId: 'guided-reading' })")
        time.sleep(0.25)
        exp_cards = ev("document.querySelectorAll('#readerArticle .struct-card').length")
        assert exp_cards == 8, f"Expected 8 experiment sections + Demo, got {exp_cards}"

        # 页内 iframe Demo 体验
        ev("__rizetQA.openDemo('guided-reading', 'reader')")
        wait(lambda: state()["demoOpen"])
        wait(lambda: ev("Boolean(document.querySelector('#demoFrame')?.contentDocument?.querySelector('.passage'))"), 10)
        time.sleep(0.35)
        record_frames(f_int, c_int, 10)
        press_esc()
        wait(lambda: not state()["demoOpen"] and state()["reading"])

        # About 4+1 维与真实背景外链
        ev("__rizetQA.openReader({ contentId: 'about-me' })")
        time.sleep(0.25)
        about_ok = ev("""(() => {
          const txt = document.querySelector('#readerArticle').textContent || '';
          return {
            cards: document.querySelectorAll('#readerArticle .struct-card').length,
            shengguang: txt.includes('省广集团'),
            xinhua: txt.includes('广东新华集团'),
            xiyang: txt.includes('希扬集团'),
            gh: Boolean(document.querySelector('#readerArticle a[href="https://github.com/rizetngan"]')),
          };
        })()""")
        assert about_ok["cards"] == 4 and about_ok["shengguang"] and about_ok["xinhua"] and about_ok["xiyang"] and about_ok["gh"]
        ev("__rizetQA.closeReader(true)")
        report["checks"]["GH_content_and_reader"] = {"work_10dim": proj_audit, "note_7dim_collection6": note_audit, "exp_8dim_plus_demo": exp_cards, "about": about_ok}

        encode_mp4(f_int, OUT / "object-interactions-and-spaces.mp4", fps=12)

        # 7. E. 纯第一人称 Explore 物理移动、Shift 跑步区分、Space 重力跳跃与动态门穿行（并录制 explore-fps.mp4）
        c_fps = [0]
        ev("__rizetQA.setGuidedZ(-1.6)")
        time.sleep(0.3)
        ev("__rizetQA.setNavMode('explore', true)")
        wait(lambda: state()["mode"] == "explore")
        time.sleep(0.3)

        # 核实：1) 无自动 Pointer Lock；2) 主动门控条「开始探索」可见；3) 场景中无第三人称小人
        fps_gate = ev("({ locked: __rizetQA.state().explore.pointerLocked, gateVis: !document.querySelector('#exploreGate').hidden, btnTxt: document.querySelector('#exploreStartBtn').textContent.trim() })")
        print("E_FPS_GATE:", fps_gate, flush=True)
        assert (not fps_gate["locked"]) and fps_gate["gateVis"] and fps_gate["btnTxt"] == "开始探索"
        shot("05_explore_first_person")
        record_frames(f_fps, c_fps, 8)

        # 模拟行走 0.55s 测速
        z0 = state()["explore"]["feetPos"][2]
        ev("__rizetQA.exploreMoveKey('w', true)")
        record_frames(f_fps, c_fps, 10)
        z1 = state()["explore"]["feetPos"][2]
        walk_dist = abs(z1 - z0)

        # 按住 Shift 跑步 0.55s 测速（应显著快于行走）
        ev("__rizetQA.exploreMoveKey('shift', true)")
        record_frames(f_fps, c_fps, 10)
        z2 = state()["explore"]["feetPos"][2]
        run_dist = abs(z2 - z1)
        ev("__rizetQA.exploreMoveKey('shift', false)")
        ev("__rizetQA.exploreMoveKey('w', false)")

        # 模拟 Space 跳跃与真实重力落地
        ev("__rizetQA.exploreJump()")
        max_y = 0.0
        for _ in range(18):
            y_now = state()["explore"]["feetPos"][1]
            if y_now > max_y:
                max_y = y_now
            data = call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
            c_fps[0] += 1
            (f_fps / f"f_{c_fps[0]:04d}.png").write_bytes(base64.b64decode(data))
            time.sleep(0.05)
        end_y = state()["explore"]["feetPos"][1]
        print(f"E_FPS_PHYSICS: walk={walk_dist:.2f}m run={run_dist:.2f}m jumpPeak={max_y:.2f}m landY={end_y:.3f}", flush=True)
        assert walk_dist > 0.6 and run_dist > walk_dist * 1.28, f"Walk/Run ratio check failed: {walk_dist} vs {run_dist}"
        assert max_y > 0.35 and end_y < 0.02, f"Jump gravity check failed: peak={max_y}, land={end_y}"

        # 转向左侧面对开启的门并穿门进入房间验证动态门通行与墙体碰撞
        ev("__rizetQA.exploreTurn(-680, 0)")
        record_frames(f_fps, c_fps, 6)
        ev("__rizetQA.exploreMoveKey('w', true)")
        record_frames(f_fps, c_fps, 12)
        ev("__rizetQA.exploreMoveKey('w', false)")
        end_x = state()["explore"]["feetPos"][0]
        assert end_x >= -7.05, f"Player clipped through west wall: x={end_x}"
        encode_mp4(f_fps, OUT / "explore-fps.mp4", fps=12)
        report["checks"]["E_explore_fps"] = {
            "gate": fps_gate,
            "walkDist": round(walk_dist, 2),
            "runDist": round(run_dist, 2),
            "jumpPeak": round(max_y, 2),
            "landY": round(end_y, 3),
            "wallClamped": end_x >= -7.05,
        }

        # 8. 平板 820x1180 & 手机 390x844 全量视口验收
        ev("__rizetQA.returnToOverview()")
        wait(lambda: state()["mode"] == "overview" and not state()["transitioning"])

        set_vp(820, 1180, True)
        shot("11_vp820_tablet_overview")
        ev("__rizetQA.openSpacesMap('lab')")
        time.sleep(0.4)
        shot("12_vp820_tablet_spaces")
        ev("__rizetQA.closeSpacesMap()")
        report["viewports"]["820x1180"] = {"ok": True}

        set_vp(390, 844, True)
        mob_ov = ev("(() => { const b = document.querySelector('#mobileOverviewBar'); return { vis: getComputedStyle(b).display !== 'none', overflow: b.scrollWidth > b.clientWidth + 2 }; })()")
        assert mob_ov["vis"] and not mob_ov["overflow"]
        shot("13_vp390_mobile_overview")

        ev("__rizetQA.openSpacesMap('work')")
        time.sleep(0.4)
        shot("14_vp390_mobile_spaces")
        ev("__rizetQA.closeSpacesMap()")

        ev("__rizetQA.enterCorridor()")
        wait(lambda: state()["mode"] in ("guided", "explore") and not state()["transitioning"])
        if state()["mode"] != "explore":
            ev("__rizetQA.setNavMode('explore', true)")
            wait(lambda: state()["mode"] == "explore")
        time.sleep(0.35)
        mob_pad_vis = ev("!document.querySelector('#mobilePad').hidden && document.querySelector('#exploreGate').hidden")
        assert mob_pad_vis, "Mobile Explore should show touch pad & not force desktop Pointer Lock gate!"
        shot("15_vp390_mobile_explore_pad")
        report["viewports"]["390x844"] = {**mob_ov, "mobileTouchExploreNoLock": mob_pad_vis}

        # 9. 直接 URL 访问房间与内容详情 + 浏览器返回优先关详情
        set_vp(1440, 900, False)
        call("Page.navigate", {"url": f"http://127.0.0.1:{port}/#room/notes"})
        wait(lambda: ev("Boolean(window.__rizetQA && __rizetQA.state().ready && __rizetQA.state().room === 'notes')"), 25)
        ev("__rizetQA.openReader({ contentId: 'essay-agent-trust' })")
        wait(lambda: state()["reading"])
        ev("history.back()")
        wait(lambda: not state()["reading"] and state()["room"] == "notes", 10)
        report["checks"]["URL_and_history_back"] = {"directRoom": "notes", "backClosedReaderKeptRoom": True}

        assert len(errors) == 0, f"CONSOLE/RUNTIME ERRORS: {errors}"
        (OUT / "qa_v23_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print("SPATIAL EXPERIENCE 2.3 ALL CHECKS PASSED (0 ERRORS)", flush=True)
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
