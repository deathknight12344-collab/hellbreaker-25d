#!/usr/bin/env python3
"""
HELLBREAKER 2.5D (v6.4) Automated Verification Suite
1. Static compliance checks against GAME_RULES.md & v6.4 architecture invariants
2. Local static HTTP server simulating a GitHub Pages subpath (/hellbreaker-25d/)
3. Real headless browser verification:
   - Step 1 -> Step 2 (swipe/switch all 3 classes, verify ./assets/portraits/*.jpg loaded with zero 404s)
   - Step 3 (locked primary, 6-choose-2 subweapons + gold compatibility badges, 2-choose-1 ultimate, difficulty)
   - Step 4 (deployment summary & confirm deploy into combat)
   - Isolated multi-touch (#joyZone, #lookZone, #btnDash, #btnSub1, #btnSub2, #btnUlt, #btnFire)
   - HUD dynamic helmet avatar, 0.4s Ultimate Cut-in, 6 subweapons & synergies, 3 classes, single-run continue
   - Boss Rush & boss kill single-lock, VFX hard caps, legacy save migration, portrait guidance overlay
   - Zero console errors, zero page errors, zero HTTP >= 400 requests.
"""

from __future__ import annotations

import functools
import http.server
import os
import re
import socketserver
import sys
import threading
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
    "assets/portraits/ghost.jpg",
    "assets/portraits/berserker.jpg",
    "assets/portraits/tactician.jpg",
]


