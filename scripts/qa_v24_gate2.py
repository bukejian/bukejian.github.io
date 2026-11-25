"""Spatial Experience 2.4 质量关卡 2（Garden 垂直切片 + 双模式切换 + 统一阅读器）真机验证脚本。"""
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
from PIL import Image, ImageDraw, ImageFont
import websocket

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "qa" / "v24"
OUT.mkdir(parents=True, exist_ok=True)
URL = "http://127.0.0.1:8774/"


def dist3(a, b):
    return math.sqrt(sum((a[i] - b[i]) ** 2 for i in range(3)))


def make_threeway_compare(ref_path: Path, blender_path: Path, webgl_path: Path, out_path: Path):
    """拼合三图同镜头对照（正式 H03 高保真 vs Blender Cycles 实际渲染 vs WebGL 浏览器截图）。"""
    W, H = 960, 540
    PAD = 24
    HEADER = 56
    CAP = 42
    canvas = Image.new("RGB", (W * 3 + PAD * 4, HEADER + H + CAP + PAD * 2), (242, 240, 235))
    draw = ImageDraw.Draw(canvas)
    try:
        f_title = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 24)
        f_sub = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 18)
    except Exception:
        f_title = ImageFont.load_default()
        f_sub = ImageFont.load_default()

    draw.text((PAD, 14), "质量关卡 2 · Garden 主展场同机位三图对照（CAM_H03_MAIN: 2.88, 1.56, -14.50 -> 3.35, 1.48, -18.80, FOV 56°）", fill=(32, 35, 33), font=f_title)

    items = [
        (ref_path, "1. 正式 H03 视觉方向参考图（docs/design-v24/H03-garden-eyelevel.png）"),
        (blender_path, "2. Blender 5.2 Cycles OptiX 实际离线渲染（courtyard-v24-offline.png）"),
        (webgl_path, "3. WebGL 实时浏览器同机位渲染（Chrome D3D11 · 8774）"),
    ]
    for i, (p, label) in enumerate(items):
        x0 = PAD + i * (W + PAD)
        y0 = HEADER + PAD // 2
        im = Image.open(p).convert("RGB").resize((W, H), Image.LANCZOS)
        canvas.paste(im, (x0, y0))
        draw.rectangle([x0, y0, x0 + W - 1, y0 + H - 1], outline=(172, 139, 92), width=2)
        draw.text((x0 + 4, y0 + H + 10), label, fill=(32, 35, 33), font=f_sub)

    canvas.save(out_path)
    print(f"COMPARE_SAVED: {out_path}", flush=True)


