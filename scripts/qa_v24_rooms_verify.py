"""Spatial Experience 2.4 — 单室或多室真机验收脚本：拍摄 WebGL 同机位截图并与 Blender 离线渲染拼合左右对照图。
用法：python scripts/qa_v24_rooms_verify.py [lab|notes|about|work|all]
"""
import sys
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
OUT = ROOT / "qa" / "v24"
OUT.mkdir(parents=True, exist_ok=True)
URL = "http://127.0.0.1:8774/"

ROOM_META = {
    "lab": {
        "title": "S3 Lab · 实验工坊（同机位 Blender Cycles vs WebGL 实机渲染对照）",
        "offline": ROOT / "scenes" / "lab" / "lab-v24-offline.png",
        "cam": ([-2.62, 1.44, -3.72], [-6.35, 1.24, -4.18], 56),
        "expect_exhibits": ["guided-reading", "expression-mirror", "workflow-sandbox"],
        "click_id": "guided-reading",
    },
    "notes": {
        "title": "R3 Notes · 产品笔记 6 本独立杂志书架（Blender Cycles vs WebGL 对照）",
        "offline": ROOT / "scenes" / "notes" / "notes-v24-offline.png",
        "cam": ([-2.68, 1.54, -22.25], [-6.75, 1.46, -21.95], 56),
        "expect_exhibits": [
            "essay-chat-to-workbench", "essay-agent-trust",
            "note-readwise-breakdown", "note-granola-review",
            "note-cursor-workflow", "research-vibe-coding",
        ],
        "click_id": "note-cursor-workflow",
    },
    "about": {
        "title": "A3 About · 陶土红人文个人品牌展室（Blender Cycles vs WebGL 对照）",
        "offline": ROOT / "scenes" / "about" / "about-v24-offline.png",
        "cam": ([-2.65, 1.52, -28.0], [-6.85, 1.50, -28.0], 56),
        "expect_exhibits": ["about-archive", "about-timeline", "about-craft", "about-contact"],
        "click_id": "about-contact",
    },
    "work": {
        "title": "Work 方案 A · 产品制作过程与项目档案室（Blender Cycles vs WebGL 对照）",
        "offline": ROOT / "scenes" / "work" / "work-v24-offline.png",
        "cam": ([-2.68, 1.56, -10.0], [-6.90, 1.52, -10.0], 56),
        "expect_exhibits": ["actape", "snug", "ai-workflow-delivery"],
        "click_id": "actape",
    },
}


def make_pair_compare(title: str, blender_p: Path, webgl_p: Path, out_p: Path):
    W, H = 960, 540
    PAD = 24
    HEADER = 52
    CAP = 40
    canvas = Image.new("RGB", (W * 2 + PAD * 3, HEADER + H + CAP + PAD * 2), (242, 240, 235))
    draw = ImageDraw.Draw(canvas)
    try:
        f_title = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 22)
        f_sub = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 17)
    except Exception:
        f_title = f_sub = ImageFont.load_default()
    draw.text((PAD, 14), title, fill=(32, 35, 33), font=f_title)
    for i, (p, cap) in enumerate([
        (blender_p, f"1. Blender 5.2 Cycles OptiX 离线渲染（{blender_p.name}）"),
        (webgl_p, "2. WebGL 实时浏览器同机位渲染（Chrome D3D11 · 8774）"),
    ]):
        x0 = PAD + i * (W + PAD)
        y0 = HEADER + PAD // 2
        im = Image.open(p).convert("RGB").resize((W, H), Image.LANCZOS)
        canvas.paste(im, (x0, y0))
        draw.rectangle([x0, y0, x0 + W - 1, y0 + H - 1], outline=(172, 139, 92), width=2)
        draw.text((x0 + 4, y0 + H + 8), cap, fill=(32, 35, 33), font=f_sub)
    canvas.save(out_p)
    print(f"PAIR_COMPARE_OK: {out_p.name}", flush=True)


def main():
    targets = sys.argv[1:] if len(sys.argv) > 1 else ["all"]
    if "all" in targets:
        targets = ["lab", "notes", "about", "work"]

    tmp_root = ROOT.parent / "_temp" / "rizet_v24_rooms"
    tmp_root.mkdir(parents=True, exist_ok=True)
    profile = tempfile.mkdtemp(prefix="rm-", dir=tmp_root)
    chrome = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
    proc = subprocess.Popen(
        [
            chrome, "--headless=new", "--remote-debugging-port=0", "--remote-allow-origins=*",
            "--user-data-dir=" + profile, "--no-first-run", "--use-angle=d3d11", "--window-size=1920,1080", "about:blank",
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    errors = []
    res = {}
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

        def shot(path: Path):
            data = call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
            path.write_bytes(base64.b64decode(data))

        call("Page.enable")
        call("Runtime.enable")
        call("Emulation.setDeviceMetricsOverride", {"width": 1920, "height": 1080, "deviceScaleFactor": 1, "mobile": False})
        call("Page.navigate", {"url": URL})
        wait(lambda: ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=30)
        time.sleep(0.7)

        for rid in targets:
            meta = ROOM_META[rid]
            ev(f"__rizetQA.setNavMode('guided', false); __rizetQA.enterRoom('{rid}', {{ enterExploreAfter: false }})")
            wait(lambda: state()["mode"] == "room" and state()["room"] == rid and not state()["transitioning"], timeout=8)
            time.sleep(0.55)
            st = state()
            missing = [x for x in meta["expect_exhibits"] if x not in st["activeExhibits"]]
            shot(OUT / f"room-{rid}-webgl-ui.png")

            # 同机位纯净 WebGL 截图对比 Blender 离线渲染
            cp, ct, fov = meta["cam"]
            ev(f"""(() => {{
              document.querySelectorAll('.topbar, .room-bar, .island, .guide-banner, .explore-gate').forEach(e => e.style.visibility = 'hidden');
              __rizetQA.setInspectionCamera({json.dumps(cp)}, {json.dumps(ct)}, {fov}, false);
            }})()""")
            time.sleep(0.28)
            clean_p = OUT / f"room-{rid}-webgl-clean.png"
            shot(clean_p)
            ev("""(() => {
              document.querySelectorAll('.topbar, .room-bar, .island, .guide-banner, .explore-gate').forEach(e => e.style.visibility = '');
              __rizetQA.releaseInspectionCamera();
            })()""")
            time.sleep(0.2)

            if meta["offline"].exists():
                make_pair_compare(meta["title"], meta["offline"], clean_p, OUT / f"compare-{rid}-blender-vs-webgl.png")

            # 点击该室核心展品验证直达统一阅读器与关闭恢复
            cid = meta["click_id"]
            ev(f"__rizetQA.openObjectDetail('{cid}')")
            wait(lambda: state()["reading"], timeout=6)
            time.sleep(0.3)
            st_r = state()
            ev("document.getElementById('readerClose').click()")
            wait(lambda: not state()["reading"], timeout=5)
            time.sleep(0.25)

            res[rid] = {
                "missingExhibits": missing,
                "clicked": cid,
                "readerCollection": st_r["activeCollectionId"],
                "readerContent": st_r["activeReaderContentId"],
                "readerLayout": st_r["readerLayoutMode"],
            }
            assert not missing, f"{rid} 缺少展品: {missing}"

        print("ROOMS_VERIFY_OK:", json.dumps({"results": res, "errors": errors}, ensure_ascii=False), flush=True)
        assert len(errors) == 0, f"Console/Runtime errors: {errors}"
    finally:
        try:
            proc.terminate()
            proc.wait(timeout=4)
        except Exception:
            pass
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == "__main__":
    main()
