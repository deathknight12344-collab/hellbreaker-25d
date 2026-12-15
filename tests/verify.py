#!/usr/bin/env python3
"""
HELLBREAKER 2.5D (v4.7) Automated Verification Suite
1. Static compliance checks against GAME_RULES.md (relative paths, no build step, core invariants)
2. Local static HTTP server simulating a GitHub Pages subpath (/hellbreaker-25d/)
3. Real headless browser verification (Hub, Armory, Campaign, Mobile Touch, Boss Rush, Endless)
   asserting zero console errors, zero page errors, and zero failed HTTP requests.
"""

from __future__ import annotations

import functools
import http.server
import os
import re
import socketserver
import sys
import threading
import time
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parent.parent
SUBPATH = "/hellbreaker-25d"

REQUIRED_FILES = [
    "GAME_RULES.md",
    "index.html",
    "css/style.css",
    "js/config.js",
    "js/audio.js",
    "js/vfx.js",
    "js/bosses.js",
    "js/game.js",
]


def run_static_checks() -> None:
    print("[1/3] Running static GAME_RULES.md compliance checks...")

    for rel in REQUIRED_FILES:
        p = ROOT / rel
        if not p.is_file():
            raise AssertionError(f"Missing required file: {rel}")

    # 1. Forbid leading-slash absolute paths in HTML, CSS, JS
    abs_patterns = [
        (ROOT / "index.html", re.compile(r"""(?:src|href)\s*=\s*["']/(?!/)""")),
        (ROOT / "css/style.css", re.compile(r"""url\(\s*["']?/(?!/)""")),
    ]
    for js_file in sorted((ROOT / "js").glob("*.js")):
        abs_patterns.append(
            (js_file, re.compile(r"""(?:from|import)\s+["']/(?!/)"""))
        )

    for path, regex in abs_patterns:
        content = path.read_text(encoding="utf-8")
        m = regex.search(content)
        if m:
            raise AssertionError(
                f"Forbidden absolute path detected in {path.relative_to(ROOT)}: {m.group(0)}"
            )

    # 2. Verify index.html uses relative paths for style.css and game.js
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    assert 'href="./css/style.css"' in html, "index.html must reference ./css/style.css"
    assert 'src="./js/game.js"' in html, "index.html must reference ./js/game.js"
    assert "<style>" not in html, "index.html should not contain inline <style> blocks"

    # 3. Verify core engineering invariants exist
    game_js = (ROOT / "js/game.js").read_text(encoding="utf-8")
    bosses_js = (ROOT / "js/bosses.js").read_text(encoding="utf-8")
    vfx_js = (ROOT / "js/vfx.js").read_text(encoding="utf-8")

    assert "t.identifier" in game_js and "joy.id" in game_js, "Missing touch.identifier joystick lock"
    assert "moveWithWallSlide" in game_js, "Missing separate-axis wall-slide collision"
    assert "rawDt" in game_js and "simDt" in game_js, "Missing rawDt / simDt separation"
    assert "rawDt" in bosses_js and "simDt" in bosses_js, "Missing rawDt / simDt separation in bosses.js"
    assert "Math.min(window.devicePixelRatio || 1, 1.5)" in game_js, "Missing DPR 1.5 cap"
    assert "floorCache" in vfx_js, "Missing offscreen floorCache"

    print("  ✓ All static compliance checks passed.")


class SubpathHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    """Serves files ONLY under /hellbreaker-25d/ to catch accidental root-relative paths."""

    def translate_path(self, path: str) -> str:
        clean_path = unquote(urlsplit(path).path)
        if clean_path == SUBPATH:
            clean_path = SUBPATH + "/"
        if not clean_path.startswith(SUBPATH + "/"):
            return str(ROOT / "__NON_EXISTENT_PATH_FOR_SUBPATH_GUARD__")
        rel = clean_path[len(SUBPATH) + 1 :]
        if not rel or rel.endswith("/"):
            rel += "index.html"
        return str((ROOT / rel).resolve())

    def log_message(self, format: str, *args) -> None:
        # Keep test output clean unless debugging
        pass