def main():
    tmp_root = ROOT.parent / "_temp" / "rizet_v24_gate2"
    tmp_root.mkdir(parents=True, exist_ok=True)
    profile = tempfile.mkdtemp(prefix="g2-", dir=tmp_root)
    chrome = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

    proc = subprocess.Popen(
        [
            chrome, "--headless=new", "--remote-debugging-port=0", "--remote-allow-origins=*",
            "--user-data-dir=" + profile, "--no-first-run", "--use-angle=d3d11", "--window-size=1920,1080", "about:blank",
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )

    errors = []
    report = {"checks": {}, "errors": errors}
    try:
        pf = Path(profile) / "DevToolsActivePort"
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

        def mouse_move(x, y):
            call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x, "y": y})

        def mouse_click(x, y):
            call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x, "y": y})
            time.sleep(0.08)
            call("Input.dispatchMouseEvent", {"type": "mousePressed", "x": x, "y": y, "button": "left", "clickCount": 1})
            time.sleep(0.05)
            call("Input.dispatchMouseEvent", {"type": "mouseReleased", "x": x, "y": y, "button": "left", "clickCount": 1})

        def key_down(key, code):
            call("Input.dispatchKeyEvent", {"type": "keyDown", "key": key, "code": code, "windowsVirtualKeyCode": ord(key.upper()) if len(key) == 1 else 0})

        def key_up(key, code):
            call("Input.dispatchKeyEvent", {"type": "keyUp", "key": key, "code": code, "windowsVirtualKeyCode": ord(key.upper()) if len(key) == 1 else 0})

        call("Page.enable")
        call("Runtime.enable")
        call("Emulation.setDeviceMetricsOverride", {"width": 1920, "height": 1080, "deviceScaleFactor": 1, "mobile": False})
        call("Page.navigate", {"url": URL})

        wait(lambda: ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=30)
        time.sleep(1.0)
        st0 = state()
        print("BOOT_STATE:", st0["ready"], "bootMs=", st0["bootMs"], "mode=", st0["mode"], flush=True)
        shot("gate2-h01-overview")

        # 1. 验证桌面按住拖动不再旋转视角（Overview 鼠标自由移动环绕，且按住左键拖拽不会比普通移动产生额外拖拽）
        mouse_move(1100, 540)
        time.sleep(0.45)
        st_free = state()
        report["checks"]["overview_free_move_dir"] = st_free["direction"]

        # 2. 验证 P0：Overview 按 W 立即自动切入第一人称 Explore 且保留首键位移！
        key_down("w", "KeyW")
        time.sleep(0.9)
        key_up("w", "KeyW")
        time.sleep(0.25)
        st_ov_wasd = state()
        report["checks"]["overview_wasd_mode"] = st_ov_wasd["mode"]
        report["checks"]["overview_wasd_pos"] = st_ov_wasd["camera"]
        assert st_ov_wasd["mode"] == "explore", f"Overview WASD 未切入 Explore: {st_ov_wasd['mode']}"

        # 3. 验证 P0：Explore 中滚轮就近平滑切回 Guided（不回跳起点，连续衔接！）
        pos_before_wheel = st_ov_wasd["camera"]
        call("Input.dispatchMouseEvent", {"type": "mouseWheel", "x": 960, "y": 540, "deltaX": 0, "deltaY": 160})
        wait(lambda: state()["mode"] == "guided" and not state()["transitioning"], timeout=6)
        time.sleep(0.3)
        st_after_wheel = state()
        report["checks"]["explore_wheel_to_guided"] = {
            "mode": st_after_wheel["mode"],
            "fromZ": round(pos_before_wheel[2], 2),
            "toZ": round(st_after_wheel["camera"][2], 2),
        }
        assert abs(st_after_wheel["camera"][2] - pos_before_wheel[2]) < 3.5, "滚轮切回 Guided 发生异常位置跳变！"
        shot("gate2-h02-corridor")

        # 4. 验证 P0：Guided Corridor 按 W 原位立刻切入 Explore 并首键位移！
        z_before_corridor_w = st_after_wheel["camera"][2]
        key_down("w", "KeyW")
        time.sleep(0.55)
        key_up("w", "KeyW")
        time.sleep(0.15)
        st_cor_w = state()
        dz_cor = z_before_corridor_w - st_cor_w["camera"][2]
        report["checks"]["corridor_wasd_first_key"] = {"mode": st_cor_w["mode"], "dz": round(dz_cor, 3)}
        assert st_cor_w["mode"] == "explore" and dz_cor > 0.25, f"Corridor WASD 首键未生效位移: {dz_cor}"

        # 5. 进入 Garden 主展场（Guided Room），拍摄真实浏览器截图 + 纯净同机位截图
        ev("__rizetQA.setNavMode('guided', false); __rizetQA.enterRoom('courtyard', { enterExploreAfter: false })")
        wait(lambda: state()["mode"] == "room" and state()["room"] == "courtyard" and not state()["transitioning"], timeout=8)
        time.sleep(0.6)
        st_garden = state()
        garden_exhibits = [x for x in st_garden["activeExhibits"] if x in (
            "actape", "snug", "ai-workflow-delivery",
            "thought-01", "thought-02", "thought-03", "thought-04", "thought-05", "thought-06"
        )]
        report["checks"]["garden_exhibits_loaded"] = sorted(garden_exhibits)
        assert len(garden_exhibits) == 9, f"Garden 9 展品未全加载: {garden_exhibits}"
        shot("gate2-h03-webgl-ui")

        # 同机位拍摄（隐藏 UI，100% 锁定 CAM_H03_MAIN，与 Blender 离线渲染对照）
        ev("""(() => {
          document.querySelectorAll('.topbar, .room-bar, .island, .guide-banner, .explore-gate').forEach(e => e.style.visibility = 'hidden');
          __rizetQA.setInspectionCamera([2.88, 1.56, -14.50], [3.35, 1.48, -18.80], 56, false);
        })()""")
        time.sleep(0.3)
        shot("gate2-h03-webgl-clean")
        ev("""(() => {
          document.querySelectorAll('.topbar, .room-bar, .island, .guide-banner, .explore-gate').forEach(e => e.style.visibility = '');
          __rizetQA.releaseInspectionCamera();
        })()""")
        time.sleep(0.25)

        # 生成质量关卡 2 同机位三图对照图
        make_threeway_compare(
            ROOT / "docs" / "design-v24" / "H03-garden-eyelevel.png",
            ROOT / "scenes" / "courtyard" / "courtyard-v24-offline.png",
            OUT / "gate2-h03-webgl-clean.png",
            OUT / "gate2-h03-threeway-compare.png",
        )

        # 6. 验证 Garden 展品悬停唤醒 + 点击一次直达阅读器（含 3D→DOM 共享过渡）+ 连续翻阅全部 9 项 + 关闭精准原位恢复！
        pre_cam = state()["camera"]
        pt_actape = ev("__rizetQA.projectExhibit('garden-actape')")
        assert pt_actape is not None, "Garden Actape 展品未在视野内投影！"
        mouse_move(pt_actape["x"], pt_actape["y"])
        time.sleep(0.38)
        st_hover = state()
        report["checks"]["hover_actape"] = {"hovered": st_hover["hoveredExhibit"], "tagOpen": st_hover["hoverPreviewOpen"]}
        shot("gate2-hover-actape")

        mouse_click(pt_actape["x"], pt_actape["y"])
        wait(lambda: state()["reading"] and state()["activeReaderContentId"] == "actape", timeout=6)
        time.sleep(0.45)
        st_r1 = state()
        report["checks"]["reader_open_actape"] = {
            "collection": st_r1["activeCollectionId"],
            "content": st_r1["activeReaderContentId"],
            "layout": st_r1["readerLayoutMode"],
            "prevDisabled": st_r1["readerPrevDisabled"],
            "nextTitle": st_r1["readerNextTitle"],
        }
        assert st_r1["activeCollectionId"] == "courtyard", f"集合错误: {st_r1['activeCollectionId']}"
        assert st_r1["readerPrevDisabled"] is True, "首篇上一篇按钮应置灰禁用！"
        shot("gate2-reader-actape")

        # 连续点击“下一篇”走完 Garden 全部 9 项，验证末篇停止不循环！
        visited = [st_r1["activeReaderContentId"]]
        for _ in range(8):
            ev("document.getElementById('readerNextBtn').click()")
            time.sleep(0.28)
            visited.append(state()["activeReaderContentId"])
        st_last = state()
        report["checks"]["garden_continuous_9"] = {
            "visitedCount": len(visited),
            "visited": visited,
            "lastNextDisabled": st_last["readerNextDisabled"],
        }
        assert len(visited) == 9 and len(set(visited)) == 9, f"未能连续走完 9 项: {visited}"
        assert st_last["readerNextDisabled"] is True, "末篇下一篇按钮应置灰禁用！"

        # 测试目录折叠按钮 & D1/D3 布局切换按钮
        ev("document.getElementById('readerLayoutToggle').click()")
        time.sleep(0.25)
        st_d1 = state()
        shot("gate2-reader-d1-side")
        ev("document.getElementById('readerTocToggle').click()")
        time.sleep(0.2)
        st_toc = state()
        report["checks"]["reader_controls"] = {"layoutSwitchedTo": st_d1["readerLayoutMode"], "tocToggled": st_toc["readerTocCollapsed"]}

        # 显式关闭阅读器，验证空间位置精准原位恢复（而非停留在第 9 篇）！
        ev("document.getElementById('readerClose').click()")
        wait(lambda: not state()["reading"], timeout=5)
        time.sleep(0.45)
        st_restored = state()
        restore_err = dist3(pre_cam, st_restored["camera"])
        report["checks"]["reader_close_restore"] = {
            "mode": st_restored["mode"],
            "room": st_restored["room"],
            "distErr": round(restore_err, 4),
        }
        assert st_restored["mode"] == "room" and st_restored["room"] == "courtyard" and restore_err < 0.05, f"原位恢复误差过大: {restore_err}"

        # 7. 验证 Garden 房间内按 WASD 自动切入 Explore + 滚轮就近平滑切回 Guided
        key_down("d", "KeyD")
        time.sleep(0.5)
        key_up("d", "KeyD")
        time.sleep(0.15)
        st_room_wasd = state()
        assert st_room_wasd["mode"] == "explore", f"Room 内 WASD 未切入 Explore: {st_room_wasd['mode']}"
        call("Input.dispatchMouseEvent", {"type": "mouseWheel", "x": 960, "y": 540, "deltaX": 0, "deltaY": -160})
        wait(lambda: state()["mode"] == "room" and not state()["transitioning"], timeout=6)
        st_room_back = state()
        report["checks"]["garden_wasd_and_wheel_back"] = {"wasdMode": st_room_wasd["mode"], "wheelBackMode": st_room_back["mode"], "room": st_room_back["room"]}

        report["ok"] = len(errors) == 0
        (OUT / "gate2-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print("GATE2_REPORT:", json.dumps(report, ensure_ascii=False), flush=True)
        assert len(errors) == 0, f"发现 Console/Runtime 错误: {errors}"
    finally:
        try:
            proc.terminate()
            proc.wait(timeout=4)
        except Exception:
            pass
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == "__main__":
    main()
