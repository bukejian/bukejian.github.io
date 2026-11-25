"""Phase 2 真机全链路交互验收 + Guided/Explore 桌面端真实 MP4 录屏脚本。"""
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
OUT = ROOT / "qa" / "v22-phase2"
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


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]

    tmp_root = ROOT.parent / "_temp" / "rizet_v22_p2"
    tmp_root.mkdir(parents=True, exist_ok=True)
    profile = tempfile.mkdtemp(prefix="p2-", dir=tmp_root)
    f_guided = Path(tempfile.mkdtemp(prefix="fg-", dir=tmp_root))
    f_explore = Path(tempfile.mkdtemp(prefix="fe-", dir=tmp_root))
    chrome = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

    proc = subprocess.Popen(
        [
            chrome, "--headless=new", "--remote-debugging-port=0", "--remote-allow-origins=*",
            "--user-data-dir=" + profile, "--no-first-run", "--use-angle=d3d11", "--window-size=1440,900", "about:blank",
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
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
                    return m.get("result", {})

        def ev(expr):
            r = call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
            if r.get("exceptionDetails"):
                raise RuntimeError(r["exceptionDetails"])
            return r.get("result", {}).get("value")

        def state():
            return ev("__rizetQA.state()")

        def wait(fn, timeout=16):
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

        def wheel(dy):
            call("Input.dispatchMouseEvent", {"type": "mouseWheel", "x": 720, "y": 450, "deltaX": 0, "deltaY": dy})

        call("Page.enable")
        call("Runtime.enable")
        call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
        call("Page.navigate", {"url": f"http://127.0.0.1:{port}/index.html"})
        wait(lambda: ev("!!window.__rizetQA && __rizetQA.state().ready"), 35)
        time.sleep(0.6)

        # 检查 UI 中彻底不存在 Mini / Mini Explore / Mini Mode
        body_txt = ev("document.body.innerText")
        assert "Mini" not in body_txt and "mini" not in body_txt.lower(), "UI 仍残留 Mini 字样!"
        print("NO_MINI_TEXT: OK", flush=True)

        # === Guided 录屏与交互验证 ===
        cg = [0]
        record_frames(f_guided, cg, 6)
        # 1. 全景向下滚轮无缝进入长廊
        wheel(180)
        record_frames(f_guided, cg, 14)
        wait(lambda: state()["camState"] == "GuidedCorridor" and not state()["transitioning"], 8)

        # 2. 六节点灵动岛验证（6 点 + 短标签、非全景显现）
        nodes_cnt = ev("document.querySelectorAll('.island-pill-node').length")
        items_cnt = ev("document.querySelectorAll('.island-item').length")
        assert nodes_cnt == 6 and items_cnt == 6 and not state()["islandHidden"], (nodes_cnt, items_cnt)
        print("ISLAND_6_NODES:", nodes_cnt, items_cnt, flush=True)
        shot("01-corridor-island-compact")

        # Hover 灵动岛展开 6 项 + 内联微预览
        isl_pt = ev("(() => { const r = document.querySelector('#island').getBoundingClientRect(); return [r.x+r.width/2, r.y+r.height/2]; })()")
        move(*isl_pt)
        time.sleep(0.45)
        assert state()["islandExpanded"]
        wk_item = ev("(() => { const r = document.querySelector('.island-item[data-node=work]').getBoundingClientRect(); return [r.x+r.width/2, r.y+r.height/2]; })()")
        move(*wk_item)
        time.sleep(0.4)
        shot("02-island-6nodes-expanded")
        record_frames(f_guided, cg, 6)
        move(320, 320)
        time.sleep(0.55)
        assert not state()["islandExpanded"]

        # 3. Guided 免拖拽鼠标移动自由观察 -> 滚轮平滑回正并释放缓存推进
        move(1220, 420)
        record_frames(f_guided, cg, 8)
        yaw_look = state()["corridorLook"][0]
        print("GUIDED_MOUSE_LOOK_YAW:", round(yaw_look, 3), flush=True)
        assert abs(yaw_look) > 0.16, f"长廊免拖拽自由观察未生效: {yaw_look}"
        shot("03-guided-mouse-look")

        p_before = state()["p"]
        wheel(520)
        record_frames(f_guided, cg, 12)
        time.sleep(0.55)
        st_after = state()
        print("GUIDED_RECENTER_AND_ADVANCE:", round(st_after["corridorLook"][0], 3), round(p_before, 4), "->", round(st_after["p"], 4), flush=True)
        assert abs(st_after["corridorLook"][0]) < 0.06 and st_after["p"] > p_before + 0.04

        # 4. 穿门进 Lab，再在房间内滚轮平滑穿门回廊并延续推进
        ev("__rizetQA.enterRoom('lab')")
        record_frames(f_guided, cg, 12)
        wait(lambda: state()["camState"] == "GuidedRoom" and state()["room"] == "lab", 8)
        p_room_ret = state()["p"]
        wheel(460)
        record_frames(f_guided, cg, 12)
        wait(lambda: state()["camState"] == "GuidedCorridor" and not state()["transitioning"], 8)
        time.sleep(0.4)
        assert state()["p"] > p_room_ret + 0.02, "房间内滚轮退房后未按方向续行!"
        print("GUIDED_ROOM_WHEEL_EXIT_AND_CONTINUE: OK", flush=True)
        encode_mp4(f_guided, OUT / "guided-interaction.mp4", fps=12)

        # === Explore 第三人称房间自由探索录屏与交互验证 ===
        ce = [0]
        ev("__rizetQA.enterRoom('lab')")
        wait(lambda: state()["camState"] == "GuidedRoom" and state()["room"] == "lab", 8)
        # 按 F 键切换 Explore 模式唤出第三人称角色
        call("Input.dispatchKeyEvent", {"type": "keyDown", "key": "f", "code": "KeyF"})
        call("Input.dispatchKeyEvent", {"type": "keyUp", "key": "f", "code": "KeyF"})
        time.sleep(0.5)
        assert state()["camState"] == "ExploreRoom" and state()["explore"]["active"], state()
        shot("04-explore-lab-avatar")
        record_frames(f_explore, ce, 6)

        # WASD 移动（检验位移 + 角色动画 + 防穿墙）
        c0 = state()["explore"]["charPos"]
        call("Input.dispatchKeyEvent", {"type": "keyDown", "key": "w", "code": "KeyW"})
        record_frames(f_explore, ce, 10)
        call("Input.dispatchKeyEvent", {"type": "keyUp", "key": "w", "code": "KeyW"})
        time.sleep(0.25)
        c1 = state()["explore"]["charPos"]
        moved = math.hypot(c1[0] - c0[0], c1[2] - c0[2])
        print("EXPLORE_WASD_MOVED:", round(moved, 3), c0, "->", c1, flush=True)
        assert moved > 0.35, f"Explore WASD 移动距离过小: {moved}"

        # 滚轮真实缩放三维距离（严禁改 FOV 冒充！）
        fov0 = state()["fov"]
        dist0 = state()["explore"]["orbitDist"]
        for _ in range(4):
            wheel(180)
            time.sleep(0.05)
        time.sleep(0.45)
        fov1 = state()["fov"]
        dist1 = state()["explore"]["orbitDist"]
        print("EXPLORE_REAL_ZOOM:", round(dist0, 3), "->", round(dist1, 3), "FOV:", fov0, "->", fov1, flush=True)
        assert dist1 > dist0 + 0.35 and abs(fov1 - fov0) < 0.01, (dist0, dist1, fov0, fov1)

        # 回归测试 1：Lab 胡桃木工作台 Auto Mount 跃上桌面 + 落回地面
        assert ev("__rizetQA.startAutoMount()")
        record_frames(f_explore, ce, 10)
        time.sleep(0.3)
        st_mount = state()["explore"]
        print("EXPLORE_AUTO_MOUNT:", st_mount["surface"], round(st_mount["charPos"][1], 3), flush=True)
        assert st_mount["surface"] == "desk" and st_mount["charPos"][1] > 0.65, st_mount
        shot("05-explore-auto-mount-desk")
        ev("__rizetQA.startAutoDismount()")
        record_frames(f_explore, ce, 8)
        time.sleep(0.3)
        assert state()["explore"]["surface"] == "floor"

        # 回归测试 2：切换 Work 房间并触发 Wall Lift 悬升近赏 + Esc 平稳落回
        ev("__rizetQA.enterRoom('work', {enterExploreAfter: true})")
        wait(lambda: state()["camState"] == "ExploreRoom" and state()["room"] == "work", 8)
        record_frames(f_explore, ce, 6)
        assert ev("__rizetQA.startWallLift('actape')")
        record_frames(f_explore, ce, 10)
        time.sleep(0.3)
        assert state()["explore"]["wallLift"] == "actape"
        shot("06-explore-work-wall-lift")
        call("Input.dispatchKeyEvent", {"type": "keyDown", "key": "Escape", "code": "Escape"})
        call("Input.dispatchKeyEvent", {"type": "keyUp", "key": "Escape", "code": "Escape"})
        record_frames(f_explore, ce, 8)
        time.sleep(0.35)
        assert state()["explore"]["wallLift"] is None and state()["camState"] == "ExploreRoom"
        print("EXPLORE_WALL_LIFT_AND_ESC: OK", flush=True)
        encode_mp4(f_explore, OUT / "explore-interaction.mp4", fps=12)

        print("P2_ERRORS:", len(errors), errors[:3], flush=True)
        assert len(errors) == 0, errors
        print("P2_ALL_PASSED", flush=True)
    finally:
        proc.terminate()
        server.shutdown()
        shutil.rmtree(profile, ignore_errors=True)
        shutil.rmtree(f_guided, ignore_errors=True)
        shutil.rmtree(f_explore, ignore_errors=True)


if __name__ == "__main__":
    main()
