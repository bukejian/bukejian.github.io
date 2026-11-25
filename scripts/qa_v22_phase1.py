"""Phase 1 首页构图、建筑长引线零交叉、双模式切换与多视口（1440x900 / 1280x800 / 390x844）真机验收脚本。"""
import time
import json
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
OUT = ROOT / "qa" / "v22-phase1"
OUT.mkdir(parents=True, exist_ok=True)
import os
os.chdir(ROOT)


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    server = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]

    tmp_root = ROOT.parent / "_temp" / "rizet_v22_p1"
    tmp_root.mkdir(parents=True, exist_ok=True)
    profile = tempfile.mkdtemp(prefix="p1-", dir=tmp_root)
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

        def shot(name):
            data = call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
            (OUT / f"{name}.png").write_bytes(base64.b64decode(data))
            print("SHOT", name, flush=True)

        call("Page.enable")
        call("Runtime.enable")
        call("Emulation.setDeviceMetricsOverride", {"width": 1440, "height": 900, "deviceScaleFactor": 1, "mobile": False})
        call("Page.navigate", {"url": f"http://127.0.0.1:{port}/index.html"})
        for _ in range(120):
            if ev("!!window.__rizetQA && __rizetQA.state().ready"):
                break
            time.sleep(0.2)
        time.sleep(0.9)

        # 1. 1440x900 默认首页 + 长引线数学体检 + 灵动岛全景隐藏检验
        audit = ev("__rizetQA.calloutsAudit()")
        isl_hidden = ev("document.querySelector('#island').hidden")
        top_dup = ev("document.querySelectorAll('header [data-room], header .top-nav').length")
        print("P1_1440_AUDIT:", audit, "ISLAND_HIDDEN_ON_OVERVIEW:", isl_hidden, "TOP_DUP:", top_dup, flush=True)
        assert audit["count"] == 5 and audit["textOverlaps"] == 0 and audit["heroOverlaps"] == 0 and audit["lineCrossings"] == 0, audit
        assert isl_hidden is True and top_dup == 0
        shot("01-home-1440")

        # 2. 悬停 02 / WORK 建筑长引线，验证赤陶红高亮、副标展示与对应房间剖面点亮
        wk_pt = ev("(() => { const r = document.querySelector('.arch-callout[data-room=work]').getBoundingClientRect(); return [r.x+r.width/2, r.y+r.height/2]; })()")
        call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": wk_pt[0], "y": wk_pt[1]})
        time.sleep(0.35)
        shot("02-home-callout-hover")
        call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": 100, "y": 100})

        # 3. 切换 Guided -> Explore 验证主按钮文案联动，再切回 Guided 并拖动环绕建筑
        ev("document.querySelector('#modeExplore').click()")
        time.sleep(0.2)
        assert ev("document.querySelector('#heroPrimaryAction').textContent.trim()") == "开始探索"
        ev("document.querySelector('#modeGuided').click()")
        time.sleep(0.2)
        assert ev("document.querySelector('#heroPrimaryAction').textContent.trim()") == "进入长廊"

        ev("__rizetQA.setOrbit(1.65, 0.48)")
        time.sleep(0.45)
        audit_orb = ev("__rizetQA.calloutsAudit()")
        print("P1_ORBITED_AUDIT:", audit_orb, flush=True)
        shot("03-home-orbited-1440")

        # 4. 1280x800 笔记本标准视口验收
        ev("__rizetQA.setOrbit(0.62, 0.50)")
        call("Emulation.setDeviceMetricsOverride", {"width": 1280, "height": 800, "deviceScaleFactor": 1, "mobile": False})
        time.sleep(0.5)
        audit_1280 = ev("__rizetQA.calloutsAudit()")
        print("P1_1280_AUDIT:", audit_1280, flush=True)
        shot("04-home-1280")

        # 5. 390x844 移动端首页验收
        call("Emulation.setDeviceMetricsOverride", {"width": 390, "height": 844, "deviceScaleFactor": 1, "mobile": True})
        time.sleep(0.55)
        shot("05-home-mobile-390")

        print("P1_ERRORS:", len(errors), errors[:3], flush=True)
        assert len(errors) == 0, errors
        print("P1_ALL_PASSED", flush=True)
    finally:
        proc.terminate()
        server.shutdown()
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == "__main__":
    main()
