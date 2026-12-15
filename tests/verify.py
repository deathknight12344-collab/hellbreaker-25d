#!/usr/bin/env python3
"""
HELLBREAKER 2.5D (v6.3) Automated Verification Suite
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
    audio_js = (ROOT / "js/audio.js").read_text(encoding="utf-8")
    style_css = (ROOT / "css/style.css").read_text(encoding="utf-8")

    assert "t.identifier" in game_js and "joy.id" in game_js, "Missing touch.identifier joystick lock"
    assert "moveWithWallSlide" in game_js, "Missing separate-axis wall-slide collision"
    assert "rawDt" in game_js and "simDt" in game_js, "Missing rawDt / simDt separation"
    assert "rawDt" in bosses_js and "simDt" in bosses_js, "Missing rawDt / simDt separation in bosses.js"
    assert "Math.min(window.devicePixelRatio || 1, 1.5)" in game_js, "Missing DPR 1.5 cap"
    assert "floorCache" in vfx_js, "Missing offscreen floorCache"
    assert "pointerdown" in audio_js and "touchstart" in audio_js and "visibilitychange" in audio_js, "Missing mobile audio unlock/resume listeners"
    assert "-webkit-overflow-scrolling: touch" in style_css and "touch-action: pan-y" in style_css, "Missing mobile overlay vertical scrolling CSS"
    assert "bossKillLocked" in game_js and "stageSettled" in game_js, "Missing boss death single-lock flags"
    assert "MAX_BEAMS" in vfx_js and "MAX_PORTALS" in vfx_js and "MAX_FLASH_GLOWS" in vfx_js, "Missing VFX hard cap constants"

    config_js = (ROOT / "js/config.js").read_text(encoding="utf-8")
    assert "BOUNTY_ACHIEVEMENTS" in config_js, "Missing BOUNTY_ACHIEVEMENTS in config.js"
    assert "PLAYER_CLASSES" in config_js and "DEFAULT_CLASS_ID" in config_js, "Missing PLAYER_CLASSES in config.js"
    assert "drawPlayerMech" in vfx_js and "drawHologramDecoy" in vfx_js and "drawSlashWave" in vfx_js, "Missing v6.0 mech/VFX renderers in vfx.js"
    assert "renderClassSelector" in game_js, "Missing renderClassSelector in game.js"
    assert "triggerDroneOverload" in game_js, "Missing triggerDroneOverload in game.js"
    assert "openPauseModal" in game_js and "closePauseModal" in game_js, "Missing Pause & Build Inspector modal handlers"
    assert "joySensitivity" in game_js and "dynamicLighting" in game_js, "Missing mobile sensitivity & dynamic lighting settings"
    assert "hudShieldRow" in html and "classGrid" in html, "Missing v6.0 HUD shield row or class selector in index.html"
    assert ".class-grid" in style_css and ".overlay .class-card" in style_css, "Missing v6.0 class selector CSS in style.css"
    assert "CHAPTERS" in config_js and "終焉星域" in config_js, "Missing v6.2 CHAPTERS in config.js"
    assert all(th in vfx_js for th in ("'bone'", "'quantum'", "'bloodmoon'", "'omega'")), "Missing v6.2 Stage 9-12 themes in vfx.js"
    assert all(k in bosses_js for k in ("boneSpike", "mirage", "bloodMoon", "batSpiral", "crossBeams")), "Missing v6.2 Stage 9-12 boss mechanics in bosses.js"
    assert ".chapter-group" in style_css and ".chapter-grid" in style_css, "Missing v6.2 chapter grouping CSS in style.css"
    assert all(w in config_js for w in ("轉輪加特林", "幽能斬艦刀", "天網蜂群飛彈", "次元重力砲")), "Missing 4 new main weapons in config.js"
    assert "SUB1_DEFS" in config_js and "SUB2_DEFS" in config_js, "Missing SUB1_DEFS / SUB2_DEFS in config.js"
    assert "weakTxt" not in config_js and "弱點：" not in game_js, "Old boss weakness hints must be removed"
    assert "triggerArmorBreakResonance" in game_js and "addResonance" in game_js, "Missing Armor-Break Resonance in game.js"
    assert "subWeaponGrid" in html and "resWrap" in html, "Missing #subWeaponGrid or #resWrap in index.html"
    assert ".subw-grid" in style_css and ".overlay .subw-card" in style_css, "Missing subweapon loadout CSS or mobile pan-y rule in style.css"

    assert "masteryWeapons" in config_js and "MASTERY_DMG_BONUS" in config_js, "Missing v6.3 weapon mastery config"
    assert "applyHuntMark" in game_js and "triggerOrbitalLaser" in game_js and "droneState2" in game_js, "Missing v6.3 class mechanics in game.js"
    assert "setRawSaveAndHalt" in game_js, "Missing setRawSaveAndHalt test bridge"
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


class ReusableTCPServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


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


def assert_mastery(class_id: str, probes: list, mastery_ids: list, proj_bonus: float = 1.0, elem_bonus: float = 1.0) -> None:
    for pr in probes:
        wid = pr["wId"]
        if wid in mastery_ids:
            assert pr["mastery"] is True and abs(pr["dmgRatio"] - 1.25) < 1e-6, f"{class_id} mastery weapon {wid} should deal +25% dmg: {pr}"
            assert abs(pr["spdRatio"] - proj_bonus) < 1e-6 and abs(pr["rangeRatio"] - proj_bonus) < 1e-6, f"{class_id} mastery weapon {wid} proj bonus mismatch: {pr}"
            assert abs(pr["elemMult"] - elem_bonus) < 1e-6, f"{class_id} mastery weapon {wid} elem combo mismatch: {pr}"
        else:
            assert pr["mastery"] is False and abs(pr["dmgRatio"] - 1.0) < 1e-6, f"{class_id} non-mastery weapon {wid} must not get +25%: {pr}"
            assert abs(pr["spdRatio"] - 1.0) < 1e-6 and abs(pr["elemMult"] - 1.0) < 1e-6, f"{class_id} non-mastery weapon {wid} got stray bonus: {pr}"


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
        context.set_default_timeout(15000)  # CI wait timeout relaxed to 15s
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

        def wait_for_hub_ready(target_page=page) -> None:
            target_page.wait_for_selector("#hubOverlay:not(.hidden)")
            target_page.wait_for_selector("#stageGrid .stage-card")
            target_page.wait_for_function("() => Boolean(window.__HB_TEST__)")

        # 1. Load Hub under GitHub Pages subpath
        page.goto(base_url, wait_until="networkidle")
        wait_for_hub_ready()
        chapter_count = page.locator("#stageGrid .chapter-group").count()
        assert chapter_count == 3, f"Expected 3 chapter groups, found {chapter_count}"
        stage_count = page.locator("#stageGrid .stage-card").count()
        assert stage_count == 12, f"Expected 12 stage cards, found {stage_count}"
        hub_text = page.locator("#stageGrid").inner_text()
        assert "第 1 章 工業煉獄" in hub_text and "第 2 章 深淵要塞" in hub_text and "第 3 章 終焉星域" in hub_text
        assert "弱點：" not in hub_text and "破甲共振" in hub_text, "Hub stages must use Armor-Break Resonance instead of old weakness text"
        assert page.locator("#hubCoins").inner_text().strip() == "200"
        assert page.locator("#hubTier").inner_text().strip() == "MK-1"
        print("  ✓ Hub loaded cleanly under subpath (3 chapters, 12 stages, Armor-Break Resonance UI rendered).")

        # 2. Test Armory modal, coins, weapon unlock (12 weapons), Subweapon Loadout, Tactical Drones, and Weapon A/B Awakenings
        page.click("#btnOpenArmory")
        page.wait_for_selector("#armoryOverlay:not(.hidden)")
        page.click("#btnGiveCoins")
        page.click("#btnGiveCoins")
        page.click("#btnGiveCoins")
        page.click("#btnUnlockAll")
        assert int(page.locator("#armCoins").inner_text().strip()) >= 15200

        # 2.0 Subweapon Loadout (#1 3-choose-1 & #2 3-choose-1)
        assert page.locator("#subWeaponGrid .subw-card").count() == 6, "Expected 6 subweapon loadout cards (3 for #1, 3 for #2)"
        page.click('#subWeaponGrid .subw-card[data-sub-slot="sub1"][data-sub-id="chainsaw"]')
        page.click('#subWeaponGrid .subw-card[data-sub-slot="sub2"][data-sub-id="singularityMine"]')
        assert page.locator('#subWeaponGrid .subw-card[data-sub-id="chainsaw"].sel').count() == 1
        assert page.locator('#subWeaponGrid .subw-card[data-sub-id="singularityMine"].sel').count() == 1

        # 2a. Tactical Drones (3-choose-1 unlock, upgrade, equip switch)
        assert page.locator("#droneGrid .drone-card").count() == 3, "Expected 3 tactical drone cards"
        page.click('#droneGrid button[data-drone-upg="vulcan"]')
        page.click('#droneGrid button[data-drone-upg="vulcan"]')
        page.click('#droneGrid button[data-drone-upg="aegis"]')
        page.click('#droneGrid button[data-drone-eq="aegis"]')
        assert page.locator('#droneGrid .drone-card[data-drone="aegis"].equipped').count() == 1

        # 2b. Main Weapon max upgrade (Lv.5) & A/B awakening branch switching (12 weapons)
        assert page.locator("#weaponUpgGrid .wupg-card").count() == 12, "Expected 12 weapon upgrade cards"
        for _ in range(5):
            page.click('#weaponUpgGrid button[data-w-upg="0"]')
        page.wait_for_selector('#weaponUpgGrid button[data-w-br="0:B"]')
        page.click('#weaponUpgGrid button[data-w-br="0:B"]')
        assert page.locator('#weaponUpgGrid button[data-w-br="0:B"].sel').count() == 1

        for _ in range(5):
            page.click('#weaponUpgGrid button[data-w-upg="8"]')
        page.wait_for_selector('#weaponUpgGrid button[data-w-br="8:B"]')
        page.click('#weaponUpgGrid button[data-w-br="8:B"]')
        assert page.locator('#weaponUpgGrid button[data-w-br="8:B"].sel').count() == 1

        page.click("#btnCloseArmory")
        page.wait_for_selector("#armoryOverlay.hidden", state="attached")
        assert "電磁護盾" in page.locator("#hubDrone").inner_text()
        print("  ✓ Armory modal, Subweapon Loadout, Tactical Drones (3-choose-1), and 12-Weapon A/B Awakenings verified.")

        # 2c. Toggle Inferno Affixes on Hub
        assert page.locator("#affixGrid .affix-chip").count() >= 3
        page.click('#affixGrid .affix-chip[data-affix="doubleHorde"]')
        page.click('#affixGrid .affix-chip[data-affix="turbo"]')
        page.click('#affixGrid .affix-chip[data-affix="glassCannon"]')
        affix_sum = page.locator("#affixSummary").inner_text()
        assert "3 項詞綴" in affix_sum and "+145%" in affix_sum, f"Unexpected affix summary: {affix_sum}"
        print("  ✓ Inferno Affixes toggle and stacked coin bonus verified.")

        # 3. Enter Campaign Stage 1 & verify gameplay, HUD, subweapon button labels, 12 weapons, drone HUD, and mobile touch
        page.click('#stageGrid .stage-card[data-id="0"]')
        page.click("#btnStartStage")
        page.wait_for_selector("#hud:not(.hidden)")
        page.wait_for_selector("#hubOverlay.hidden", state="attached")
        assert "階段 1/4" in page.locator("#actTxt").inner_text()
        assert page.locator("#weaponBar .w-slot").count() == 12
        assert page.locator("#weaponBar .w-weak").count() == 0, "Old weakness badges must not appear on weapon bar"
        assert page.locator("#weaponBar .w-branch-tag").count() >= 2
        assert "鏈鋸波" in page.locator("#btnSub1").inner_text(), f"Expected #btnSub1 label updated, got {page.locator('#btnSub1').inner_text()}"
        assert "黑洞雷" in page.locator("#btnSub2").inner_text(), f"Expected #btnSub2 label updated, got {page.locator('#btnSub2').inner_text()}"
        page.wait_for_selector("#droneHud:not(.hidden)")

        # Exercise movement, skills, quick-draw swap, 12-weapon shortcuts (9, 0, -, =), and mobile touch events
        page.keyboard.down("KeyD")
        page.wait_for_timeout(200)
        page.keyboard.press("ShiftLeft")
        page.keyboard.press("KeyQ")
        page.keyboard.press("KeyE")
        page.keyboard.press("KeyF")
        for key_code, exp_idx in [("Digit9", 8), ("Digit0", 9), ("Minus", 10), ("Equal", 11)]:
            page.keyboard.press(key_code)
            cur_w = page.evaluate("() => window.__HB_TEST__.getState().player.wIdx")
            assert cur_w == exp_idx, f"Key {key_code} expected weapon {exp_idx}, got {cur_w}"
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

        # 4. Reload & verify Boss Rush Direct Trial ("魔王直通試玩") across ALL 12 Bespoke Bosses
        # Temporarily remove glassCannon during idle Boss Rush verification so slow CI runners never die before kill assertions
        page.evaluate(
            """() => {
              const s = JSON.parse(localStorage.getItem('hb_v47_save') || '{}');
              if (Array.isArray(s.affixes)) s.affixes = s.affixes.filter(a => a !== 'glassCannon');
              window.__HB_TEST__.setRawSaveAndHalt(s);
            }"""
        )
        all_bosses = [
            (0, "伊弗利特"),
            (1, "泰坦零號"),
            (2, "霜骸領主"),
            (3, "瘟疫蛛后"),
            (4, "磁暴女武神"),
            (5, "嗜血魔神"),
            (6, "虛空監察者"),
            (7, "阿薩托斯・改"),
            (8, "尼德霍格"),
            (9, "零度分身"),
            (10, "卡蜜拉"),
            (11, "歐米茄零式"),
        ]
        for stage_id, expected_boss in all_bosses:
            page.goto(base_url, wait_until="networkidle")
            wait_for_hub_ready()
            page.locator("label.switch").click()
            assert page.locator("#rushTxt").inner_text().strip() == "開啟", "Boss Rush toggle did not turn on"

            card = page.locator(f'#stageGrid .stage-card[data-id="{stage_id}"]')
            card.scroll_into_view_if_needed()
            card.click()
            page.wait_for_selector(f'#stageGrid .stage-card[data-id="{stage_id}"].sel', timeout=15000)
            start_btn = page.locator("#btnStartStage")
            start_btn.scroll_into_view_if_needed()
            start_btn.click()
            page.wait_for_selector("#hud:not(.hidden)")
            assert "階段 4/4" in page.locator("#actTxt").inner_text()

            # Boss warning appears immediately and finishes after ~1.6s (driven by rawDt; generous timeout for slow CI software rendering)
            page.wait_for_selector("#bossWarning:not(.hidden)", timeout=15000)
            page.wait_for_selector("#bossBarWrap:not(.hidden)", timeout=15000)
            page.wait_for_selector("#bossWarning.hidden", state="attached", timeout=15000)
            boss_name = page.locator("#bossName").inner_text()
            assert expected_boss in boss_name, f"Expected boss '{expected_boss}' in '{boss_name}'"
            assert page.locator("#bossX").inner_text().strip() == "x3"

            # Exercise skills & confirm simulation runs smoothly without freezing
            page.keyboard.press("KeyQ")
            page.keyboard.press("KeyE")
            page.keyboard.press("KeyF")
            page.wait_for_timeout(350)

            # For Chapter 3 (Stages 9-12), also verify full boss kill & stage settlement flow
            if stage_id >= 8:
                kill_res = page.evaluate("() => window.__HB_TEST__.triggerBossKillUnderDot()")
                assert kill_res["ok"] is True, f"Stage {stage_id + 1} boss kill failed: {kill_res}"
                assert kill_res["lockedImmediately"] is True, f"Stage {stage_id + 1} slow-mo lock failed"
                assert kill_res["state"] == "result", f"Stage {stage_id + 1} did not settle to result: {kill_res}"
                assert kill_res["noDuplicateCoins"] is True, f"Stage {stage_id + 1} awarded duplicate coins"
                saved_cleared = page.evaluate("() => window.__HB_TEST__.getSave().cleared")
                assert str(stage_id) in saved_cleared, f"Stage {stage_id + 1} cleared rank not persisted"
                print(f"  ✓ Boss Rush Stage {stage_id + 1}/12 ({expected_boss}) spawned, rendered & killed cleanly.")
            else:
                print(f"  ✓ Boss Rush Stage {stage_id + 1}/12 ({expected_boss}) spawned & rendered cleanly.")

        # 5. Reload & verify Endless Mode entry (with Inferno Affixes active)
        page.goto(base_url, wait_until="networkidle")
        wait_for_hub_ready()
        page.click('#affixGrid .affix-chip[data-affix="glassCannon"]')
        page.click("#btnStartEndless")
        page.wait_for_selector("#hud:not(.hidden)")
        assert "無盡煉獄" in page.locator("#actTxt").inner_text()
        page.wait_for_timeout(600)
        print("  ✓ Endless Inferno Arena mode with affixes verified.")

        # 6. Verify legacy v4.7 localStorage save backward compatibility (zero errors)
        # Halt active Endless Mode loop synchronously before writing localStorage so saveNow() cannot overwrite it during navigation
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
              window.__HB_TEST__.setRawSaveAndHalt(legacySave);
            }"""
        )
        page.goto(base_url, wait_until="networkidle")
        wait_for_hub_ready()
        hub_coins = page.locator("#hubCoins").inner_text().strip()
        hub_tier = page.locator("#hubTier").inner_text().strip()
        hub_drone = page.locator("#hubDrone").inner_text().strip()
        assert hub_coins == "777", f"Expected legacy #hubCoins == '777', got '{hub_coins}'"
        assert hub_tier == "MK-3", f"Expected legacy #hubTier == 'MK-3', got '{hub_tier}'"
        assert hub_drone == "未裝備", f"Expected legacy #hubDrone == '未裝備', got '{hub_drone}'"
        page.click("#btnOpenArmory")
        page.wait_for_selector("#armoryOverlay:not(.hidden)")
        assert page.locator("#droneGrid .drone-card").count() == 3
        assert page.locator("#subWeaponGrid .subw-card").count() == 6
        assert page.locator("#weaponUpgGrid .wupg-card").count() == 12
        legacy_sub = page.evaluate("() => window.__HB_TEST__.getSave().subWeapons")
        assert legacy_sub == {"sub1": "missile", "sub2": "plasma"}, f"Unexpected legacy subWeapons default: {legacy_sub}"
        page.click("#btnCloseArmory")
        page.click("#btnStartStage")
        page.wait_for_selector("#hud:not(.hidden)")
        page.wait_for_timeout(400)
        print("  ✓ Legacy v4.7 localStorage save backward compatibility verified cleanly.")

        # 7. Verify normalizeSave() edge cases (NaN, negative coins, corrupted upg/branches/affixes/subWeapons, Stage 9-12 cleared)
        page.evaluate(
            """() => {
              const corrupted = {
                coins: -999,
                cleared: { "0": "S", "8": "S", "11": "A", "99": "HACK", "1": 123 },
                unlocked: ["bad", -2, 99, 2, 11],
                upg: { tier: -5, dmg: "NaN", spd: 999, cdr: null, crit: 3 },
                drones: { equipped: "vulcan", levels: { vulcan: 0, medic: -1, aegis: 99 } },
                weaponUpg: { "0": 99, "1": -3, "2": "NaN", "11": 5 },
                weaponBranch: { "0": "b", "1": "INVALID", "2": null, "11": "b" },
                subWeapons: { sub1: "HACKED", sub2: 12345 },
                affixes: ["doubleHorde", "nonexistent", "doubleHorde"],
                endlessBestTime: -50,
                endlessBestKills: "NaN"
              };
              window.__HB_TEST__.setRawSaveAndHalt(corrupted);
            }"""
        )
        page.goto(base_url, wait_until="networkidle")
        wait_for_hub_ready()
        norm = page.evaluate("() => window.__HB_TEST__.getSave()")
        assert norm["coins"] == 0, f"Expected negative coins clamped to 0, got {norm['coins']}"
        assert norm["cleared"] == {"0": "S", "8": "S", "11": "A"}, f"Unexpected sanitized cleared map: {norm['cleared']}"
        assert norm["upg"]["tier"] == 0 and norm["upg"]["dmg"] == 0 and norm["upg"]["spd"] == 6 and norm["upg"]["cdr"] == 0 and norm["upg"]["crit"] == 3
        assert norm["unlocked"] == [0, 2, 11], f"Unexpected unlocked list: {norm['unlocked']}"
        assert norm["drones"]["equipped"] is None and norm["drones"]["levels"]["aegis"] == 5
        assert norm["weaponUpg"]["0"] == 5 and norm["weaponUpg"]["1"] == 0 and norm["weaponUpg"]["2"] == 0 and norm["weaponUpg"]["11"] == 5
        assert norm["weaponBranch"]["0"] == "B" and norm["weaponBranch"]["1"] == "A" and norm["weaponBranch"]["2"] == "A" and norm["weaponBranch"]["11"] == "B"
        assert norm["subWeapons"] == {"sub1": "missile", "sub2": "plasma"}, f"Unexpected sanitized subWeapons: {norm['subWeapons']}"
        assert norm["affixes"] == ["doubleHorde"]
        assert norm["endlessBestTime"] == 0 and norm["endlessBestKills"] == 0
        # Also verify NaN coins falls back to default 200
        nan_res = page.evaluate("() => window.__HB_TEST__.normalizeSave({ coins: NaN })")
        assert nan_res["coins"] == 200, f"Expected NaN coins fallback 200, got {nan_res['coins']}"
        print("  ✓ normalizeSave() edge cases (NaN, negative coins, corrupted subWeapons & 12-weapon fields) verified.")

        # 8. Verify ALL 12 Weapons A/B Awakening persistence, new weapon mechanics, Resonance, & all 6 Subweapons
        page.evaluate(
            """() => {
              const s = window.__HB_TEST__.getSave();
              s.coins = 50000;
              s.allUnlock = true;
              for (let i = 0; i < 12; i++) {
                s.weaponUpg[i] = 5;
                s.weaponBranch[i] = (i % 2 === 0) ? 'B' : 'A';
              }
              s.subWeapons = { sub1: 'arcChain', sub2: 'orbitalBarrage' };
              window.__HB_TEST__.setRawSaveAndHalt(s);
            }"""
        )
        page.goto(base_url, wait_until="networkidle")
        wait_for_hub_ready()
        reloaded_save = page.evaluate("() => window.__HB_TEST__.getSave()")
        for wid in range(12):
            expected_br = "B" if wid % 2 == 0 else "A"
            assert reloaded_save["weaponBranch"][str(wid)] == expected_br, f"Weapon {wid} branch lost after reload"
        assert reloaded_save["subWeapons"] == {"sub1": "arcChain", "sub2": "orbitalBarrage"}, "Subweapon loadout lost after reload"

        # Test UI toggle in Armory -> reload -> verify persistence
        page.click("#btnOpenArmory")
        page.wait_for_selector("#armoryOverlay:not(.hidden)")
        page.click('#weaponUpgGrid button[data-w-br="0:A"]')
        page.click('#weaponUpgGrid button[data-w-br="11:B"]')
        page.click('#subWeaponGrid .subw-card[data-sub-slot="sub1"][data-sub-id="chainsaw"]')
        page.click('#subWeaponGrid .subw-card[data-sub-slot="sub2"][data-sub-id="singularityMine"]')
        page.goto(base_url, wait_until="networkidle")
        wait_for_hub_ready()
        after_toggle = page.evaluate("() => window.__HB_TEST__.getSave()")
        assert after_toggle["weaponBranch"]["0"] == "A" and after_toggle["weaponBranch"]["11"] == "B"
        assert after_toggle["subWeapons"] == {"sub1": "chainsaw", "sub2": "singularityMine"}

        # Enter combat & verify ALL 12 weapons x BOTH A and B branches fire differentiated projectiles
        expected_awakenings = {
            0: ("dragonsBreath", "heavySlug"),
            1: ("burstVolley", "homingNeedles"),
            2: ("frostShatter", "cryoLance"),
            3: ("acidDeluge", "corrosiveNova"),
            4: ("twinRail", "railSniper"),
            5: ("clusterRocket", "thermobaric"),
            6: ("chainArc", "megaOrb"),
            7: ("gravityWell", "binaryCollapse"),
            8: ("incendiaryBelt", "twinRotary"),
            9: ("phantomCrescent", "voidCleaver"),
            10: ("hiveBarrage", "empTorpedo"),
            11: ("eventHorizon", "chronoPulse"),
        }
        # Switch each weapon A & B, reload on boundary/new weapons + verify all 24 fireWeaponSnapshot()
        for wid, (awk_a, awk_b) in expected_awakenings.items():
            for br, expected_awk in [("A", awk_a), ("B", awk_b)]:
                page.evaluate(
                    """([wId, br]) => {
                      const s = JSON.parse(localStorage.getItem('hb_v47_save'));
                      s.weaponUpg[wId] = 5;
                      s.weaponBranch[wId] = br;
                      window.__HB_TEST__.setRawSaveAndHalt(s);
                    }""",
                    [wid, br],
                )
                page.goto(base_url, wait_until="networkidle")
                wait_for_hub_ready()
                page.click("#btnStartStage")
                page.wait_for_selector("#hud:not(.hidden)")
                snap = page.evaluate("(wId) => window.__HB_TEST__.fireWeaponSnapshot(wId)", wid)
                assert snap and len(snap) >= 1, f"Weapon {wid} branch {br} fired no bullets"
                assert snap[0]["awk"] == expected_awk, f"Weapon {wid} branch {br}: expected awk={expected_awk}, got {snap[0]['awk']}"
                if expected_awk == "dragonsBreath":
                    assert len(snap) == 8 and snap[0]["firePool"] is True
                elif expected_awk == "heavySlug":
                    assert len(snap) == 1 and snap[0]["ignoreBlock"] is True and snap[0]["pierce"] >= 2
                elif expected_awk == "burstVolley":
                    assert len(snap) == 3
                elif expected_awk == "homingNeedles":
                    assert snap[0]["homing"] is True
                elif expected_awk == "frostShatter":
                    assert snap[0]["shatter"] is True
                elif expected_awk == "cryoLance":
                    assert len(snap) == 1 and snap[0]["pierce"] >= 6 and snap[0]["slow"] >= 4.5
                elif expected_awk == "acidDeluge":
                    assert snap[0]["pool"] is True and snap[0]["poolR"] >= 110
                elif expected_awk == "corrosiveNova":
                    assert snap[0]["pool"] is False and snap[0]["blast"] == 118
                elif expected_awk == "twinRail":
                    assert len(snap) == 2 and snap[0]["pierce"] == 10
                elif expected_awk == "railSniper":
                    assert len(snap) == 1 and snap[0]["sniperBlast"] == 110 and snap[0]["extraCrit"] > 0
                elif expected_awk == "clusterRocket":
                    assert snap[0]["cluster"] is True
                elif expected_awk == "thermobaric":
                    assert snap[0]["blast"] == 175 and snap[0]["firePool"] is True
                elif expected_awk == "chainArc":
                    assert snap[0]["chainArc"] == 3
                elif expected_awk == "megaOrb":
                    assert len(snap) == 1 and snap[0]["r"] == 16 and snap[0]["blast"] == 155
                elif expected_awk == "gravityWell":
                    assert snap[0]["gravityWell"] is True
                elif expected_awk == "binaryCollapse":
                    assert len(snap) == 2 and snap[0]["blast"] == 125
                elif expected_awk == "incendiaryBelt":
                    assert snap[0]["shieldMult"] >= 1.35
                elif expected_awk == "twinRotary":
                    assert len(snap) == 2
                elif expected_awk == "phantomCrescent":
                    assert len(snap) == 3 and snap[0]["bladeWave"] is True and snap[0]["sliceBullets"] is True
                elif expected_awk == "voidCleaver":
                    assert snap[0]["bladeWave"] is True and snap[0]["r"] >= 26 and snap[0]["ignoreBlock"] is True
                elif expected_awk == "hiveBarrage":
                    assert len(snap) == 7 and snap[0]["swarm"] is True and snap[0]["homing"] is True
                elif expected_awk == "empTorpedo":
                    assert len(snap) == 3 and snap[0]["blast"] >= 96 and snap[0]["shieldMult"] >= 2.0 and snap[0]["chainArc"] == 2
                elif expected_awk == "eventHorizon":
                    assert snap[0]["gravityCannon"] is True and snap[0]["collapseR"] >= 210 and snap[0]["collapseCryo"] is True
                elif expected_awk == "chronoPulse":
                    assert snap[0]["gravityCannon"] is True and snap[0]["blast"] == 92 and snap[0]["shieldMult"] >= 2.0
        print("  ✓ All 12 primary weapons x A/B awakening branches (24 variants) persisted & fired with differentiated trajectories.")

        # 8b. Verify 4 new weapon mechanics (Gatling spin-up, Blade bullet slicing, Swarm multi-target, Gravity delayed collapse)
        nw_res = page.evaluate("() => window.__HB_TEST__.simulateNewWeaponsTest()")
        assert nw_res and nw_res["spunCd"] < nw_res["firstCd"] and nw_res["spunVal"] >= 0.8, f"Gatling spin-up failed: {nw_res}"
        assert nw_res["bladeCount"] >= 1 and nw_res["eBulletsAfterBlade"] == 0, f"Blade wave bullet slicing failed: {nw_res}"
        assert nw_res["swarmCount"] >= 3 and nw_res["uniqueTargets"] >= 2, f"Swarm multi-target homing failed: {nw_res}"
        assert nw_res["collapseCreated"] is True and nw_res["collapseDamaged"] is True, f"Gravity Cannon spatial collapse failed: {nw_res}"
        print("  ✓ 4 new main weapons mechanics (Gatling spin-up, Blade slicing, Swarm multi-target, Gravity collapse) verified.")

        # 8c. Verify universal Armor-Break Resonance (AoE true damage + 4s +25% vuln + 100% base damage on bosses)
        res_test = page.evaluate("() => window.__HB_TEST__.simulateResonanceTest()")
        assert res_test and res_test["trueDmgDealt"] >= 60 and res_test["aoeTrueDmgDealt"] >= 70, f"Resonance true dmg failed: {res_test}"
        assert res_test["vulnPrimary"] == 4.0 and res_test["vulnNeighbor"] == 4.0, f"Resonance 4s vulnTimer failed: {res_test}"
        assert 1.2 <= res_test["vulnRatio"] <= 1.3, f"Expected +25% vulnerability ratio ~1.25, got {res_test}"
        assert res_test["bossDmgW0"] == res_test["bossDmgW8"] == res_test["bossDmgW11"], f"Boss damage should be equal 100% across weapons: {res_test}"
        print("  ✓ Armor-Break Resonance detonation (+25% vuln 4s, AoE true dmg, 100% universal boss dmg) verified.")

        # 8d. Verify all 6 Subweapon skills (#1 x3 & #2 x3) execution, HUD label sync, & Drone Overload synergy
        for slot, sub_id, expected_lbl in [
            ("sub1", "missile", "微飛彈"),
            ("sub1", "chainsaw", "鏈鋸波"),
            ("sub1", "arcChain", "電弧鏈"),
            ("sub2", "plasma", "電漿砲"),
            ("sub2", "singularityMine", "黑洞雷"),
            ("sub2", "orbitalBarrage", "高爆幕"),
        ]:
            sw_res = page.evaluate("([sl, id]) => window.__HB_TEST__.simulateSubWeaponTest(sl, id)", [slot, sub_id])
            assert sw_res and expected_lbl in sw_res["btnText"], f"Subweapon {slot}/{sub_id} HUD label mismatch: {sw_res}"
            assert sw_res["e0Dmg"] > 0, f"Subweapon {slot}/{sub_id} dealt no damage: {sw_res}"
            if sub_id == "chainsaw":
                assert sw_res["hpDelta"] > 0 and sw_res["eBulletsRemaining"] == 0, f"Chainsaw lifesteal/slice failed: {sw_res}"
            elif sub_id == "arcChain":
                assert sw_res["e0Stunned"] is True and sw_res["e1Dmg"] > 0, f"Arc Chain bounce/stun failed: {sw_res}"
            elif sub_id == "singularityMine":
                assert sw_res["minesAfter"] >= 1 and sw_res["ovTimer"] > 0, f"Singularity Mine / Drone Overload failed: {sw_res}"
            elif sub_id == "orbitalBarrage":
                assert sw_res["bulletsAfter"] >= 6 and sw_res["ovTimer"] > 0, f"Orbital Barrage / Drone Overload failed: {sw_res}"
            elif sub_id == "plasma":
                assert sw_res["ovTimer"] > 0, f"Plasma Drone Overload failed: {sw_res}"
        # Restore default subweapons for subsequent tests
        page.evaluate(
            """() => {
              const s = window.__HB_TEST__.getSave();
              s.subWeapons = { sub1: 'missile', sub2: 'plasma' };
              window.__HB_TEST__.setRawSaveAndHalt(s);
            }"""
        )
        print("  ✓ All 6 customizable Subweapon skills (#1 x3, #2 x3), HUD labels & Drone Overload synergy verified.")

        # 9. Verify Stage 8 Black Hole gravity pull + cover collision boundary & Boss Death Single-Lock (2 consecutive boss kills)
        for boss_stage_id in [0, 7]:
            page.goto(base_url, wait_until="networkidle")
            page.wait_for_selector("#hubOverlay:not(.hidden)")
            page.locator("label.switch").click()
            card = page.locator(f'#stageGrid .stage-card[data-id="{boss_stage_id}"]')
            card.scroll_into_view_if_needed()
            card.click()
            page.wait_for_selector(f'#stageGrid .stage-card[data-id="{boss_stage_id}"].sel', timeout=15000)
            page.click("#btnStartStage")
            page.wait_for_selector("#bossBarWrap:not(.hidden)", timeout=15000)

            if boss_stage_id == 7:
                bh_res = page.evaluate("() => window.__HB_TEST__.simulateBlackHolePullIntoCover()")
                assert bh_res and bh_res["overlapsPillar"] is False, f"Player embedded in pillar under black hole pull: {bh_res}"
                r = bh_res["r"]
                assert bh_res["minClamp"]["x"] >= r + 22 - 0.1 and bh_res["minClamp"]["y"] >= r + 22 - 0.1
                assert bh_res["maxClamp"]["x"] <= bh_res["worldW"] - r - 22 + 0.1 and bh_res["maxClamp"]["y"] <= bh_res["worldH"] - r - 22 + 0.1
                print("  ✓ Stage 8 Black Hole pull + cover collision boundary safety verified.")

            kill_res = page.evaluate("() => window.__HB_TEST__.triggerBossKillUnderDot()")
            assert kill_res["ok"] is True, f"Boss kill test failed: {kill_res}"
            assert kill_res["lockedImmediately"] is True, "Boss death slow-mo lock did not engage"
            assert kill_res["state"] == "result", f"Expected result state after slow-mo, got {kill_res['state']}"
            assert kill_res["playerHpUnchangedDuringSlowMo"] is True, "Player took damage during boss death slow-mo"
            assert kill_res["noDuplicateCoins"] is True, "Duplicate stage settlement awarded extra coins"
            assert kill_res["hasBossKillSeq"] is False and kill_res["bossKillLocked"] is False
        print("  ✓ Consecutive Boss Death slow-mo single-lock & zero duplicate settlement verified.")

        # 10. Verify VFX hard caps under stress
        vfx_stats = page.evaluate("() => window.__HB_TEST__.stressVfx()")
        for key, cap in vfx_stats["caps"].items():
            assert vfx_stats[key] <= cap, f"VFX array '{key}' exceeded cap: {vfx_stats[key]} > {cap}"
        print("  ✓ All VFX hard caps (particles, decals, shells, debris, glows, shockwaves, beams, portals, texts) verified.")

        # 10.5 Verify v5.6 features: Drone x Skill Overload, Bounty Gallery (12 achievements), Pause & Build Inspector, Mobile Settings
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_selector("#hubOverlay:not(.hidden)")

        # 10.5a Bounty Gallery (12 achievements, progress, banner, title equip, persistence)
        page.click("#btnOpenBounty")
        page.wait_for_selector("#bountyOverlay:not(.hidden)")
        assert page.locator("#bountyGrid .bounty-card").count() == 12, "Expected 12 bounty achievement cards"
        page.evaluate(
            """() => {
              window.__HB_TEST__.recordBountyProgress('sssStyle', 1, 'max', true);
              window.__HB_TEST__.recordBountyProgress('affixBoss', 1, 'max', true);
            }"""
        )
        page.wait_for_selector("#bountyBanner:not(.hidden)", timeout=15000)
        page.click("#btnCloseBounty")
        page.click("#btnOpenBounty")
        assert page.locator("#bountyGrid .bounty-card.unlocked").count() >= 2, "Expected >= 2 unlocked bounties"
        page.click('#bountyGrid button[data-bounty-title="煉獄征服者"]')
        page.click("#btnCloseBounty")
        assert page.locator("#hubTitle").inner_text().strip() == "煉獄征服者"
        # Verify persistence across reload
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_selector("#hubOverlay:not(.hidden)")
        b_save = page.evaluate("() => window.__HB_TEST__.getSave()")
        assert "sssStyle" in b_save["bounties"]["unlocked"] and "affixBoss" in b_save["bounties"]["unlocked"]
        assert b_save["bounties"]["activeTitle"] == "煉獄征服者"
        # Verify normalizeSave handles corrupted bounties & settings
        norm_v56 = page.evaluate(
            """() => window.__HB_TEST__.normalizeSave({
              bounties: { progress: { sssStyle: -5, badId: 99 }, unlocked: ['invalid', 'sssStyle'], activeTitle: 'FAKE' },
              settings: { joySensitivity: 99, dynamicLighting: 'bad' }
            })"""
        )
        assert norm_v56["bounties"]["unlocked"] == ["sssStyle"]
        assert norm_v56["bounties"]["activeTitle"] is None
        assert norm_v56["settings"]["joySensitivity"] == 1.6 and norm_v56["settings"]["dynamicLighting"] is True
        print("  ✓ Bounty Gallery (12 achievements), arcade banner, title equip, & save persistence verified.")

        # 10.5b Tactical Drone x Skill Overload (Vulcan, Medic, Aegis)
        page.click("#btnStartStage")
        page.wait_for_selector("#hud:not(.hidden)")
        ov_vulcan = page.evaluate("() => window.__HB_TEST__.simulateDroneOverloadTest('vulcan', 'sub2')")
        assert ov_vulcan["ovImmediate"] == 4.0 and ov_vulcan["ovAfter"] > 0 and ov_vulcan["droneBulletsFired"] >= 3, f"Vulcan overload failed: {ov_vulcan}"
        ov_medic = page.evaluate("() => window.__HB_TEST__.simulateDroneOverloadTest('medic', 'ult')")
        assert ov_medic["ovImmediate"] == 4.0 and ov_medic["hpAfter"] > ov_medic["hpBefore"], f"Medic overload failed: {ov_medic}"
        ov_aegis = page.evaluate("() => window.__HB_TEST__.simulateDroneOverloadTest('aegis', 'sub2')")
        assert ov_aegis["ovImmediate"] == 4.0 and ov_aegis["eBulletsBefore"] == 6 and ov_aegis["eBulletsAfterImmediate"] == 0, f"Aegis EMP overload failed: {ov_aegis}"
        assert page.locator("#droneHud.overload").count() == 1, "Expected #droneHud.overload active during overload"
        print("  ✓ Tactical Drone x Skill Synergy Overload (Vulcan / Medic / Aegis) verified.")

        # 10.5c In-Combat Pause & Build Inspector + Mobile Feel / Dynamic Lighting Settings
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_selector("#hubOverlay:not(.hidden)")
        page.click("#btnStartStage")
        page.wait_for_selector("#hud:not(.hidden)")
        page.evaluate("() => window.__HB_TEST__.grantRunRune('dashMine')")
        page.click("#btnPause")
        page.wait_for_selector("#pauseOverlay:not(.hidden)")
        assert page.evaluate("() => window.__HB_TEST__.getState().state") == "pause"
        assert "衝刺爆破" in page.locator("#pauseRunes").inner_text()
        assert "電磁護盾" in page.locator("#pauseDrone").inner_text()

        # Adjust joystick sensitivity & toggle power-saving lighting mode from Pause menu
        page.locator("#pauseJoySens").fill("1.4")
        page.locator("#pauseJoySens").dispatch_event("input")
        page.click("#btnPauseLighting")
        assert page.locator("#pauseJoySensVal").inner_text().strip() == "1.4x"
        assert "省電極速模式" in page.locator("#btnPauseLighting").inner_text()
        assert page.locator("#hubJoySensVal").inner_text().strip() == "1.4x"
        assert "省電極速模式" in page.locator("#btnHubLighting").inner_text()

        # Resume combat and verify simulation runs smoothly in power-saving mode
        page.click("#btnPauseResume")
        page.wait_for_selector("#pauseOverlay.hidden", state="attached")
        assert page.evaluate("() => window.__HB_TEST__.getState().state") == "play"
        page.wait_for_timeout(300)

        # Open pause again & return to Hub, verify settings persisted across reload
        page.click("#btnPause")
        page.wait_for_selector("#pauseOverlay:not(.hidden)")
        page.click("#btnPauseHub")
        page.wait_for_selector("#hubOverlay:not(.hidden)")
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_selector("#hubOverlay:not(.hidden)")
        persisted_set = page.evaluate("() => window.__HB_TEST__.getSave().settings")
        assert persisted_set["joySensitivity"] == 1.4 and persisted_set["dynamicLighting"] is False
        print("  ✓ In-Combat Pause & Build Inspector, resume flow, and synced Mobile Feel / Lighting settings verified.")

        # 10.6 Verify v6.0 Three Playable Mech Classes: Switching, Combat Mechanics, HUD Shield Bar & Save Persistence
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_selector("#hubOverlay:not(.hidden)")
        assert page.locator("#classGrid .class-card").count() == 3, "Expected 3 playable class cards on Hub"

        # Verify normalizeSave backward compatibility & invalid class sanitization
        norm_cls_legacy = page.evaluate("() => window.__HB_TEST__.normalizeSave({ coins: 300 })")
        assert norm_cls_legacy["playerClass"] == "sniper", f"Expected legacy default class 'sniper', got {norm_cls_legacy['playerClass']}"
        norm_cls_bad = page.evaluate("() => window.__HB_TEST__.normalizeSave({ playerClass: 'INVALID_CLASS' })")
        assert norm_cls_bad["playerClass"] == "sniper", f"Expected invalid class fallback 'sniper', got {norm_cls_bad['playerClass']}"

        # 10.6.0 Armory shows gold "★ 職業專精 +25%" tag on exactly the 4 mastery weapons of the active class
        for cls_id, wids in (("vanguard", [2, 6, 8, 10]), ("berserker", [0, 3, 5, 9]), ("sniper", [1, 4, 7, 11])):
            page.click(f'#classGrid .class-card[data-class="{cls_id}"]')
            page.click("#btnOpenArmory")
            page.wait_for_selector("#armoryOverlay:not(.hidden)")
            tags = page.locator("#weaponUpgGrid .mastery-tag")
            assert tags.count() == 4, f"{cls_id}: expected 4 mastery tags, got {tags.count()}"
            assert "★ 職業專精 +25%" in tags.first.inner_text()
            for wid in wids:
                assert page.locator(f'#weaponUpgGrid [data-wcard="{wid}"] .mastery-tag').count() == 1, f"{cls_id}: weapon {wid} missing mastery tag"
            page.click("#btnCloseArmory")
            page.wait_for_selector("#armoryOverlay.hidden", state="attached")
        print("  ✓ Armory mastery tags follow active class (4 gold tags per class).")

        # 10.6a Ghost Sniper (sniper): select, persist, enter combat, verify HUD & 2s hologram decoy + extended dash
        page.click('#classGrid .class-card[data-class="sniper"]')
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_selector('#classGrid .class-card[data-class="sniper"].sel')
        assert page.evaluate("() => window.__HB_TEST__.getSave().playerClass") == "sniper"
        page.click("#btnStartStage")
        page.wait_for_selector("#hud:not(.hidden)")
        assert "幽靈狙擊者" in page.locator("#hudClassTag").inner_text()
        assert page.locator("#hudShieldRow.hidden").count() == 1, "Sniper should not show personal shield bar"
        sniper_res = page.evaluate("() => window.__HB_TEST__.simulateClassTest('sniper')")
        assert sniper_res and sniper_res["hasDecoyImmediate"] is True and sniper_res["decoyLifeImmediate"] == 3.0, f"Sniper 3s decoy failed: {sniper_res}"
        assert sniper_res["dashDist"] > 150, f"Sniper extended dash too short: {sniper_res}"

        mastery_sniper = [page.evaluate(f"() => window.__HB_TEST__.masteryProbe({i})") for i in range(12)]
        assert_mastery("sniper", mastery_sniper, [4, 7, 1, 11], proj_bonus=1.20)
        hunt = page.evaluate("() => window.__HB_TEST__.huntMarkProbe()")
        assert hunt and hunt["pickedHighest"] is True and hunt["aHit"] is True and hunt["aCrit"] is True and hunt["pierced"] is True and hunt["interval"] == 4.0, f"Hunter's Mark (highest-HP lock / forced crit / pierce) failed: {hunt}"
        blind = page.evaluate("() => window.__HB_TEST__.blindProbe()")
        assert blind and blind["lifeStart"] == 3.0 and blind["blinded"] is True and blind["decoyGone"] is True, f"Decoy 3s self-detonation blind failed: {blind}"
        print("  ✓ Sniper: mastery +25% / +20% proj, Hunter's Mark crit+pierce, 3s decoy blind verified.")

        # 10.6b Inferno Berserker (berserker): select, persist across reload, enter combat, verify blade wave + bullet slice + flame ram
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_selector("#hubOverlay:not(.hidden)")
        page.click('#classGrid .class-card[data-class="berserker"]')
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_selector('#classGrid .class-card[data-class="berserker"].sel')
        assert page.evaluate("() => window.__HB_TEST__.getSave().playerClass") == "berserker"
        page.click("#btnStartStage")
        page.wait_for_selector("#hud:not(.hidden)")
        assert "煉獄狂戰士" in page.locator("#hudClassTag").inner_text()
        assert page.locator("#hudShieldRow.hidden").count() == 1, "Berserker should not show personal shield bar"
        berk_res = page.evaluate("() => window.__HB_TEST__.simulateClassTest('berserker')")
        assert berk_res and berk_res["wavesSpawned"] >= 1 and berk_res["eBulletsAfterSlash"] == 0 and berk_res["rammedEnemy"] is True, f"Berserker mechanics failed: {berk_res}"

        mastery_berk = [page.evaluate(f"() => window.__HB_TEST__.masteryProbe({i})") for i in range(12)]
        assert_mastery("berserker", mastery_berk, [0, 3, 5, 9])
        stack = page.evaluate("() => window.__HB_TEST__.berserkerStackProbe()")
        assert stack and abs(stack["steps"][0] - 0.08) < 1e-6 and abs(stack["maxBonus"] - 0.40) < 1e-6 and stack["stacks"] == 5, f"Berserker +40% kill stacks failed: {stack}"
        assert berk_res["shieldGained"] > 0 and berk_res["meteorFired"] is True, f"Berserker blade->shield / flame meteor failed: {berk_res}"
        print("  ✓ Berserker: mastery +25%, 160° bullet-slice -> shield, kill stacks +40%, flame meteor verified.")

        # 10.6c Aegis Vanguard (vanguard): select, persist across reload, enter combat, verify HUD shield bar + absorb + 6s regen + 5.4s drone overload
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_selector("#hubOverlay:not(.hidden)")
        page.click('#classGrid .class-card[data-class="vanguard"]')
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_selector('#classGrid .class-card[data-class="vanguard"].sel')
        assert page.evaluate("() => window.__HB_TEST__.getSave().playerClass") == "vanguard"
        page.click("#btnStartStage")
        page.wait_for_selector("#hud:not(.hidden)")
        assert "聖盾戰術官" in page.locator("#hudClassTag").inner_text()
        page.wait_for_selector("#hudShieldRow:not(.hidden)")
        van_res = page.evaluate("() => window.__HB_TEST__.simulateClassTest('vanguard')")
        assert van_res and van_res["maxSh"] > 0 and van_res["shAfterHit"] < van_res["shBefore"] and van_res["hpAfterHit"] == van_res["hpBefore"], f"Vanguard shield absorb failed: {van_res}"
        assert van_res["delayAfterHit"] == 6.0 and van_res["shAfterRegen"] > van_res["shAfterHit"], f"Vanguard 6s shield regen failed: {van_res}"
        assert van_res["ovDur"] == 6.0, f"Vanguard +50% drone overload duration failed: {van_res}"
        assert van_res["maxHp"] > berk_res["maxHp"] > sniper_res["maxHp"], f"Expected HP ordering Vanguard > Berserker > Sniper: {van_res['maxHp']}, {berk_res['maxHp']}, {sniper_res['maxHp']}"
        mastery_van = [page.evaluate(f"() => window.__HB_TEST__.masteryProbe({i})") for i in range(12)]
        assert_mastery("vanguard", mastery_van, [6, 2, 8, 10], elem_bonus=1.40)
        orb = page.evaluate("() => window.__HB_TEST__.orbitalProbe()")
        assert orb and orb["queued"] >= 1 and orb["enemyDamaged"] is True, f"Orbital laser bombardment on weapon swap failed: {orb}"
        assert van_res["droneCount"] == 2 and van_res["ov2"] == 6.0, f"Tactician must deploy 2 drones sharing +50% overload: {van_res}"
        assert van_res["reflected"] >= 1, f"Hex shield reflect failed: {van_res}"
        print("  ✓ Tactician: mastery +25%, +40% elemental combo, dual drones (+50% overload), hex reflect, orbital laser verified.")
        print("  ✓ Three Playable Mech Classes (Sniper / Berserker / Vanguard) switching, combat mechanics, HUD shield & save persistence verified.")

        # 11. Verify Mobile Small-Screen (390x664) UI vertical scrolling & Audio unlock/visibility resume
        context.close()
        mobile_ctx = browser.new_context(
            viewport={"width": 390, "height": 664},
            has_touch=True,
            is_mobile=True,
        )
        mobile_ctx.set_default_timeout(15000)
        m_page = mobile_ctx.new_page()
        m_page.on("console", lambda msg: console_errors.append(f"[mobile console.{msg.type}] {msg.text}") if msg.type == "error" else None)
        m_page.on("pageerror", lambda err: page_errors.append(f"[mobile pageerror] {err}"))
        m_page.goto(base_url, wait_until="networkidle")
        m_page.wait_for_selector("#hubOverlay:not(.hidden)")

        scroll_check = m_page.evaluate(
            """() => {
              const overlay = document.getElementById('hubOverlay');
              const panel = overlay.querySelector('.panel');
              const startBtn = document.getElementById('btnStartStage');
              const clsCard = document.querySelector('#classGrid .class-card');
              const ovStyle = getComputedStyle(overlay);
              const pnStyle = getComputedStyle(panel);
              const btnStyle = getComputedStyle(startBtn);
              const clsStyle = clsCard ? getComputedStyle(clsCard) : null;
              const canScroll = panel.scrollHeight > panel.clientHeight;
              const noHorizOverflow = panel.scrollWidth <= panel.clientWidth + 2;
              panel.scrollTop = panel.scrollHeight;
              const scrolledTop = panel.scrollTop;
              return {
                ovOverflowY: ovStyle.overflowY,
                pnOverflowY: pnStyle.overflowY,
                pnTouchAction: pnStyle.touchAction,
                btnTouchAction: btnStyle.touchAction,
                clsTouchAction: clsStyle ? clsStyle.touchAction : '',
                noHorizOverflow,
                canScroll,
                scrolledTop
              };
            }"""
        )
        assert scroll_check["pnOverflowY"] == "auto" and "pan-y" in scroll_check["pnTouchAction"], f"Hub panel scroll CSS invalid: {scroll_check}"
        assert scroll_check["btnTouchAction"] != "none", f"Hub button locked by touch-action: none: {scroll_check}"
        assert "pan-y" in scroll_check["clsTouchAction"], f"Class card missing pan-y touch-action: {scroll_check}"
        assert scroll_check["noHorizOverflow"], f"Hub panel overflowed horizontally on 390x664 mobile: {scroll_check}"
        assert scroll_check["canScroll"] and scroll_check["scrolledTop"] > 0, f"Hub panel did not scroll on 390x664 mobile: {scroll_check}"

        # Open Armory on mobile, verify scrolling to bottom weapon cards (12 weapons + subweapon loadout) & audio unlock on tap
        m_page.click("#btnOpenArmory")
        m_page.wait_for_selector("#armoryOverlay:not(.hidden)")
        arm_scroll = m_page.evaluate(
            """() => {
              const panel = document.querySelector('#armoryOverlay .panel');
              const subCard = document.querySelector('#subWeaponGrid .subw-card');
              const wCard = document.querySelector('#weaponUpgGrid .wupg-card');
              panel.scrollTop = panel.scrollHeight;
              document.dispatchEvent(new Event('visibilitychange'));
              window.dispatchEvent(new Event('pageshow'));
              window.dispatchEvent(new Event('focus'));
              return {
                canScroll: panel.scrollHeight > panel.clientHeight,
                scrolledTop: panel.scrollTop,
                noHorizOverflow: panel.scrollWidth <= panel.clientWidth + 2,
                subTouchAction: subCard ? getComputedStyle(subCard).touchAction : '',
                wTouchAction: wCard ? getComputedStyle(wCard).touchAction : '',
                wCount: document.querySelectorAll('#weaponUpgGrid .wupg-card').length,
                subCount: document.querySelectorAll('#subWeaponGrid .subw-card').length,
                audioState: window.__HB_TEST__.getAudioState()
              };
            }"""
        )
        assert arm_scroll["wCount"] == 12 and arm_scroll["subCount"] == 6, f"Unexpected mobile Armory card counts: {arm_scroll}"
        assert "pan-y" in arm_scroll["subTouchAction"] and "pan-y" in arm_scroll["wTouchAction"], f"Armory cards missing pan-y: {arm_scroll}"
        assert arm_scroll["noHorizOverflow"], f"Armory overflowed horizontally on 390x664 mobile: {arm_scroll}"
        assert arm_scroll["canScroll"] and arm_scroll["scrolledTop"] > 0, f"Armory panel did not scroll on mobile: {arm_scroll}"
        assert arm_scroll["audioState"] != "uninitialized", f"AudioContext did not initialize on mobile tap: {arm_scroll}"
        m_page.click("#btnCloseArmory")
        m_page.click("#btnOpenBounty")
        m_page.wait_for_selector("#bountyOverlay:not(.hidden)")
        bounty_scroll = m_page.evaluate(
            """() => {
              const panel = document.querySelector('#bountyOverlay .panel');
              panel.scrollTop = panel.scrollHeight;
              return { canScroll: panel.scrollHeight > panel.clientHeight, scrolledTop: panel.scrollTop };
            }"""
        )
        assert bounty_scroll["canScroll"] and bounty_scroll["scrolledTop"] > 0, f"Bounty panel did not scroll on mobile: {bounty_scroll}"
        mobile_ctx.close()
        print("  ✓ Mobile small-screen (390x664) Hub/Armory/Bounty vertical scrolling & Audio unlock/resume verified.")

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
