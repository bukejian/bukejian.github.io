"""利用真实无屋顶 3D 建筑场景，为 5 个正式空间拍摄高精度局部三维轴测剖面图（供 Spaces 地图 C 方案使用）。"""
import time
import json
import base64
import shutil
import tempfile
import subprocess
import urllib.request
from pathlib import Path
import websocket

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "spaces"
OUT.mkdir(parents=True, exist_ok=True)

# 针对 5 个真实三维房间精确调校的 3/4 无屋顶局部三维剖面机位 [camPos, lookTarget, fov]
CUTAWAYS = {
    "lab":       ([2.4, 8.2, 1.4],    [-4.8, 0.9, -4.1],  36),
    "work":      ([2.4, 8.2, -4.6],   [-4.8, 1.0, -10.0], 36),
    "courtyard": ([12.6, 8.8, -8.8],  [4.6, 0.9, -16.2],  36),
    "notes":     ([2.4, 8.2, -16.6],  [-4.8, 1.0, -22.0], 36),
    "about":     ([2.4, 8.2, -22.6],  [-4.8, 1.0, -28.0], 36),
}


def main():
    tmp_root = ROOT.parent / "_temp" / "rizet_cutaways"
    tmp_root.mkdir(parents=True, exist_ok=True)
    profile = tempfile.mkdtemp(prefix="cut-", dir=tmp_root)
    chrome = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

    proc = subprocess.Popen(
        [
            chrome, "--headless=new", "--remote-debugging-port=0", "--remote-allow-origins=*",
            "--user-data-dir=" + profile, "--no-first-run", "--use-angle=d3d11", "--window-size=800,600", "about:blank",
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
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

        call("Page.enable")
        call("Runtime.enable")
        call("Emulation.setDeviceMetricsOverride", {"width": 800, "height": 600, "deviceScaleFactor": 1, "mobile": False})
        call("Page.navigate", {"url": "http://127.0.0.1:8774/"})

        end = time.monotonic() + 30
        while time.monotonic() < end:
            if ev("Boolean(window.__rizetQA && __rizetQA.state().ready)"):
                break
            time.sleep(0.15)
        time.sleep(0.4)

        # 隐藏全部 DOM 浮层，只留纯净 3D 建筑无屋顶剖面画布
        ev("""(() => {
          for (const el of document.querySelectorAll('body > *:not(#view)')) {
            el.style.display = 'none';
          }
        })()""")

        for rid, (cp, lk, fov) in CUTAWAYS.items():
            ev(f"__rizetQA.setCustomCutawayView({json.dumps(cp)}, {json.dumps(lk)}, {fov})")
            time.sleep(0.25)
            data = call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
            out_path = OUT / f"cutaway-{rid}.png"
            out_path.write_bytes(base64.b64decode(data))
            print(f"CUTAWAY OK {out_path.name} ({out_path.stat().st_size // 1024} KB)", flush=True)
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
        shutil.rmtree(tmp_root, ignore_errors=True)


if __name__ == "__main__":
    main()
