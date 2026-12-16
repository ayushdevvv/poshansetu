"""Exercise the local launcher in a temporary copy with a fresh demo database.

Run from the repository root with Python 3.12 after installing api requirements,
httpx and playwright, then installing a Chromium browser via Playwright.
"""

from datetime import date, timedelta
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
import time

import httpx
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
URL = "http://127.0.0.1:8000"
LATER = (date.today() + timedelta(days=60)).isoformat()


def login(page, role):
    page.goto(URL)
    page.get_by_text("Sign in", exact=True).click()
    page.locator("#account-email").fill(f"{role}@poshansetu.demo")
    secret = (
        "ChangeMe"
        + {"asha": "ASHA", "worker": "Worker", "admin": "Admin", "anm": "ANM"}[role]
        + "2026!"
    )
    page.locator("#account-password").fill(secret)
    page.locator('form button[type="submit"]').click()
    page.locator(".sync-button").wait_for()
    page.evaluate("navigator.serviceWorker.ready.then(r => r.active.state)")


def check_offline(browser, client):
    ctx = browser.new_context()
    page = ctx.new_page()
    page.set_default_timeout(15000)
    login(page, "worker")
    page.get_by_text("Your daily view", exact=True).wait_for()
    page.locator("nav.side-nav").get_by_text("Maternal care", exact=True).click()
    page.get_by_text("Register pregnancy", exact=True).wait_for()
    ctx.set_offline(True)
    page.reload()
    page.locator("nav.side-nav").get_by_text("Child reports", exact=True).click()
    page.get_by_text("Add measurement", exact=True).first.click()
    page.get_by_text("Guide me", exact=True).click()
    page.get_by_text("Next step", exact=True).click()
    page.locator('input[type="date"]').fill(
        (date.today() - timedelta(days=6)).isoformat()
    )
    page.locator('input[type="number"]').first.fill("9.45")
    page.get_by_text("Save measurement", exact=True).click()
    page.get_by_text("Saved on device", exact=True).wait_for()
    page.locator("nav.side-nav").get_by_text("Maternal care", exact=True).click()
    page.get_by_text("Register pregnancy", exact=True).click()
    page.locator('[name="code"]').fill("VERIFY")
    page.locator('[name="expected_on"]').fill(LATER)
    page.locator('[name="due"]').fill(LATER)
    page.locator('form button[type="submit"]').click()
    page.get_by_text("VERIFY", exact=True).first.wait_for()
    page.reload()
    expect(page.locator(".sync-button")).to_contain_text("Offline 2")
    ctx.set_offline(False)
    expect(page.locator(".sync-button")).to_have_text("Synced", timeout=20000)
    ctx.close()
    print("Offline reload and automatic replay passed")
    ctx = browser.new_context()
    page = ctx.new_page()
    login(page, "asha")
    page.get_by_text("VERIFY", exact=True).first.click()
    page.locator("nav.side-nav").get_by_text("Child reports", exact=True).click()
    page.locator(".report h2").wait_for()
    assert page.get_by_text("Add measurement", exact=True).count() == 0
    assert page.locator(".recharts-wrapper").count() == 0
    page.locator("nav.side-nav").get_by_text("Daily tasks", exact=True).click()
    page.get_by_text("Record service", exact=True).wait_for()
    headers = {"Authorization": "Bearer " + page.evaluate("localStorage.poshan_token")}
    rows = (
        client.get(URL + "/api/v1/care?centre_id=1", headers=headers)
        .raise_for_status()
        .json()["records"]
    )
    assert len(rows) == 1 and rows[0]["code"] == "VERIFY"
    ctx.set_offline(True)
    page.get_by_text("Record service", exact=True).click()
    page.locator("textarea").fill("Local visit")
    page.locator('[name="due"]').fill(LATER)
    page.get_by_text("Save service", exact=True).click()
    page.locator("form.care-form").wait_for(state="detached")
    page.locator("nav.side-nav").get_by_text("Maternal care", exact=True).click()
    page.get_by_text("Local visit", exact=True).wait_for()
    # Competing visit from another client while the first client is offline.
    response = client.post(
        URL + "/api/v1/care/" + rows[0]["id"] + "/events",
        headers=headers,
        json={
            "service": "home_visit",
            "performed_on": rows[0]["registered_on"],
            "revision": 1,
            "due": LATER,
            "assigned_to": "anm",
            "note": "Other visit",
        },
    )
    response.raise_for_status()
    ctx.set_offline(False)
    page.locator(".sync-button", has_text="Review changes").click()
    expect(page.locator(".sync-sheet")).to_contain_text("Other visit")
    expect(page.locator(".sync-sheet")).to_contain_text("Local visit")
    page.on("dialog", lambda d: d.accept())
    page.get_by_text("Discard draft", exact=True).click()
    page.get_by_text("No pending changes", exact=True).wait_for()
    records = (
        client.get(URL + "/api/v1/care?centre_id=1", headers=headers)
        .raise_for_status()
        .json()["records"]
    )
    assert (
        records[0]["revision"] == 2
        and records[0]["events"][-1]["note"] == "Other visit"
    )
    ctx.close()
    print("ASHA handoff and stale write protection passed")


