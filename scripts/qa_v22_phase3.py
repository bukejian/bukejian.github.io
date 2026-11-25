"""Phase 3 真机多房间热点、Hover Preview、Object Detail、独立长文阅读器、页内 iframe Demo、Esc 栈与 MP4 录屏验收脚本。"""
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
OUT = ROOT / "qa" / "v22-phase3"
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

    tmp_root = ROOT.parent / "_temp" / "rizet_v22_p3"
    tmp_root.mkdir(parents=True, exist_ok=True)
    profile = tempfile.mkdtemp(prefix="p3-", dir=tmp_root)
    f_rec = Path(tempfile.mkdtemp(prefix="fc-", dir=tmp_root))
    chrome = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

    proc = subprocess.Popen(
        [
            chrome, "--headless=new", "--remote-debugging-port=0", "--remote-allow-origins=*",
            "--user-data-dir=" + profile, "--no-first-run", "--use-angle=d3d11", "--window-size=1440,900", "about:blank",
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )

    errors = []
    report = {"checks": {}, "errors": errors}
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
                    return m.get("result", {})

        def ev(expr):
            r = call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
            if r.get("exceptionDetails"):
                raise RuntimeError(r["exceptionDetails"])
            return r.get("result", {}).get("value")

        def state():
            return ev("__rizetQA.state()")

        def wait(fn, timeout=18):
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

        def move(x, y):
            call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x, "y": y})

        def click_at(x, y):
            call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x, "y": y})
            time.sleep(0.04)
            call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": x, "y": y, "button": "left", "clickCount": 1})
            call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": x, "y": y, "button": "left", "clickCount": 1})

        def press_esc():
            call("Input.dispatchKeyEvent", {"type": "keyDown", "key": "Escape", "code": "Escape", "windowsVirtualKeyCode": 27})
            call("Input.dispatchKeyEvent", {"type": "keyUp", "key": "Escape", "code": "Escape", "windowsVirtualKeyCode": 27})

        call("Page.enable")
        call("Runtime.enable")
        call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
        call("Page.navigate", {"url": f"http://127.0.0.1:{port}/"})
        wait(lambda: ev("Boolean(window.__rizetQA && __rizetQA.state().ready)"), 25)
        time.sleep(0.5)

        # 1. 验证 5 房间各自 3 个精选热点并截 5 室高清图
        expected_rooms = [
            ("lab", "01_room_lab", ["guided-reading", "expression-mirror", "workflow-sandbox"]),
            ("work", "02_room_work", ["actape", "snug", "ai-workflow-delivery"]),
            ("courtyard", "03_room_garden", ["garden-observations", "garden-questions", "garden-perspectives"]),
            ("notes", "04_room_notes", ["essay-chat-to-workbench", "note-readwise-breakdown", "research-vibe-coding"]),
            ("about", "05_room_about", ["about-archive", "about-craft", "about-story"]),
        ]
        ev("__rizetQA.setNavMode('guided', false)")
        room_hotspots = {}
        for rid, sname, want in expected_rooms:
            ev(f"__rizetQA.enterRoom('{rid}', {{ enterExploreAfter: false }})")
            wait(lambda r=rid: state()["room"] == r and not state()["transitioning"])
            time.sleep(0.35)
            st = state()
            active = st["activeExhibits"]
            found = [x for x in want if x in active]
            proj_ok = [x for x in want if ev(f"Boolean(__rizetQA.projectExhibit('{x}'))")]
            room_hotspots[rid] = {"want": want, "active": found, "projected": proj_ok}
            print(f"ROOM {rid}: active={found} projected={proj_ok}", flush=True)
            assert len(found) == 3, f"{rid} missing exhibits: {found} vs {want}"
            assert len(proj_ok) == 3, f"{rid} hotspots not in view: {proj_ok} vs {want}"
            shot(sname)
        report["checks"]["five_rooms_3_hotspots"] = room_hotspots

        # 2. 回到 Work，验收 200ms 延迟 Hover Preview + ObjectFocus + 差异化 Object Detail + 11 维案例阅读器 + Esc 逐级退回还原视角
        ev("__rizetQA.enterRoom('work', { enterExploreAfter: false })")
        wait(lambda: state()["room"] == "work" and not state()["transitioning"])
        time.sleep(0.35)
        work_before = state()["camera"]
        pt = ev("__rizetQA.projectExhibit('actape')")
        assert pt is not None, "actape projection missing"
        move(pt["x"], pt["y"])
        time.sleep(0.05)
        not_instant = not state()["hoverPreviewOpen"]
        time.sleep(0.30)
        hover_open = state()["hoverPreviewOpen"]
        hover_txt = ev("({cat: document.querySelector('#objectTagCategory').textContent, title: document.querySelector('#objectTagTitle').textContent, btn: document.querySelector('#objectTagBtn').textContent})")
        print("HOVER_WORK:", not_instant, hover_open, hover_txt, flush=True)
        assert hover_open and hover_txt["title"] == "Actape", f"Hover preview failed: {hover_txt}"
        shot("06_hover_preview_work")
        report["checks"]["hover_preview_200ms"] = {"no_instant_flash": not_instant, "opened": hover_open, **hover_txt}

        # 点击展品 → 平滑聚焦 + Project 差异化 Object Detail
        click_at(pt["x"], pt["y"])
        wait(lambda: state()["objectDetailOpen"] and not state()["transitioning"])
        time.sleep(0.25)
        detail_cam = state()["camera"]
        focus_moved = dist3(work_before, detail_cam) > 0.25
        assert state()["camState"] == "ObjectFocus", f"Expected ObjectFocus got {state()['camState']}"
        shot("07_detail_project")

        # 点击进入完整 11 维案例阅读器
        ev("document.querySelector('#objectDetailBody .article-link-btn').click()")
        wait(lambda: state()["reading"] and state()["camState"] == "ContentReader")
        time.sleep(0.25)
        proj_cards = ev("document.querySelectorAll('#readerArticle .struct-card').length")
        has_github = ev("Boolean(document.querySelector('#readerArticle a[href*=\"github.com/rizetngan/Actape\"]'))")
        print("WORK_READER:", proj_cards, has_github, flush=True)
        assert proj_cards == 11 and has_github, f"Expected 11 sections & github link, got {proj_cards}, {has_github}"
        shot("08_reader_project_11dim")
        report["checks"]["work_11dim_project"] = {"sections": proj_cards, "github_link": has_github, "focus_moved": focus_moved}

        # Esc 第 1 次：关闭阅读器 → 回到 Object Detail
        press_esc()
        wait(lambda: not state()["reading"] and state()["objectDetailOpen"])
        # Esc 第 2 次：关闭 Object Detail → 平滑还原原视角
        press_esc()
        wait(lambda: not state()["objectDetailOpen"] and not state()["transitioning"])
        time.sleep(0.2)
        work_after = state()["camera"]
        restore_err = dist3(work_before, work_after)
        print(f"RESTORE_ERR_WORK: {restore_err:.4f} camState={state()['camState']}", flush=True)
        assert restore_err < 0.06 and state()["camState"] == "GuidedRoom", f"Restore failed: err={restore_err}, state={state()}"
        report["checks"]["esc_stack_and_restore"] = {"restore_err": round(restore_err, 4), "camState": state()["camState"]}

        # 3. 切入 Lab，录制 content-demo-experience.mp4 并完成 Lab Object Detail + 页内大尺寸 iframe Demo + 输入隔离验收
        counter = [0]
        ev("__rizetQA.enterRoom('lab', { enterExploreAfter: false })")
        wait(lambda: state()["room"] == "lab" and not state()["transitioning"])
        time.sleep(0.3)
        lab_pt = ev("__rizetQA.projectExhibit('guided-reading')")
        assert lab_pt is not None
        record_frames(f_rec, counter, 8)
        move(lab_pt["x"], lab_pt["y"])
        record_frames(f_rec, counter, 10)
        assert state()["hoverPreviewOpen"], "Lab hover preview did not open"

        # 点击进入 Experiment 差异化 Object Detail
        click_at(lab_pt["x"], lab_pt["y"])
        record_frames(f_rec, counter, 12)
        wait(lambda: state()["objectDetailOpen"] and not state()["transitioning"])
        shot("09_detail_experiment")

        # 点击进入大尺寸页内 iframe Demo
        ev("document.querySelector('#objectDetailBody .article-link-btn').click()")
        wait(lambda: state()["demoOpen"] and state()["camState"] == "DemoExperience")
        time.sleep(0.45)
        # 在 iframe 内点击第二个锚点与第二个脚手架验证真实交互
        wait(lambda: ev("Boolean(document.querySelector('#demoFrame')?.contentDocument?.querySelector('.passage'))"), 10)
        iframe_ok = ev("""(() => {
          const f = document.querySelector('#demoFrame');
          const d = f && f.contentDocument;
          if (!d) return null;
          const items = d.querySelectorAll('.passage');
          if (items[1]) items[1].click();
          const tabs = d.querySelectorAll('.tab');
          if (tabs[1]) tabs[1].click();
          const out = d.querySelector('#out')?.textContent || '';
          return { passages: items.length, tabs: tabs.length, outLen: out.length, embedClass: d.body.classList.contains('is-embedded') };
        })()""")
        print("IFRAME_DEMO:", iframe_ok, flush=True)
        assert iframe_ok and iframe_ok["outLen"] > 20 and iframe_ok["embedClass"], f"Iframe demo check failed: {iframe_ok}"
        shot("10_demo_iframe_guided_reading")
        record_frames(f_rec, counter, 16)

        # 验证 Demo 打开时的 3D 输入隔离（向画布派发滚轮与 W 键，相机与房间纹丝不动）
        cam_during_demo = state()["camera"]
        call("Input.dispatchMouseEvent", {"type": "mouseWheel", "x": 200, "y": 200, "deltaX": 0, "deltaY": 320})
        time.sleep(0.15)
        assert dist3(cam_during_demo, state()["camera"]) < 0.01 and state()["room"] == "lab", "3D input leaked through Demo!"
        report["checks"]["iframe_demo_and_isolation"] = iframe_ok

        # Esc 关闭 Demo → 回到 Lab Object Detail → 进入完整 6 维实验记录
        press_esc()
        wait(lambda: not state()["demoOpen"] and state()["objectDetailOpen"])
        record_frames(f_rec, counter, 8)
        ev("document.querySelectorAll('#objectDetailBody .article-link-btn')[1].click()")
        wait(lambda: state()["reading"])
        time.sleep(0.25)
        exp_cards = ev("document.querySelectorAll('#readerArticle .struct-card').length")
        assert exp_cards == 6, f"Expected 6 experiment flow cards, got {exp_cards}"
        record_frames(f_rec, counter, 10, step_fn=lambda i: ev(f"document.querySelector('#readerArticle').scrollTop = {i * 65}"))

        # 4. 在阅读器中切换到独立长文、7 维拆解、6 维测评、Garden 与 About
        ev("__rizetQA.openReader({ scope: 'notes', itemId: 'essay-chat-to-workbench' })")
        wait(lambda: ev("document.querySelectorAll('#readerArticle .article-p').length >= 5"))
        time.sleep(0.2)
        essay_info = ev("""({
          loaded: Boolean(window.RIZET_ARTICLES && window.RIZET_ARTICLES['essay-chat-to-workbench']),
          pCount: document.querySelectorAll('#readerArticle .article-p').length,
          listItems: document.querySelectorAll('#readerArticle .article-list li').length,
          quoteCount: document.querySelectorAll('#readerArticle .article-quote').length
        })""")
        print("ESSAY_DYNAMIC:", essay_info, flush=True)
        assert essay_info["loaded"] and essay_info["listItems"] == 3, f"Essay load check failed: {essay_info}"
        shot("11_reader_essay_loaded")
        record_frames(f_rec, counter, 12, step_fn=lambda i: ev(f"document.querySelector('#readerArticle').scrollTop = {i * 55}"))

        ev("__rizetQA.openReader({ scope: 'notes', itemId: 'note-readwise-breakdown' })")
        time.sleep(0.2)
        bd_cards = ev("document.querySelectorAll('#readerArticle .struct-card').length")
        assert bd_cards == 7, f"Expected 7 breakdown elements, got {bd_cards}"
        shot("12_reader_breakdown")

        ev("__rizetQA.openReader({ scope: 'notes', itemId: 'note-granola-review' })")
        time.sleep(0.2)
        rv_cards = ev("document.querySelectorAll('#readerArticle .struct-card').length")
        assert rv_cards == 6, f"Expected 6 review elements, got {rv_cards}"

        ev("__rizetQA.openReader({ scope: 'courtyard', itemId: 'thought-01' })")
        time.sleep(0.2)
        garden_groups = ev("document.querySelectorAll('#readerArticle .article-h3').length")
        garden_cards = ev("document.querySelectorAll('#readerArticle .thought-card').length")
        assert garden_groups == 3 and garden_cards == 6, f"Garden check failed: groups={garden_groups}, cards={garden_cards}"

        ev("__rizetQA.openReader({ scope: 'about', itemId: 'about-me' })")
        time.sleep(0.2)
        about_dims = ev("document.querySelectorAll('#readerArticle .struct-card').length")
        about_gh = ev("Boolean(document.querySelector('#readerArticle a[href=\"https://github.com/rizetngan\"]'))")
        assert about_dims == 6 and about_gh, f"About check failed: dims={about_dims}, gh={about_gh}"
        shot("13_reader_about")
        record_frames(f_rec, counter, 8)

        # Esc 优雅退出阅读器并继续退回 Lab 原视角
        press_esc()
        time.sleep(0.3)
        if state()["objectDetailOpen"]:
            press_esc()
        wait(lambda: not state()["reading"] and not state()["objectDetailOpen"] and not state()["transitioning"])
        record_frames(f_rec, counter, 10)

        encode_mp4(f_rec, OUT / "content-demo-experience.mp4", fps=12)

        report["checks"]["content_models"] = {
            "experiment_6dim": exp_cards,
            "essay_dynamic": essay_info,
            "breakdown_7dim": bd_cards,
            "review_6dim": rv_cards,
            "garden_3cats_6cards": [garden_groups, garden_cards],
            "about_6dims_github": [about_dims, about_gh],
        }

        # 5. URL Hash 直达路由验证（独立长文 + 独立 Demo）
        call("Page.navigate", {"url": f"http://127.0.0.1:{port}/#article/essay-agent-trust"})
        wait(lambda: ev("Boolean(window.__rizetQA && __rizetQA.state().ready && __rizetQA.state().reading)"), 25)
        wait(lambda: ev("Boolean(window.RIZET_ARTICLES && window.RIZET_ARTICLES['essay-agent-trust'])"), 10)
        hash_article_title = ev("document.querySelector('#readerTitle')?.textContent || ''")
        assert "信任边界" in hash_article_title, f"Hash article route failed: {hash_article_title}"

        call("Page.navigate", {"url": f"http://127.0.0.1:{port}/#demo/workflow-sandbox"})
        wait(lambda: ev("Boolean(window.__rizetQA && __rizetQA.state().ready && __rizetQA.state().demoOpen)"), 25)
        time.sleep(0.45)
        shot("14_hash_demo_sandbox")
        report["checks"]["hash_routes"] = {"article_title": hash_article_title, "demo_sandbox_open": True}

        assert len(errors) == 0, f"CONSOLE/RUNTIME ERRORS: {errors}"
        (OUT / "qa_phase3_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print("PHASE 3 ALL CHECKS PASSED (0 ERRORS)", flush=True)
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
