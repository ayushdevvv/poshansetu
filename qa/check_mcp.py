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


from io import BytesIO
from PIL import Image, ImageDraw, ImageFont
from reportlab.pdfgen import canvas
import fitz


def input_files():
    im = Image.new("RGB", (1300, 1050), "white")
    draw = ImageDraw.Draw(im)
    try:
        font = ImageFont.truetype("DejaVuSans.ttf", 40)
    except OSError:
        font = ImageFont.load_default(size=40)
    printed = [
        "MCP Card No: MH-1042",
        "Mother Name: Savita Patil",
        "Mother Age: 27",
        "Blood Group: B-",
        "LMP: 12/03/2026",
        "EDD: 18/12/2026",
        "BP: 120/80",
        "Hb: 10.4",
        "Child name: Anya",
        "Birth weight: 3.2 kg",
        "Check next appointment",
    ]
    for i, t in enumerate(printed):
        draw.text((75, 50 + i * 86), t, font=font, fill="black")
    out = BytesIO()
    im.save(out, format="PNG")
    pdf = BytesIO()
    document = canvas.Canvas(pdf)
    for strings in [
        [
            "MCP card number: QA-402",
            "Mother name: Savita Patil",
            "BP: 110/70",
            "Mother DOB: 04/02/1998",
        ],
        ["Child Name: Anya", "Child DOB: 21/08/2025", "BP: 120/80", "BCG 23/08/2025"],
    ]:
        document.setFont("Helvetica", 18)
        for i, line in enumerate(strings):
            document.drawString(42, 770 - i * 54, line)
        document.showPage()
    document.save()
    return dict(name="qa.png", mimeType="image/png", buffer=out.getvalue()), dict(
        name="two.pdf", mimeType="application/pdf", buffer=pdf.getvalue()
    )