def check_district(browser):
    ctx = browser.new_context()
    page = ctx.new_page()
    page.set_default_timeout(15000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    login(page, "admin")
    nav = page.locator(".ps-nav button")
    page.locator(".ps-ring").wait_for()
    assert nav.count() == 6
    assert "demo" not in page.inner_text("body").lower()
    page.locator(".ps-range button").first.click()
    page.locator(".ps-series select").select_option("n")
    nav.nth(3).click()
    page.locator(".ps-tabs").get_by_text("Data imports", exact=True).click()
    page.locator('input[type="file"]').first.wait_for(state="attached")
    nav.nth(5).click()
    page.locator(".ps-tabs").get_by_text("People & access", exact=True).click()
    page.get_by_text("Local account", exact=True).first.wait_for()
    assert "demo" not in page.inner_text("body").lower()
    page.locator(".ps-sections button").last.click()
    page.get_by_text("Your daily view", exact=True).wait_for()
    page.locator(".ps-role select").select_option("2")
    nav.nth(1).click()
    page.locator(".report h2").wait_for()
    expect(page.locator(".ps-place")).to_contain_text("Dhadgaon")
    assert not page.locator(".recharts-wrapper").count()
    assert not errors, errors
    ctx.close()
    print("Administrator controls, district charts and centre switching passed")


def check_mobile(browser):
    ctx = browser.new_context(viewport={"width": 390, "height": 840})
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(URL)
    page.locator(".two-doors button").last.click()
    page.locator(".ps-role").wait_for()
    for language in ["hi", "mr", "en"]:
        page.locator(".language-tools select").select_option(language)
        page.wait_for_selector('html[lang="' + language + '"] .ps-role')
        for i in (0, 1, 2, 3):
            page.locator(".deskbar .ps-mobile").click()
            page.locator(".ps-nav button").nth(i).click()
            page.locator(
                [".briefing", ".report", ".care-detail", ".work-row"][i]
            ).first.wait_for()
            page.evaluate("document.fonts.ready")
            assert not page.locator(".recharts-wrapper,canvas").count()
            assert page.evaluate(
                "document.documentElement.scrollWidth <= innerWidth"
            ), (language, i)
            assert "demo" not in page.inner_text("body").lower()
            assert "sample" not in page.inner_text("body").lower()
        page.locator(".deskbar .ps-mobile").click()
        page.locator(".ps-nav button").nth(1).click()
        page.locator(".report-picker").select_option("103")
        expect(page.locator(".report h2")).to_have_text("CH-001-04")
    assert not errors, errors
    ctx.close()
    print("Mobile worker pages, child picker and three languages passed")


def check_guest(browser):
    ctx = browser.new_context()
    page = ctx.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(15000)
    page.goto(URL)
    page.locator(".two-doors button").first.click()
    page.locator(".ps-ring").wait_for()
    nav = page.locator("nav.side-nav button")
    assert nav.all_text_contents() == [
        "Overview",
        "District intelligence twin",
        "Child health predictor",
        "About data",
        "Care & referrals",
        "Centres",
    ]
    assert page.locator(".ps-charts .recharts-wrapper").count() >= 3
    nav.nth(2).click()
    page.locator(".link-button").first.click()
    expect(page.locator(".forecast-box")).to_contain_text("kg", timeout=20000)
    expect(page.locator(".detail-panel .recharts-wrapper")).to_be_visible()
    nav.nth(1).click()
    page.get_by_text("Run scenario comparison", exact=True).click()
    page.locator(".ps-scenarios").wait_for(timeout=60000)
    assert page.locator(".ps-scenarios>div").count() == 8
    page.locator(".ps-tabs").get_by_text("Resource Allocation", exact=True).click()
    expect(page.locator(".playback")).to_contain_text("SimPy", timeout=20000)
    page.get_by_text("Play simulation", exact=True).click()
    page.locator(".trace-log").get_by_text("Travelling", exact=False).first.wait_for(
        timeout=15000
    )
    page.get_by_text("Pause", exact=True).click()
    page.locator(".ps-sections button").last.click()
    page.get_by_text("Your daily view", exact=True).wait_for()
    assert nav.count() == 4
    nav.nth(1).click()
    page.locator(".report h2").wait_for()
    assert page.locator(".recharts-wrapper").count() == 0
    page.locator(".ps-children button").nth(2).click()
    expect(page.locator(".report h2")).to_have_text("CH-001-03")
    page.evaluate("""() => {window.SpeechRecognition=class {
       start() { window.languageUsed=this.lang; setTimeout(()=>this.onresult({results:[[{transcript:window.command}]]}),50) }
       abort() {}
    }}""")
    page.on("dialog", lambda d: d.accept())
    for locale, location, history in [
        ("en", "location", "history"),
        ("hi", "स्थान", "इतिहास"),
        ("mr", "ठिकाण", "इतिहास"),
    ]:
        if locale != "en":
            page.locator(".language-tools select").select_option(locale)
            page.wait_for_selector('html[lang="' + locale + '"] .report')
            page.evaluate("""() => {window.SpeechRecognition=class {
                start() { window.languageUsed=this.lang; setTimeout(()=>this.onresult({results:[[{transcript:window.command}]]}),50) }
                abort() {}
            }}""")
        expect(page.locator(".report h2")).to_have_text("CH-001-03")
        page.evaluate("t=>window.command=t", location)
        page.locator(".ps-read .mic").click()
        page.locator(".ps-place .lucide-square").wait_for()
        assert page.evaluate("window.languageUsed") == locale + "-IN"
        page.locator(".ps-place .listen").click()
        page.evaluate("t=>window.command=t", history)
        page.locator(".ps-read .mic").click()
        page.locator(".history-line").first.wait_for()
        page.locator(".ps-read button").first.click()
        page.locator(".ps-read .lucide-square").wait_for()
        page.locator(".ps-read button").first.click()
    page.locator(".language-tools select").select_option("en")
    page.wait_for_selector('html[lang="en"] .report')
    page.evaluate("""() => {window.SpeechRecognition=class {
       start() { setTimeout(()=>this.onresult({results:[[{transcript:window.command}]]}),50) }
       abort() {}
    }}""")
    page.evaluate("window.command='measurement'")
    page.locator(".ps-read .mic").click()
    page.get_by_text("Speak weight", exact=True).wait_for()
    page.evaluate("window.command='८ दशमलव २५'")
    page.get_by_text("Speak weight", exact=True).click()
    expect(page.locator('input[type="number"]').first).to_have_value("8.25")
    expect(page.get_by_text("Save measurement", exact=True)).to_be_visible()
    page.get_by_text("Cancel", exact=True).click()
    page.locator(".switch-role").select_option("asha")
    page.get_by_text("ASHA home visits", exact=True).wait_for()
    page.get_by_text("Record service", exact=True).click()
    page.locator("textarea").fill("Home visit recorded")
    page.locator('[name="due"]').fill(LATER)
    page.get_by_text("Save service", exact=True).click()
    page.locator("form.care-form").wait_for(state="detached")
    page.locator(".switch-role").select_option("anm")
    page.locator(".care-index button", has_text="MAT-001").click()
    page.get_by_text("Home visit recorded", exact=True).wait_for()
    page.get_by_text("Record service", exact=True).click()
    page.locator("form select").first.select_option("immunisation")
    page.locator("textarea").fill("Vaccine A dose 1")
    page.locator('[name="assigned_to"]').select_option("worker")
    page.locator('[name="due"]').fill(LATER)
    page.get_by_text("Save service", exact=True).click()
    page.locator("form.care-form").wait_for(state="detached")
    page.locator(".switch-role").select_option("worker")
    nav.nth(2).click()
    page.locator(".care-index button", has_text="MAT-001").click()
    page.get_by_text("Vaccine A dose 1", exact=True).wait_for()
    page.get_by_text("Record service", exact=True).click()
    page.locator("textarea").fill("Nutrition visit recorded")
    page.locator('[name="due"]').fill(LATER)
    page.get_by_text("Save service", exact=True).click()
    page.locator("form.care-form").wait_for(state="detached")
    page.locator(".switch-role").select_option("asha")
    page.get_by_text("Nutrition visit recorded", exact=True).wait_for()
    print("Voice commands and dictation, growth estimate and three-role handoff passed")
    page.evaluate("navigator.serviceWorker.ready.then(r=>r.active.state)")
    ctx.set_offline(True)
    for locale, title, play, stop in [
        ("hi", "आशा गृह भेंट", "सारांश सुनें", "रोकें"),
        ("mr", "आशा गृहभेटी", "आढावा ऐका", "थांबा"),
        ("en", "ASHA home visits", "Play briefing", "Stop"),
    ]:
        page.locator(".language-tools select").select_option(locale)
        page.get_by_text(title, exact=True).wait_for()
        page.get_by_text(play, exact=True).click()
        page.get_by_text(stop, exact=True).wait_for()
        page.wait_for_timeout(800)
        expect(page.get_by_text(stop, exact=True)).to_be_visible()
        page.get_by_text(stop, exact=True).click()
    assert not errors, errors
    ctx.close()
    print("Simulation, offline language changes and spoken briefings passed")


def run():
    with TemporaryDirectory() as tmp:
        dest = Path(tmp)
        for folder in [
            "frontend/dist",
            "api",
            "models/child_growth/artifacts",
            "models/operations_simulation/data",
            "models/operations_simulation/nandurbar_reports",
        ]:
            shutil.copytree(
                ROOT / folder,
                dest / folder,
                ignore=shutil.ignore_patterns("*.db*", ".env", ".venv", "__pycache__"),
            )
        shutil.copy(ROOT / "start_demo.py", dest)
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 8000))
        proc = subprocess.Popen([sys.executable, "start_demo.py"], cwd=dest)
        try:
            with httpx.Client(trust_env=False, timeout=15) as client:
                for _ in range(90):
                    if proc.poll() is not None:
                        raise RuntimeError("Demo failed to start")
                    try:
                        if client.get(URL + "/api/v1/health/live").is_success:
                            break
                    except httpx.ConnectError:
                        pass
                    time.sleep(0.5)
                else:
                    raise TimeoutError("Demo failed to start")
                with sync_playwright() as pw:
                    browser = pw.chromium.launch(
                        executable_path=os.environ.get("CHROMIUM_PATH"),
                        args=["--enable-unsafe-swiftshader", "--use-angle=swiftshader"],
                    )
                    check_offline(browser, client)
                    check_guest(browser)
                    check_district(browser)
                    check_mobile(browser)
                    browser.close()
        finally:
            proc.terminate()
            proc.wait(timeout=15)


if __name__ == "__main__":
    run()
