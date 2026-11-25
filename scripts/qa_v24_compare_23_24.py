"""Spatial Experience 2.3 (http://127.0.0.1:8770/) vs 2.4 (http://127.0.0.1:8774/) 同机位升级前后高清对照图生成器。
严格从两套并存运行的本地真实预览服务实拍 WebGL 画面，严禁合成伪造。
"""
import time
import json
import base64
import shutil
import tempfile
import subprocess
import urllib.request
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import websocket

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "qa" / "v24" / "before-after"
OUT.mkdir(parents=True, exist_ok=True)


def capture_version(url: str, tag: str, out_dir: Path):
    tmp_root = ROOT.parent / "_temp" / f"rizet_cmp_{tag}"
    tmp_root.mkdir(parents=True, exist_ok=True)
    profile = tempfile.mkdtemp(prefix=f"{tag}-", dir=tmp_root)
    chrome = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
    proc = subprocess.Popen(
        [
            chrome, "--headless=new", "--remote-debugging-port=0", "--remote-allow-origins=*",
            "--user-data-dir=" + profile, "--no-first-run", "--use-angle=d3d11", "--window-size=1920,1080", "about:blank",
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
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
                if m.get("id") == cid:
                    return m.get("result", {})

        def ev(expr):
            r = call("Runtime.evaluate", {"expression": expr, "returnByValue": True, "awaitPromise": True})
            if r.get("exceptionDetails"):
                raise RuntimeError(r["exceptionDetails"])
            return r.get("result", {}).get("value")

        def state():
            return ev("__rizetQA.state()")

        def wait(fn, timeout=25):
            end = time.monotonic() + timeout
            while time.monotonic() < end:
                if fn():
                    return
                time.sleep(0.1)
            raise AssertionError(f"TIMEOUT {tag}: {state()}")

        def shot(name: str):
            data = call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
            p = out_dir / f"{tag}-{name}.png"
            p.write_bytes(base64.b64decode(data))
            return p

        call("Page.enable")
        call("Runtime.enable")
        call("Emulation.setDeviceMetricsOverride", {"width": 1920, "height": 1080, "deviceScaleFactor": 1, "mobile": False})
        call("Page.navigate", {"url": url})
        wait(lambda: ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=30)
        time.sleep(0.9)

        # 1. Overview
        shot("01-overview")

        # 2. Corridor
        ev("__rizetQA.setGuidedZ(-6.0)")
        time.sleep(0.45)
        shot("02-corridor")

        # 3–7. 五房间
        for idx, rid in [("03-garden", "courtyard"), ("04-lab", "lab"), ("05-work", "work"), ("06-notes", "notes"), ("07-about", "about")]:
            ev(f"__rizetQA.setNavMode('guided', false); __rizetQA.enterRoom('{rid}', {{ enterExploreAfter: false }})")
            wait(lambda: state()["mode"] == "room" and state()["room"] == rid and not state()["transitioning"], timeout=9)
            time.sleep(0.55)
            shot(idx)

        # 8. Reader (打开 Actape)
        ev("__rizetQA.openReader({ contentId: 'actape' })")
        wait(lambda: state()["reading"], timeout=6)
        time.sleep(0.45)
        shot("08-reader")
        print(f"CAPTURED_ALL_8: {tag} ({url})", flush=True)
    finally:
        try:
            proc.terminate()
            proc.wait(timeout=4)
        except Exception:
            pass
        shutil.rmtree(profile, ignore_errors=True)


def stitch_pairs(out_dir: Path):
    shots = [
        ("01-overview", "01 · Overview 建筑全景模型（左 2.3 · 8770 ｜ 右 2.4 · 8774）"),
        ("02-corridor", "02 · Corridor 无限长廊透视与顶栏对比度（左 2.3 ｜ 右 2.4）"),
        ("03-garden",   "03 · Garden 主展场庭院升级（左 2.3 旧庭院 ｜ 右 2.4 主展场 9 展品）"),
        ("04-lab",      "04 · Lab 实验工坊升级（左 2.3 ｜ 右 2.4 三实验双屏 + 边界沙盒图版）"),
        ("05-work",     "05 · Work 项目空间升级（左 2.3 双画框 ｜ 右 2.4 方案 A 三联过程档案室）"),
        ("06-notes",    "06 · Notes 产品笔记升级（左 2.3 密排书脊 ｜ 右 2.4 植物灰绿 6 本独立杂志墙）"),
        ("07-about",    "07 · About 关于我升级（左 2.3 旧半身像 ｜ 右 2.4 A3 三段版画 + 细腿边柜 + 现代双环雕）"),
        ("08-reader",   "08 · 统一内容阅读系统升级（左 2.3 ｜ 右 2.4 可折目录 + 封面头图 + 底部连续翻篇栏）"),
    ]
    W, H = 960, 540
    PAD = 20
    HEADER = 48
    CAP = 36
    try:
        f_title = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 22)
        f_sub = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 17)
    except Exception:
        f_title = f_sub = ImageFont.load_default()

    # 1. 每项单独输出左右双图对照
    pair_imgs = []
    for key, title in shots:
        p23 = out_dir / f"v23-{key}.png"
        p24 = out_dir / f"v24-{key}.png"
        canvas = Image.new("RGB", (W * 2 + PAD * 3, HEADER + H + CAP + PAD), (242, 240, 235))
        draw = ImageDraw.Draw(canvas)
        draw.text((PAD, 12), title, fill=(32, 35, 33), font=f_title)
        for i, (p, lbl) in enumerate([(p23, "Spatial Experience 2.3（只读基线 · 8770）"), (p24, "Spatial Experience 2.4（本次升级 · 8774）")]):
            x0 = PAD + i * (W + PAD)
            y0 = HEADER
            im = Image.open(p).convert("RGB").resize((W, H), Image.LANCZOS)
            canvas.paste(im, (x0, y0))
            draw.rectangle([x0, y0, x0 + W - 1, y0 + H - 1], outline=(172, 139, 92), width=2)
            draw.text((x0 + 4, y0 + H + 8), lbl, fill=(32, 35, 33), font=f_sub)
        out_pair = out_dir / f"compare-23-vs-24-{key}.png"
        canvas.save(out_pair)
        pair_imgs.append(canvas)

    # 2. 拼合一张总览长图便于一眼审阅全站 8 大场景升级前后变化！
    cw = pair_imgs[0].width
    ch = sum(im.height for im in pair_imgs) + PAD * (len(pair_imgs) - 1)
    sheet = Image.new("RGB", (cw, ch), (242, 240, 235))
    y_cur = 0
    for im in pair_imgs:
        sheet.paste(im, (0, y_cur))
        y_cur += im.height + PAD
    sheet_path = ROOT / "qa" / "v24" / "compare-v23-vs-v24-master-sheet.png"
    sheet.save(sheet_path)
    print(f"MASTER_BEFORE_AFTER_SAVED: {sheet_path}", flush=True)


def main():
    capture_version("http://127.0.0.1:8770/", "v23", OUT)
    capture_version("http://127.0.0.1:8774/", "v24", OUT)
    stitch_pairs(OUT)


if __name__ == "__main__":
    main()