def check_mcp(browser, dest):
    printed, pdf = input_files()
    issues = []
    out = Path(os.environ.get("QA_OUT", dest))
    out.mkdir(exist_ok=True, parents=True)

    def page_for(role=None, locale="en"):
        ctx = browser.new_context(
            accept_downloads=True, viewport={"width": 1450, "height": 980}
        )
        p = ctx.new_page()
        p.set_default_timeout(14000)
        p.on("pageerror", lambda e: issues.append(str(e)[:250]))
        p.on("dialog", lambda d: d.accept())
        if role:
            login(p, role)
        else:
            p.goto(URL)
            p.evaluate(
                "code=>{sessionStorage.setItem('poshan_guest','worker');localStorage.setItem('poshan_language',code)}",
                locale,
            )
            p.reload()
        nav = p.locator(".ps-nav button")
        nav.last.wait_for()
        assert nav.count() == (7 if role == "admin" else 6), nav.all_inner_texts()
        if locale == "en":
            print(role, nav.all_inner_texts(), flush=True)
            p.wait_for_timeout(4300 if role == "admin" else 600)
            p.mouse.move(1, 1)
            p.screenshot(path=out / ((role or "guest") + "home.png"))
        if role == "admin":
            nav.nth(5).click()
            assert p.locator(".ps-tabs button").count() == 3
            nav.nth(4).click()
        else:
            nav.last.click()
        p.locator(".mcp-top-actions button").first.wait_for()
        return p

    def capture(p, files):
        p.locator(".scan input[type=file]").last.set_input_files(files)
        p.locator(".scan .rescan,.scan .scan-alert").first.wait_for(timeout=105000)
        print(
            "Scan",
            p.locator(".scan-alert").all_inner_texts()[:2],
            p.locator(".scan-status").inner_text(),
            flush=True,
        )

    def download(p, button, name):
        with p.expect_download(timeout=20000) as download:
            button.click()
        file = out / (name + ".pdf")
        download.value.save_as(file)
        with fitz.open(file) as r:
            assert len(r) >= 1 and all(len(page.get_images()) > 0 for page in r)
            print("PDF", name, len(r), flush=True)

    def commit(p):
        for v in p.locator(".mcp-verify-field").all():
            if v.get_attribute("aria-pressed") == "true":
                continue
            v.click()
        p.locator(".mcp-confirm-line input").check()
        p.locator(".mcp-save-row .mcp-primary-btn").click()
        p.locator(".pdf-download").wait_for()

    p = page_for()
    try:
        calls = []

        def unavailable(route):
            calls.append(True)
            route.fulfill(
                status=503,
                json={"detail": "Server reader unavailable. Use on-device scanning."},
            )

        p.route("**/mcp-cards/extract", unavailable)
        p.locator(".mcp-top-actions button").first.click()
        capture(p, dict(name="bad.png", mimeType="image/png", buffer=b"broken"))
        assert p.locator(".scan .scan-alert").count()
        capture(p, printed)
        assert not calls
        assert p.locator(".mcp-verify-field").count() == 10, p.locator(
            ".scan pre"
        ).all_text_contents()
        assert p.locator("#mcp-blood_group").input_value() == "B-"
        assert p.locator("#mcp-mother_name").input_value() == "Savita Patil"
        expect(p.locator(".scan-status")).to_contain_text("30")
        p.screenshot(path=out / "scan.png")
        p.locator(".scan-status button").nth(2).click()
        assert p.locator(".mcp-input-field").count() == 30
        p.locator("#mcp-rch_id").fill("1007")
        p.locator(".filters button").first.click()
        p.locator("#mcp-mother_name").fill("Savita")
        p.get_by_text("Try server reader", exact=True).click()
        p.locator(".scan .scan-alert").first.wait_for()
        assert calls and p.locator("#mcp-mother_name").input_value() == "Savita"
        p.locator(".scan-raw").last.locator("summary").click()
        p.locator(".scan-raw button").first.click()
        assert "appointment" in p.locator("#mcp-notes").input_value()
        p.get_by_text("Preview card", exact=True).click()
        expect(p.locator(".scan-paper")).to_contain_text("Not recorded")
        p.locator(".scan-paper .mcp-primary-btn").click()
        download(p, p.get_by_text("Download draft PDF", exact=True), "draft")
        commit(p)
        download(p, p.locator(".pdf-download"), "guest")
        p.reload()
        p.locator(".ps-nav button").last.click()
        p.locator(".pdf-download").wait_for()
        p.screenshot(path=out / "guestcard.png")
        print(
            "Guest scan, corrupt image, 503 recovery, notes, reload and export passed",
            flush=True,
        )
        p.context.close()
        p = page_for("worker")
        p.locator(".mcp-top-actions button").first.click()
        capture(p, pdf)
        print(p.locator(".scan pre").all_text_contents(), flush=True)
        assert p.locator("#mcp-mother_date_of_birth").input_value() == "04/02/1998"
        assert p.locator("#mcp-child_date_of_birth").input_value() == "21/08/2025"
        assert not p.locator("#mcp-blood_pressure").input_value()
        assert p.locator(".mcp-confirm-line input").is_disabled()
        p.locator(".scan-evidence[open] button").first.click()
        assert p.locator("#mcp-blood_pressure").input_value() == "110/70"
        p.locator("#mcp-notes").fill("Review visit\n" * 100)
        commit(p)
        download(p, p.locator(".pdf-download"), "verified")
        p.get_by_text("Edit record", exact=True).click()
        p.locator("#mcp-notes").fill("Review visit")
        assert p.locator(".mcp-confirm-line input").is_disabled()
        commit(p)
        p.wait_for_timeout(4200)
        p.screenshot(path=out / "verified.png")
        download(p, p.locator(".pdf-download"), "updated")
        p.context.close()
        print(
            "Two-page import, conflict choice, save and re-verification passed",
            flush=True,
        )
        p = page_for("admin")
        p.locator(".pdf-download").wait_for()
        expect(p.locator(".mcp-record-row").first).to_contain_text("QA-402")
        assert not p.get_by_text("Edit record", exact=True).count()
        download(p, p.locator(".pdf-download"), "district")
        p.context.close()
        for lang in ["hi", "mr"]:
            p = page_for(None, lang)
            p.locator(".mcp-top-actions button").nth(1).click()
            p.set_viewport_size({"width": 390, "height": 844})
            capture(p, pdf)
            assert p.locator("#mcp-child_name").input_value() == "Anya"
            p.locator("#mcp-child_name").fill("सीमा")
            p.evaluate("window.scrollTo(0,0)")
            p.wait_for_timeout(370)
            p.screenshot(path=out / (lang + "phone.png"))
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
            commit(p)
            download(p, p.locator(".pdf-download"), lang + "-child")
            p.context.close()
        print(
            "District read-only and Hindi/Marathi mobile child cards passed", flush=True
        )
        assert not issues, issues
    except Exception:
        print("Errors", issues, flush=True)
        if not p.is_closed():
            p.screenshot(path=out / "failure.png")
            print(p.locator("body").inner_text()[-580:])
        raise


def run():
    with TemporaryDirectory() as tmp:
        dest = Path(tmp)
        for folder in [
            "frontend/dist",
            "frontend/public/ocr/data",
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
                    check_mcp(browser, dest)
                    browser.close()
        finally:
            proc.terminate()
            proc.wait(timeout=15)


if __name__ == "__main__":
    run()