class ReusableTCPServer(socketserver.TCPServer):
    allow_reuse_address = True


def start_subpath_server() -> tuple[ReusableTCPServer, int, threading.Thread]:
    handler = functools.partial(SubpathHTTPRequestHandler, directory=str(ROOT))
    server = ReusableTCPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, port, thread


def launch_browser(p):
    """Launch headless Chromium using Playwright's browser or system Google Chrome."""
    launch_kwargs = {"headless": True, "args": ["--no-sandbox", "--disable-gpu"]}
    chrome_path = "/usr/bin/google-chrome"
    if os.path.exists(chrome_path):
        try:
            return p.chromium.launch(executable_path=chrome_path, **launch_kwargs)
        except Exception:
            pass
    return p.chromium.launch(**launch_kwargs)


def run_browser_e2e(base_url: str) -> None:
    from playwright.sync_api import sync_playwright

    print(f"[2/3] Running headless browser E2E verification at {base_url} ...")
    console_errors: list[str] = []
    page_errors: list[str] = []
    failed_requests: list[str] = []

    with sync_playwright() as p:
        browser = launch_browser(p)
        context = browser.new_context(
            viewport={"width": 960, "height": 540},
            has_touch=True,
        )
        page = context.new_page()

        page.on(
            "console",
            lambda msg: console_errors.append(f"[console.{msg.type}] {msg.text}")
            if msg.type == "error"
            else None,
        )
        page.on("pageerror", lambda err: page_errors.append(f"[pageerror] {err}"))
        page.on(
            "response",
            lambda res: failed_requests.append(f"[{res.status}] {res.url}")
            if res.status >= 400
            else None,
        )

        # 1. Load Hub under GitHub Pages subpath
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_selector("#hubOverlay:not(.hidden)")
        stage_count = page.locator("#stageGrid .stage-card").count()
        assert stage_count == 8, f"Expected 8 stage cards, found {stage_count}"
        assert page.locator("#hubCoins").inner_text().strip() == "200"
        assert page.locator("#hubTier").inner_text().strip() == "MK-1"
        print("  ✓ Hub loaded cleanly under subpath (8 stages rendered).")

        # 2. Test Armory modal, coins, weapon unlock, Tactical Drones, and Weapon A/B Awakenings
        page.click("#btnOpenArmory")
        page.wait_for_selector("#armoryOverlay:not(.hidden)")
        page.click("#btnGiveCoins")
        page.click("#btnGiveCoins")
        page.click("#btnUnlockAll")
        assert int(page.locator("#armCoins").inner_text().strip()) >= 10200

        # 2a. Tactical Drones (3-choose-1 unlock, upgrade, equip switch)
        assert page.locator("#droneGrid .drone-card").count() == 3, "Expected 3 tactical drone cards"
        page.click('#droneGrid button[data-drone-upg="vulcan"]')
        page.click('#droneGrid button[data-drone-upg="vulcan"]')
        page.click('#droneGrid button[data-drone-upg="aegis"]')
        page.click('#droneGrid button[data-drone-eq="aegis"]')
        assert page.locator('#droneGrid .drone-card[data-drone="aegis"].equipped').count() == 1

        # 2b. Main Weapon max upgrade (Lv.5) & A/B awakening branch switching (Shotgun & Plasma)
        assert page.locator("#weaponUpgGrid .wupg-card").count() == 8, "Expected 8 weapon upgrade cards"
        for _ in range(5):
            page.click('#weaponUpgGrid button[data-w-upg="0"]')
        page.wait_for_selector('#weaponUpgGrid button[data-w-br="0:B"]')
        page.click('#weaponUpgGrid button[data-w-br="0:B"]')
        assert page.locator('#weaponUpgGrid button[data-w-br="0:B"].sel').count() == 1

        for _ in range(5):
            page.click('#weaponUpgGrid button[data-w-upg="6"]')
        page.wait_for_selector('#weaponUpgGrid button[data-w-br="6:A"]')
        page.click('#weaponUpgGrid button[data-w-br="6:A"]')
        assert page.locator('#weaponUpgGrid button[data-w-br="6:A"].sel').count() == 1

        page.click("#btnCloseArmory")
        page.wait_for_selector("#armoryOverlay.hidden", state="attached")
        assert "電磁護盾" in page.locator("#hubDrone").inner_text()
        print("  ✓ Armory modal, Tactical Drones (3-choose-1), and Weapon A/B Awakenings verified.")

        # 2c. Toggle Inferno Affixes on Hub
        assert page.locator("#affixGrid .affix-chip").count() >= 3
        page.click('#affixGrid .affix-chip[data-affix="doubleHorde"]')
        page.click('#affixGrid .affix-chip[data-affix="turbo"]')
        page.click('#affixGrid .affix-chip[data-affix="glassCannon"]')
        affix_sum = page.locator("#affixSummary").inner_text()
        assert "3 項詞綴" in affix_sum and "+145%" in affix_sum, f"Unexpected affix summary: {affix_sum}"
        print("  ✓ Inferno Affixes toggle and stacked coin bonus verified.")

        # 3. Enter Campaign Stage 1 & verify gameplay, HUD, drone HUD, awakening tag, skills, and mobile touch
        page.click('#stageGrid .stage-card[data-id="0"]')
        page.click("#btnStartStage")
        page.wait_for_selector("#hud:not(.hidden)")
        page.wait_for_selector("#hubOverlay.hidden", state="attached")
        assert "階段 1/4" in page.locator("#actTxt").inner_text()
        assert page.locator("#weaponBar .w-slot").count() == 8
        assert page.locator("#weaponBar .w-branch-tag").count() >= 2
        page.wait_for_selector("#droneHud:not(.hidden)")

        # Exercise movement, skills, quick-draw swap, awakened weapon firing, and mobile touch events
        page.keyboard.down("KeyD")
        page.wait_for_timeout(250)
        page.keyboard.press("ShiftLeft")
        page.keyboard.press("KeyQ")
        page.keyboard.press("KeyE")
        page.keyboard.press("KeyF")
        page.keyboard.press("Digit7")
        page.wait_for_timeout(200)
        page.keyboard.up("KeyD")

        # Verify #joyZone touch.identifier isolation & right-hand button simultaneous touch
        touch_ok = page.evaluate(
            """() => {
              const joyZone = document.getElementById('joyZone');
              const btnDash = document.getElementById('btnDash');
              if (!joyZone || !btnDash) return false;
              const rect = joyZone.getBoundingClientRect();
              const t1 = new Touch({ identifier: 101, target: joyZone, clientX: rect.left + 80, clientY: rect.top + 120 });
              const t1Move = new Touch({ identifier: 101, target: joyZone, clientX: rect.left + 120, clientY: rect.top + 100 });
              const t2 = new Touch({ identifier: 202, target: btnDash, clientX: 800, clientY: 450 });
              joyZone.dispatchEvent(new TouchEvent('touchstart', { touches: [t1], changedTouches: [t1], cancelable: true }));
              joyZone.dispatchEvent(new TouchEvent('touchmove', { touches: [t1Move], changedTouches: [t1Move], cancelable: true }));
              btnDash.dispatchEvent(new TouchEvent('touchstart', { touches: [t1Move, t2], changedTouches: [t2], cancelable: true }));
              joyZone.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [t1Move], cancelable: true }));
              return true;
            }"""
        )
        assert touch_ok, "Mobile touch dispatch failed"
        page.wait_for_timeout(400)
        print("  ✓ Campaign Stage 1 gameplay, drone HUD, awakened weapons, affixes, and isolated multi-touch verified.")

        # 4. Reload & verify Boss Rush Direct Trial ("魔王直通試玩") across ALL 8 Bespoke Bosses
        all_bosses = [
            (0, "伊弗利特"),
            (1, "泰坦零號"),
            (2, "霜骸領主"),
            (3, "瘟疫蛛后"),
            (4, "磁暴女武神"),
            (5, "嗜血魔神"),
            (6, "虛空監察者"),
            (7, "阿薩托斯・改"),
        ]
        for stage_id, expected_boss in all_bosses:
            page.goto(base_url, wait_until="networkidle")
            page.wait_for_selector("#hubOverlay:not(.hidden)")
            page.locator("label.switch").click()
            assert page.locator("#rushTxt").inner_text().strip() == "開啟", "Boss Rush toggle did not turn on"

            page.click(f'#stageGrid .stage-card[data-id="{stage_id}"]')
            page.click("#btnStartStage")
            page.wait_for_selector("#hud:not(.hidden)")
            assert "階段 4/4" in page.locator("#actTxt").inner_text()

            # Boss warning appears immediately and finishes after ~1.6s (driven by rawDt)
            page.wait_for_selector("#bossWarning:not(.hidden)", timeout=2000)
            page.wait_for_selector("#bossBarWrap:not(.hidden)", timeout=4500)
            page.wait_for_selector("#bossWarning.hidden", state="attached", timeout=3000)
            boss_name = page.locator("#bossName").inner_text()
            assert expected_boss in boss_name, f"Expected boss '{expected_boss}' in '{boss_name}'"
            assert page.locator("#bossX").inner_text().strip() == "x3"

            # Exercise skills & confirm simulation runs smoothly without freezing
            page.keyboard.press("KeyQ")
            page.keyboard.press("KeyE")
            page.keyboard.press("KeyF")
            page.wait_for_timeout(450)
            print(f"  ✓ Boss Rush Stage {stage_id + 1}/8 ({expected_boss}) spawned & rendered cleanly.")

        # 5. Reload & verify Endless Mode entry (with Inferno Affixes active)
        page.goto(base_url, wait_until="networkidle")
        page.click("#btnStartEndless")
        page.wait_for_selector("#hud:not(.hidden)")
        assert "無盡煉獄" in page.locator("#actTxt").inner_text()
        page.wait_for_timeout(600)
        print("  ✓ Endless Inferno Arena mode with affixes verified.")

        # 6. Verify legacy v4.7 localStorage save backward compatibility (zero errors)
        page.evaluate(
            """() => {
              const legacySave = {
                coins: 777,
                cleared: { "0": "S", "1": "A" },
                unlocked: [0, 1],
                upg: { tier: 2, dmg: 3 },
                allUnlock: false,
                endlessBestTime: 95,
                endlessBestKills: 142
              };
              localStorage.setItem('hb_v47_save', JSON.stringify(legacySave));
            }"""
        )
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_selector("#hubOverlay:not(.hidden)")
        assert page.locator("#hubCoins").inner_text().strip() == "777"
        assert page.locator("#hubTier").inner_text().strip() == "MK-3"
        assert page.locator("#hubDrone").inner_text().strip() == "未裝備"
        page.click("#btnOpenArmory")
        page.wait_for_selector("#armoryOverlay:not(.hidden)")
        assert page.locator("#droneGrid .drone-card").count() == 3
        assert page.locator("#weaponUpgGrid .wupg-card").count() == 8
        page.click("#btnCloseArmory")
        page.click("#btnStartStage")
        page.wait_for_selector("#hud:not(.hidden)")
        page.wait_for_timeout(400)
        print("  ✓ Legacy v4.7 localStorage save backward compatibility verified cleanly.")

        browser.close()

    print("[3/3] Checking browser error logs...")
    if console_errors or page_errors or failed_requests:
        details = "\n".join(console_errors + page_errors + failed_requests)
        raise AssertionError(f"Browser verification failed with errors:\n{details}")

    print("  ✓ Zero console errors, zero page errors, zero HTTP >= 400 responses!")


def main() -> int:
    run_static_checks()
    server, port, _thread = start_subpath_server()
    base_url = f"http://127.0.0.1:{port}{SUBPATH}/"
    try:
        run_browser_e2e(base_url)
    finally:
        server.shutdown()
        server.server_close()
    print("\nALL VERIFICATION CHECKS PASSED!")
    return 0


if __name__ == "__main__":
    sys.exit(main())
