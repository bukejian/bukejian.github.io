"""Spatial Experience 2.5 Phase 3 — P0 真实 Explore 全动线通行验收脚本。
严格实测：Garden 门洞动态开门穿行 -> 1.35m 展架开口 -> 南北主步道（Work/Notes 过渡带）-> 横向连接带东缘 -> 反向全路线返回 -> 30m 周期复用 -> 水景清零核查。
"""
import time
import json
import math
import base64
import shutil
import tempfile
import subprocess
import urllib.request
from pathlib import Path
import websocket

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "qa" / "v25" / "p0"
OUT.mkdir(parents=True, exist_ok=True)
URL = "http://127.0.0.1:8775/"
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


def main():
    tmp_root = ROOT.parent / "_temp" / "rizet_v25_p0"
    tmp_root.mkdir(parents=True, exist_ok=True)
    profile = tempfile.mkdtemp(prefix="p0-", dir=tmp_root)
    proc = subprocess.Popen(
        [
            CHROME, "--headless=new", "--remote-debugging-port=0", "--remote-allow-origins=*",
            "--user-data-dir=" + profile, "--no-first-run", "--use-angle=d3d11",
            "--window-size=1600,900", "about:blank",
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    errors = []
    report = {"steps": [], "checks": {}, "errors": errors}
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

        def wait(fn, timeout=25):
            end = time.monotonic() + timeout
            while time.monotonic() < end:
                if fn():
                    return
                time.sleep(0.1)
            raise AssertionError(f"WAIT_TIMEOUT: {state()}")

        def shot(name):
            data = call("Page.captureScreenshot", {"format": "png", "captureBeyondViewport": False})["data"]
            (OUT / f"{name}.png").write_bytes(base64.b64decode(data))

        def walk_to(tx, tz, label, max_sec=6.0, tol=0.45):
            """在真实 Explore 物理驱动下（面向目标按 W 行走），验证真实可行走性与无碰撞卡死！"""
            t0 = time.monotonic()
            min_dist = 999.0
            while time.monotonic() - t0 < max_sec:
                st = state()
                fx, fy, fz = st["explore"]["feetPos"]
                dx, dz = tx - fx, tz - fz
                d = math.hypot(dx, dz)
                min_dist = min(min_dist, d)
                if d <= tol:
                    ev("__rizetQA.exploreMoveKey('w', false)")
                    time.sleep(0.12)
                    st2 = state()
                    rec = {"label": label, "target": [tx, tz], "reached": [round(st2["explore"]["feetPos"][0], 3), round(st2["explore"]["feetPos"][2], 3)], "y": round(st2["explore"]["feetPos"][1], 3), "zone": st2["explore"]["zoneId"], "ok": True}
                    report["steps"].append(rec)
                    print("WALK_OK:", rec, flush=True)
                    return st2
                # 计算朝向目标的 yaw（Three.js forward = (-sin(yaw), -cos(yaw))）
                desired_yaw = math.atan2(-dx, -dz)
                cur_yaw = st["explore"]["yaw"]
                diff = (desired_yaw - cur_yaw + math.pi) % (2 * math.pi) - math.pi
                # exploreTurn(dx, 0) => targetYaw -= dx * 0.0022
                ev(f"__rizetQA.exploreTurn({(-diff / 0.0022):.2f}, 0); __rizetQA.exploreMoveKey('w', true)")
                time.sleep(0.08)
            ev("__rizetQA.exploreMoveKey('w', false)")
            st_fail = state()
            raise AssertionError(f"WALK_BLOCKED [{label}] target=({tx},{tz}) cur={st_fail['explore']['feetPos']} minDist={min_dist:.3f}")

        call("Page.enable")
        call("Runtime.enable")
        call("Emulation.setDeviceMetricsOverride", {"width": 1600, "height": 900, "deviceScaleFactor": 1, "mobile": False})
        call("Page.navigate", {"url": URL})
        wait(lambda: ev("Boolean(window.__rizetQA && window.__rizetQA.state().ready)"), timeout=30)
        time.sleep(0.7)

        # 验证 corridor manifest 无 water 字段、water.glb 不存在
        cor_man = json.loads((ROOT / "scenes" / "corridor" / "manifest.json").read_text(encoding="utf-8"))
        assert "water" not in cor_man, "corridor manifest 仍含 water 字段！"
        assert not (ROOT / "scenes" / "corridor" / "water.glb").exists(), "water.glb 仍残留！"
        report["checks"]["manifestNoWater"] = True

        # 1. 从长廊 z=-15.82 进入 Explore 模式，面对 Garden 实体门（x=+2.16）
        ev("__rizetQA.setGuidedZ(-15.82)")
        time.sleep(0.3)
        ev("__rizetQA.setNavMode('explore', true)")
        wait(lambda: state()["mode"] == "explore", timeout=6)
        time.sleep(0.6)  # 等待 Garden 实体门感应开启 >= 32°

        # 正向全路线：长廊 -> 穿 Garden 门洞 -> 1.35m 展架开口 -> 南北主步道中心 -> 南行 Work 过渡带 -> 返回中央 -> 北行 Notes 过渡带 -> 返回中央 -> 东行至开放东缘
        walk_to(3.10, -15.82, "01_穿Garden门洞进平台")
        walk_to(5.52, -15.82, "02_穿1.35m展架开口入南北主步道")
        shot("p0-01-through-opening")
        walk_to(5.52, -9.60, "03_沿主步道南行至Work过渡带")
        shot("p0-02-work-transition")
        walk_to(5.52, -15.82, "04_返回Garden主步道中央")
        walk_to(5.52, -21.40, "05_沿主步道北行至Notes过渡带")
        shot("p0-03-notes-transition")
        walk_to(5.52, -15.82, "06_返回Garden主步道中央")
        walk_to(8.55, -15.82, "07_沿横向连接带东行至开放东缘")
        shot("p0-04-east-edge")

        # 反向全路线：东缘 -> 中央 -> Notes -> 中央 -> Work -> 中央 -> 穿1.35m展架开口 -> 穿Garden门洞回长廊！
        walk_to(5.52, -15.82, "08_反向回主步道中央")
        walk_to(5.52, -21.20, "09_反向北行Notes过渡带")
        walk_to(5.52, -15.82, "10_反向回中央")
        walk_to(5.52, -9.80, "11_反向南行Work过渡带")
        walk_to(5.52, -15.82, "12_反向回中央")
        walk_to(3.10, -15.82, "13_反向穿1.35m展架开口回平台")
        walk_to(0.00, -15.82, "14_反向穿Garden门洞回长廊")

        # 验证 30m 周期复用段（z = -45.82）同样无旧水池阻挡、顺利穿行！
        ev("__rizetQA.setGuidedZ(-45.82)")
        time.sleep(0.35)
        ev("__rizetQA.setNavMode('explore', true)")
        wait(lambda: state()["mode"] == "explore", timeout=6)
        time.sleep(0.6)
        walk_to(3.10, -45.82, "15_30m周期段穿门")
        walk_to(6.80, -45.82, "16_30m周期段穿1.35m开口进原水池中心")

        # 拍摄 P0 WebGL H03_MAIN 与 H03_SOUTH 实机初检图
        ev("__rizetQA.setGuidedZ(-15.82)")
        time.sleep(0.25)
        ev("__rizetQA.enterRoom('courtyard', { enterExploreAfter: false })")
        wait(lambda: state()["mode"] == "room" and state()["room"] == "courtyard" and not state()["transitioning"], timeout=8)
        time.sleep(0.4)
        shot("p0-h03-main-webgl")
        ev("__rizetQA.setInspectionCamera([3.10, 1.56, -17.60], [3.15, 1.44, -13.20], 56, false)")
        time.sleep(0.3)
        shot("p0-h03-south-webgl")
        ev("__rizetQA.releaseInspectionCamera()")

        report["ok"] = len(errors) == 0
        (OUT / "p0-walk-report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print("P0_WALK_ALL_PASS:", json.dumps({"steps": len(report["steps"]), "errors": len(errors)}), flush=True)
        assert report["ok"], f"P0 存在错误: {errors}"
    finally:
        try:
            proc.terminate()
            proc.wait(timeout=4)
        except Exception:
            pass
        shutil.rmtree(profile, ignore_errors=True)


if __name__ == "__main__":
    main()