def run_static_checks() -> None:
    print("[1/3] Running static GAME_RULES.md & v6.4 compliance checks...")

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

    # 2. Verify index.html uses relative paths and has no inline <style>
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    assert 'href="./css/style.css"' in html, "index.html must reference ./css/style.css"
    assert 'src="./js/game.js"' in html, "index.html must reference ./js/game.js"
    assert "<style>" not in html, "index.html should not contain inline <style> blocks"

    # 3. Verify core engineering invariants & v6.4 symbols
    game_js = (ROOT / "js/game.js").read_text(encoding="utf-8")
    bosses_js = (ROOT / "js/bosses.js").read_text(encoding="utf-8")
    vfx_js = (ROOT / "js/vfx.js").read_text(encoding="utf-8")
    audio_js = (ROOT / "js/audio.js").read_text(encoding="utf-8")
    style_css = (ROOT / "css/style.css").read_text(encoding="utf-8")
    config_js = (ROOT / "js/config.js").read_text(encoding="utf-8")

    assert "t.identifier" in game_js and "joy.id" in game_js and "lookTouch.id" in game_js, "Missing touch.identifier joystick/look isolation"
    assert "moveWithWallSlide" in game_js, "Missing separate-axis wall-slide collision"
    assert "rawDt" in game_js and "simDt" in game_js, "Missing rawDt / simDt separation"
    assert "rawDt" in bosses_js and "simDt" in bosses_js, "Missing rawDt / simDt separation in bosses.js"
    assert "Math.min(window.devicePixelRatio || 1, 1.25)" in game_js, "Missing DPR 1.25 cap"
    assert "floorCache" in vfx_js, "Missing offscreen floorCache"
    assert "LOOKAHEAD_MS" in audio_js and "pointerdown" in audio_js and "visibilitychange" in audio_js, "audio.js v5.1 Lookahead core must remain intact"
    assert "-webkit-overflow-scrolling: touch" in style_css and "touch-action: pan-y" in style_css, "Missing mobile overlay vertical scrolling CSS"
    assert "bossKillLocked" in game_js and "stageSettled" in game_js, "Missing boss death single-lock flags"
    assert "MAX_BEAMS" in vfx_js and "MAX_PORTALS" in vfx_js and "MAX_FLASH_GLOWS" in vfx_js, "Missing VFX hard cap constants"

    # v6.4 & v6.5 specific checks
    for cls_id in ("'ghost'", "'berserker'", "'tactician'"):
        assert cls_id in config_js, f"Missing class {cls_id} in config.js"
    for portrait in ("./assets/portraits/ghost.jpg", "./assets/portraits/berserker.jpg", "./assets/portraits/tactician.jpg"):
        assert portrait in config_js, f"Missing portrait path {portrait} in config.js"
    for sub_id in ("plasma_grenade", "rail_dart", "homing_missiles", "lava_mine", "sentry_turret", "cryo_wave"):
        assert sub_id in config_js, f"Missing subweapon {sub_id} in config.js"
    for el_id in ("lobbyStep1", "lobbyStep2", "lobbyStep3", "lobbyStep4", "hudAvatar", "ultCutin", "lookZone", "portraitHintOverlay"):
        assert f'id="{el_id}"' in html, f"Missing #{el_id} in index.html"
    assert "drawFirstPersonWeaponOverlay" in vfx_js and "drawSentryTurret" in vfx_js and "drawSanctuaryField" in vfx_js
    for sym in ("addHitIndicator", "triggerCornerGlow", "addDamageText", "drawCrosshairReticle", "drawOrbitalPlasmaBeam", "drawGrenade"):
        assert sym in vfx_js, f"Missing v6.5 VFX symbol {sym} in vfx.js"
    # Performance invariant: never use dynamic ctx.shadowBlur in combat loops
    assert not re.search(r"\.shadowBlur\b", game_js) and not re.search(r"\.shadowBlur\b", vfx_js), "Forbidden .shadowBlur usage detected in combat loop (game.js / vfx.js)"

    # v6.7 specific checks
    assert "CAMPAIGN_ROOMS" in config_js and "aegis" in config_js, "Missing v6.7 CAMPAIGN_ROOMS or aegis upgrade in config.js"
    assert "enterRoom" in game_js and "waveTelegraphs" in game_js and "roomPortal" in game_js, "Missing v6.7 12-room flow symbols in game.js"

    print("  ✓ All static GAME_RULES.md, v6.4, v6.5 & v6.7 compliance checks passed.")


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
        context.set_default_timeout(15000)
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

        # 1. Step 1: Load Hub under GitHub Pages subpath & verify Continue disabled + Core Upgrade modal
        page.goto(base_url, wait_until="networkidle")
        page.wait_for_selector("#hubOverlay:not(.hidden)")
        page.wait_for_selector("#lobbyStep1:not(.hidden)")
        page.wait_for_function("() => Boolean(window.__HB_TEST__)")
        assert page.locator("#btnContinueRun").is_disabled(), "Continue button should be disabled without run save"

        # Open Core Upgrade modal, claim coins, upgrade HP/ATK/CDR/SPD
        page.click("#btnOpenCoreUpgrade")
        page.wait_for_selector("#armoryOverlay:not(.hidden)")
        page.click("#btnGiveCoins")
        assert int(page.locator("#armCoins").inner_text().strip()) >= 5200
        page.click('#armoryGrid button[data-k="tier"]')
        page.click('#armoryGrid button[data-k="dmg"]')
        page.click('#armoryGrid button[data-k="cdr"]')
        page.click('#armoryGrid button[data-k="spd"]')
        page.click('#armoryGrid button[data-k="aegis"]')
        page.click("#btnCloseArmory")
        page.wait_for_selector("#armoryOverlay.hidden", state="attached")
        print("  ✓ Step 1 Title, disabled Continue Run, and 5-stat Core Upgrade modal (incl. aegis) verified.")

        # 2. Step 2: Class Carousel — swipe & arrow switch across all 3 classes and verify ./assets/portraits/*.jpg loaded cleanly
        page.click("#btnNewRun")
        page.wait_for_selector("#lobbyStep2:not(.hidden)")
        page.wait_for_selector("#classCarouselTrack .class-slide")
        assert page.locator("#classCarouselTrack .class-slide").count() == 3, "Expected 3 class slides"

        # Verify all 3 portrait <img> elements loaded without broken images
        portraits_ok = page.evaluate(
            """() => {
              const imgs = Array.from(document.querySelectorAll('#classCarouselTrack img.class-portrait-img'));
              return imgs.map(img => ({
                src: img.getAttribute('src'),
                complete: img.complete,
                naturalWidth: img.naturalWidth,
                naturalHeight: img.naturalHeight
              }));
            }"""
        )
        assert len(portraits_ok) == 3, f"Expected 3 portrait imgs, got {portraits_ok}"
        for info in portraits_ok:
            assert info["complete"] and info["naturalWidth"] > 0 and info["naturalHeight"] > 0, f"Broken portrait image: {info}"

        # Test touch swipe left on carousel -> ghost -> berserker
        assert page.evaluate("() => window.__HB_TEST__.getSave().playerClass") == "ghost"
        page.evaluate(
            """() => {
              const vp = document.getElementById('classCarouselViewport');
              const tStart = new Touch({ identifier: 1, target: vp, clientX: 600, clientY: 260 });
              const tEnd = new Touch({ identifier: 1, target: vp, clientX: 380, clientY: 265 });
              vp.dispatchEvent(new TouchEvent('touchstart', { touches: [tStart], changedTouches: [tStart] }));
              vp.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [tEnd] }));
            }"""
        )
        assert page.evaluate("() => window.__HB_TEST__.getSave().playerClass") == "berserker", "Swipe left did not advance to berserker"

        # Arrow next -> tactician, arrow next -> wraps to ghost
        page.click("#btnClassNext")
        assert page.evaluate("() => window.__HB_TEST__.getSave().playerClass") == "tactician"
        page.click("#btnClassNext")
        assert page.evaluate("() => window.__HB_TEST__.getSave().playerClass") == "ghost"
        # Verify Step 2 portrait uses object-fit: contain (uncropped full 16:9 display)
        obj_fit = page.evaluate("() => getComputedStyle(document.querySelector('.class-portrait-img')).objectFit")
        assert obj_fit == "contain", f"Expected Step 2 portrait object-fit contain, got: {obj_fit}"
        print("  ✓ Step 2 Class Carousel (touch swipe + arrows + full contain portraits) verified.")

        # 3. Step 3: Loadout — Locked Primary, 12-choose-2 Subweapons with gold synergy badge, 2-choose-1 Ultimate, Starting Stage Selector
        page.click("#btnStep2Next")
        page.wait_for_selector("#lobbyStep3:not(.hidden)")
        assert "高能綠光電漿狙擊砲" in page.locator("#step3LockedBanner").inner_text()
        assert page.locator("#subWeaponPool .sub-card").count() == 12, "Expected 12 subweapon cards"
        assert page.locator("#subWeaponPool .sub-card.compat").count() == 4, "Expected 4 class-compatible subweapons"
        assert "相容強化" in page.locator("#subWeaponPool .sub-card.compat").first.inner_text()
        assert page.locator("#ultPool .ult-card").count() == 2, "Expected 2 exclusive ultimates"
        assert page.locator("#stageSelectRow .stage-pill").count() == 12, "Expected 12 stage pills"
        assert page.locator("#stageSelectRow .stage-pill.locked").count() == 11, "Expected 11 locked stages initially"

        # Select 2 subweapons & ultimate & test difficulty toggle
        page.click('#subWeaponPool .sub-card[data-sub-id="emp_pulse"]')
        page.click('#subWeaponPool .sub-card[data-sub-id="plasma_grenade"]')
        page.click('#subWeaponPool .sub-card[data-sub-id="rail_dart"]')
        assert page.evaluate("() => window.__HB_TEST__.getSave().subLoadout") == ["plasma_grenade", "rail_dart"]
        page.click('#ultPool .ult-card[data-ult-id="orbital_plasma"]')
        page.click("#btnDiffNight")
        page.click("#btnDiffNorm")
        print("  ✓ Step 3 Loadout (locked primary, 12-choose-2 subweapons + gold compat badge, 12-stage selector) verified.")

        # 4. Step 4: Deployment Summary Confirmation -> Enter Combat
        page.click("#btnStep3Next")
        page.wait_for_selector("#lobbyStep4:not(.hidden)")
        summary_txt = page.locator("#deploySummaryWrap").inner_text()
        assert "幽靈狙擊者" in summary_txt and "電漿集束手雷" in summary_txt and "高壓磁軌穿甲針" in summary_txt and "軌道電漿殲滅砲" in summary_txt
        page.click("#btnConfirmDeploy")
        page.wait_for_selector("#hud:not(.hidden)")
        page.wait_for_selector("#hubOverlay.hidden", state="attached")
        act_txt = page.locator("#actTxt").inner_text()
        assert "第 1/12 大關 - 第 1/3 小關" in act_txt, f"Unexpected 12x3 HUD label: {act_txt}"
        print("  ✓ Step 4 Deployment Summary & 12x3 Stage HUD verified.")

        # Verify v6.8 Action Button Size Hierarchy (#btnFire > #btnUlt > #btnSub1/#btnSub2) & HUD Mute/Pause
        btn_areas = page.evaluate(
            """() => {
              const area = (id) => {
                const r = document.getElementById(id).getBoundingClientRect();
                return r.width * r.height;
              };
              const hudRight = document.querySelector('.hud-right-top').getBoundingClientRect();
              return {
                fire: area('btnFire'), ult: area('btnUlt'),
                sub1: area('btnSub1'), sub2: area('btnSub2'), dash: area('btnDash'),
                hudOverflow: hudRight.right > window.innerWidth + 2
              };
            }"""
        )
        assert btn_areas["fire"] > btn_areas["ult"] > btn_areas["sub1"], f"Button size hierarchy failed: {btn_areas}"
        assert btn_areas["ult"] > btn_areas["sub2"], f"Button size hierarchy failed: {btn_areas}"
        assert not btn_areas["hudOverflow"], f"HUD right-top overflowed viewport: {btn_areas}"
        page.click("#btnMute")
        page.click("#btnMute")
        page.click("#btnPause")
        page.wait_for_selector("#pauseOverlay:not(.hidden)")
        page.click("#btnPauseResume")
        page.wait_for_selector("#pauseOverlay.hidden", state="attached")
        print("  ✓ v6.8 Action Button Size Hierarchy (#btnFire > #btnUlt > #btnSub1/#btnSub2), HUD non-overflow & Pause/Mute verified.")

        # 5. In-Combat HUD Avatar, Isolated Multi-Touch (#joyZone, #lookZone, #btnDash, #btnSub1, #btnSub2), Directional Hit Indicator & 0.4s Ult Cut-in
        avatar_bg = page.evaluate("() => getComputedStyle(document.getElementById('hudAvatar')).backgroundImage")
        assert "ghost.jpg" in avatar_bg, f"HUD avatar missing ghost portrait: {avatar_bg}"

        # Test isolated multi-touch: left joystick + right blank twin-stick aim + skill buttons (Dash, Sub1, Sub2)
        mt_res = page.evaluate(
            """() => {
              const joyZone = document.getElementById('joyZone');
              const lookZone = document.getElementById('lookZone');
              const btnDash = document.getElementById('btnDash');
              const btnSub1 = document.getElementById('btnSub1');
              const btnSub2 = document.getElementById('btnSub2');
              const angBefore = window.__HB_TEST__.getState().player.ang;

              // Left finger on joystick
              const j1 = new Touch({ identifier: 101, target: joyZone, clientX: 120, clientY: 320 });
              const j1m = new Touch({ identifier: 101, target: joyZone, clientX: 165, clientY: 300 });
              joyZone.dispatchEvent(new TouchEvent('touchstart', { touches: [j1], changedTouches: [j1], cancelable: true }));
              joyZone.dispatchEvent(new TouchEvent('touchmove', { touches: [j1m], changedTouches: [j1m], cancelable: true }));

              // Right finger twin-stick aim drag in blank lookZone
              const l1 = new Touch({ identifier: 202, target: lookZone, clientX: 600, clientY: 220 });
              const l1m = new Touch({ identifier: 202, target: lookZone, clientX: 660, clientY: 300 });
              lookZone.dispatchEvent(new TouchEvent('touchstart', { touches: [j1m, l1], changedTouches: [l1], cancelable: true }));
              lookZone.dispatchEvent(new TouchEvent('touchmove', { touches: [j1m, l1m], changedTouches: [l1m], cancelable: true }));
              lookZone.dispatchEvent(new TouchEvent('touchend', { touches: [j1m], changedTouches: [l1m], cancelable: true }));
              const angAfterLook = window.__HB_TEST__.getState().player.ang;

              // Tap Dash, Sub1, Sub2 buttons (must NOT trigger lookZone angle jump)
              const tDash = new Touch({ identifier: 301, target: btnDash, clientX: 840, clientY: 490 });
              const tSub1 = new Touch({ identifier: 302, target: btnSub1, clientX: 780, clientY: 430 });
              const tSub2 = new Touch({ identifier: 303, target: btnSub2, clientX: 830, clientY: 370 });
              btnDash.dispatchEvent(new TouchEvent('touchstart', { touches: [j1m, tDash], changedTouches: [tDash], cancelable: true }));
              btnSub1.dispatchEvent(new TouchEvent('touchstart', { touches: [j1m, tSub1], changedTouches: [tSub1], cancelable: true }));
              btnSub2.dispatchEvent(new TouchEvent('touchstart', { touches: [j1m, tSub2], changedTouches: [tSub2], cancelable: true }));
              joyZone.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [j1m], cancelable: true }));

              const st = window.__HB_TEST__.getState().player;
              return {
                angBefore, angAfterLook, angAfterBtns: st.ang,
                dashCd: st.dashCd, sub1Cd: st.sub1Cd, sub2Cd: st.sub2Cd, invuln: st.invuln
              };
            }"""
        )
        assert abs(mt_res["angAfterLook"] - mt_res["angBefore"]) > 0.2, f"Right lookZone twin-stick aim did not rotate: {mt_res}"
        assert abs(mt_res["angAfterBtns"] - mt_res["angAfterLook"]) < 0.05, f"Skill button tap caused view jump: {mt_res}"
        assert mt_res["dashCd"] > 0 and mt_res["sub1Cd"] > 0 and mt_res["sub2Cd"] > 0, f"Skill button cooldowns did not trigger: {mt_res}"
        assert mt_res["invuln"] >= 0.24, f"Dash invuln frames missing: {mt_res}"

        # Test HUD Avatar hit flash + directional hit indicator from off-screen attacker + ult-ready glow + 0.4s Ult Cut-in
        page.evaluate("() => window.__HB_TEST__.setUltReady()")
        assert page.locator("#hudAvatar.ult-ready").count() == 1, "HUD avatar should glow when Ult is ready"
        assert page.locator("#btnUlt.ready").count() == 1, "#btnUlt should have .ready class when Ult is ready"

        page.click("#btnUlt")
        page.wait_for_selector("#ultCutin:not(.hidden)")
        page.evaluate("() => window.__HB_TEST__.tickSim(12, 0.05)")
        page.wait_for_selector("#ultCutin.hidden", state="attached")

        hit_offscreen = page.evaluate("() => window.__HB_TEST__.hitPlayerTest(40, 20, 20)")
        assert page.locator("#hudAvatar.hit").count() == 1, "HUD avatar should flash/shake on hit"
        assert hit_offscreen["hitIndicators"] >= 1, f"Directional hit indicator did not trigger: {hit_offscreen}"
        print("  ✓ Multi-touch isolation, HUD Avatar states, directional hit indicator & 0.4s Ult Cut-in verified.")

        # 6. Verify Ghost Primary Physics, Subweapons (plasma_grenade parabolic 3-cluster + rail_dart) & Both Ultimates
        ghost_pri = page.evaluate("() => window.__HB_TEST__.testClassPrimaryPhysics()")
        assert ghost_pri["recoilAfterShot"] > 0.5, f"Ghost barrel recoil missing: {ghost_pri}"
        assert ghost_pri["piercedHits"] >= 2, f"Ghost regular shot should pierce up to 2 enemies: {ghost_pri}"
        assert ghost_pri["sawHitstop"] >= 0.03, f"Ghost charged railgun should trigger 35ms hitstop: {ghost_pri}"
        assert ghost_pri["vfxTexts"] > 0, f"Ghost semantic damage texts not rendered: {ghost_pri}"

        sub_pg = page.evaluate("() => window.__HB_TEST__.spawnDummyAndTestSub('plasma_grenade')")
        assert sub_pg["grenadeSpawned"] >= 1 and sub_pg["dmgDealt"] > 0 and sub_pg["plasmaVuln"] > 0, f"Ghost plasma_grenade synergy failed: {sub_pg}"
        sub_rd = page.evaluate("() => window.__HB_TEST__.spawnDummyAndTestSub('rail_dart')")
        assert sub_rd["dmgDealt"] > 0, f"rail_dart failed: {sub_rd}"

        ghost_ults = page.evaluate("() => window.__HB_TEST__.testAllUltimates()")
        assert ghost_ults["orbital_plasma"]["orbitalActive"] and ghost_ults["orbital_plasma"]["dmgDealt"] > 0, f"Ghost orbital_plasma failed: {ghost_ults}"
        assert ghost_ults["phantom_overdrive"]["ovTime"] > 6.5, f"Ghost phantom_overdrive failed: {ghost_ults}"
        print("  ✓ Ghost Sniper primary physics (pierce/recoil/charge 35ms hitstop), subweapons & both ultimates verified.")

        # 6.5 (v6.8) Verify 12x3 Stage Clear -> 3-Choice Boon Draft -> Portal Advance to 1-2 -> Page Reload -> Step 1 Continue Run!
        act_txt_r1 = page.locator("#actTxt").inner_text()
        assert "第 1/12 大關 - 第 1/3 小關" in act_txt_r1, f"Expected Stage 1-1 HUD, got: {act_txt_r1}"
        clr_res = page.evaluate("() => window.__HB_TEST__.clearCurrentRoom()")
        assert clr_res["ok"] and clr_res["boonCards"] == 3, f"Room clear did not trigger 3-choice Boon Draft: {clr_res}"
        page.wait_for_selector("#runeOverlay:not(.hidden)")
        picked_boon_id = page.locator("#runeGrid .rune-card").first.get_attribute("data-id")
        page.locator("#runeGrid .rune-card").first.click()
        page.wait_for_selector("#runeOverlay.hidden", state="attached")

        rs_after_boon = page.evaluate("() => window.__HB_TEST__.getRoomState()")
        assert rs_after_boon["hasPortal"] and rs_after_boon["runRunes"].get(picked_boon_id), f"Boon apply or portal open failed: {rs_after_boon}"
        adv_res = page.evaluate("() => window.__HB_TEST__.enterRoomPortal()")
        assert adv_res["ok"] and adv_res["roomIdx"] == 1 and "第 1/12 大關 - 第 2/3 小關" in adv_res["actTxt"], f"Portal did not advance to Stage 1-2: {adv_res}"

        # Reload page completely -> Verify Step 1 "繼續進度" is enabled and restores Stage 1-2 + saved boon!
        page.reload(wait_until="networkidle")
        page.wait_for_selector("#hubOverlay:not(.hidden)")
        page.wait_for_selector("#lobbyStep1:not(.hidden)")
        page.wait_for_function("() => Boolean(window.__HB_TEST__)")
        assert not page.locator("#btnContinueRun").is_disabled(), "Continue Run should be enabled after page reload"
        assert "第 1/12 大關 - 第 2/3 小關" in page.locator("#continueRunHint").inner_text(), f"Continue hint missing Stage 1-2: {page.locator('#continueRunHint').inner_text()}"
        page.click("#btnContinueRun")
        page.wait_for_selector("#hud:not(.hidden)")
        restored_rs = page.evaluate("() => window.__HB_TEST__.getRoomState()")
        assert restored_rs["roomIdx"] == 1 and restored_rs["runRunes"].get(picked_boon_id), f"Reloaded Continue Run did not restore Stage 1-2 & boon: {restored_rs}"
        print("  ✓ v6.8 12x3 Stage Clear -> Boon Draft -> Portal Advance -> Page Reload -> Continue Run verified.")

        # 7. Verify Berserker & Tactician classes (primary physics, subweapon synergies & all ultimates)
        for cls_id, ult_id in [("berserker", "bloodrage_avatar"), ("tactician", "swarm_protocol")]:
            page.click("#btnPause")
            page.wait_for_selector("#pauseOverlay:not(.hidden)")
            page.click("#btnPauseHub")
            page.wait_for_selector("#hubOverlay:not(.hidden)")
            page.click("#btnNewRun")
            page.wait_for_selector("#lobbyStep2:not(.hidden)")
            while page.evaluate("() => window.__HB_TEST__.getSave().playerClass") != cls_id:
                page.click("#btnClassNext")
            page.click("#btnStep2Next")
            page.wait_for_selector("#lobbyStep3:not(.hidden)")
            page.click(f'#ultPool .ult-card[data-ult-id="{ult_id}"]')
            page.click("#btnStep3Next")
            page.wait_for_selector("#lobbyStep4:not(.hidden)")
            page.click("#btnConfirmDeploy")
            page.wait_for_selector("#hud:not(.hidden)")

            pri_res = page.evaluate("() => window.__HB_TEST__.testClassPrimaryPhysics()")
            ults_res = page.evaluate("() => window.__HB_TEST__.testAllUltimates()")

            if cls_id == "berserker":
                assert pri_res["steps"] == [0, 1, 2], f"Berserker 3-step combo failed: {pri_res}"
                assert pri_res["wavesAfter1"] >= 1, f"Berserker mid-range flame wave missing: {pri_res}"
                assert pri_res["knockbackOnHeavy"] > 20, f"Berserker 3rd-hit heavy knockback missing: {pri_res}"
                assert pri_res["normalKillHeal"] == 8 and pri_res["burnKillHeal"] == 16, f"Berserker 8/16 HP kill lifesteal failed: {pri_res}"
                assert pri_res["cornerGlowActive"], f"Berserker lava 4-corner glow missing: {pri_res}"
                assert pri_res["vfxTexts"] > 0, f"Berserker floating damage/heal texts missing: {pri_res}"

                sub_hm = page.evaluate("() => window.__HB_TEST__.spawnDummyAndTestSub('homing_missiles')")
                assert sub_hm["dmgDealt"] > 0 and sub_hm["burnTimer"] > 0, f"Berserker homing_missiles burn synergy failed: {sub_hm}"
                sub_lm = page.evaluate("() => window.__HB_TEST__.spawnDummyAndTestSub('lava_mine')")
                assert sub_lm["zoneCount"] >= 1 and sub_lm["zoneR"] >= 130 and sub_lm["slowed"], f"Berserker lava_mine +25% radius & slow failed: {sub_lm}"

                assert ults_res["flame_whirlwind"]["whirlwindTimer"] > 0 and ults_res["flame_whirlwind"]["dmgDealt"] > 0 and ults_res["flame_whirlwind"]["playerHpGained"] >= 4, f"Berserker flame_whirlwind failed: {ults_res}"
                assert ults_res["bloodrage_avatar"]["bloodrageTimer"] > 6.5, f"Berserker bloodrage_avatar failed: {ults_res}"

                # Bloodrage 1 HP death lock test
                hit_res = page.evaluate("() => window.__HB_TEST__.hitPlayerTest(9999)")
                assert hit_res["hp"] == 1, f"Berserker bloodrage_avatar should lock HP at 1: {hit_res}"
            else:
                assert pri_res["droneCount"] == 2 and pri_res["droneBulletsFired"] >= 1, f"Tactician dual shoulder drones failed: {pri_res}"
                assert pri_res["hammerStun"] >= 1.1 and pri_res["chainHitSecond"], f"Tactician hammer 1.2s stun + chain shock failed: {pri_res}"
                assert pri_res["frontDmgTaken"] < pri_res["rearDmgTaken"] and pri_res["rippleOnFront"] > 0, f"Tactician 30% frontal shield reduction + hex ripple failed: {pri_res}"
                assert pri_res["bashStun"] >= 1.0 and pri_res["bashKnockback"] > 30, f"Tactician Shield Bash dash stun/knockback failed: {pri_res}"
                assert pri_res["vfxTexts"] > 0, f"Tactician floating damage texts missing: {pri_res}"

                sub_st = page.evaluate("() => window.__HB_TEST__.spawnDummyAndTestSub('sentry_turret')")
                assert sub_st["turretCount"] >= 1 and sub_st["turretLife"] == 13.0, f"Tactician sentry_turret +3s failed: {sub_st}"
                sub_cw = page.evaluate("() => window.__HB_TEST__.spawnDummyAndTestSub('cryo_wave')")
                assert sub_cw["slowed"] and sub_cw["frozenTimer"] > 1.0 and sub_cw["knockbackDist"] > 40 and sub_cw["shieldGained"] > 0, f"Tactician cryo_wave freeze/knockback/shield failed: {sub_cw}"

                assert ults_res["swarm_protocol"]["droneCount"] == 6 and ults_res["swarm_protocol"]["swarmTimer"] > 8.0, f"Tactician swarm_protocol 6 drones failed: {ults_res}"
                assert ults_res["sanctuary_field"]["sanctuaryFollows"] and ults_res["sanctuary_field"]["sanctuarySlowed"] and ults_res["sanctuary_field"]["dmgDealt"] > 0 and ults_res["sanctuary_field"]["playerHpGained"] > 0 and ults_res["sanctuary_field"]["playerShieldGained"] > 0, f"Tactician sanctuary_field failed: {ults_res}"
        print("  ✓ All 3 classes primary physics, 6 subweapons + class synergies, and all 6 exclusive ultimates verified.")

        # 8. Verify Boss Rush & Boss Death Single-Lock + VFX Pooled Hard Caps
        page.click("#btnPause")
        page.wait_for_selector("#pauseOverlay:not(.hidden)")
        page.click("#btnPauseHub")
        page.wait_for_selector("#hubOverlay:not(.hidden)")
        page.click('#lobbyStepper .step-pill[data-step="3"]')
        page.wait_for_selector("#lobbyStep3:not(.hidden)")
        page.locator("label.switch").click()
        page.click("#btnStep3Next")
        page.click("#btnConfirmDeploy")
        page.wait_for_selector("#bossBarWrap:not(.hidden)", timeout=15000)
        kill_res = page.evaluate("() => window.__HB_TEST__.triggerBossKillUnderDot()")
        assert kill_res["ok"] and kill_res["lockedImmediately"] and kill_res["state"] == "result" and kill_res["noDuplicateCoins"], f"Boss kill lock failed: {kill_res}"
        vfx_stats = page.evaluate("() => window.__HB_TEST__.stressVfx()")
        for key, cap in vfx_stats["caps"].items():
            assert vfx_stats[key] <= cap, f"VFX cap exceeded for {key}: {vfx_stats[key]} > {cap}"
        assert vfx_stats["textPoolSize"] == 24 and vfx_stats["hitIndicators"] <= 6, f"VFX object pool sizing failed: {vfx_stats}"
        print("  ✓ Boss Rush single-lock settlement & VFX object-pool hard caps verified.")

        # 9. Verify Legacy Save Migration ('sniper' -> 'ghost', 'vanguard' -> 'tactician')
        mig_sniper = page.evaluate("() => window.__HB_TEST__.normalizeSave({ playerClass: 'sniper', coins: -50 })")
        assert mig_sniper["playerClass"] == "ghost" and mig_sniper["coins"] == 0
        mig_van = page.evaluate("() => window.__HB_TEST__.normalizeSave({ playerClass: 'vanguard' })")
        assert mig_van["playerClass"] == "tactician"
        print("  ✓ Legacy save migration & sanitization verified.")

        # 10. Verify Portrait Mobile Viewport (390x664): Portrait Orientation Guidance Overlay one-click dismiss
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
        m_page.on("response", lambda res: failed_requests.append(f"[mobile {res.status}] {res.url}") if res.status >= 400 else None)

        m_page.goto(base_url, wait_until="networkidle")
        m_page.wait_for_selector("#lobbyStep1:not(.hidden)")
        m_page.click("#btnNewRun")
        m_page.click("#btnStep2Next")
        m_page.click("#btnStep3Next")
        m_page.click("#btnConfirmDeploy")
        m_page.wait_for_selector("#portraitHintOverlay:not(.hidden)")
        m_page.click("#btnDismissPortraitHint")
        m_page.wait_for_selector("#portraitHintOverlay.hidden", state="attached")
        mobile_ctx.close()
        print("  ✓ Portrait mobile viewport orientation hint & one-click dismiss verified.")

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
