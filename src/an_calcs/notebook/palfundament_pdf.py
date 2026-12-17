"""PDF för pålfundament. Allt innehåll renderas från samma beräknade fall."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path


def skapa_pdf(result, titel, underlag, *, projekt="", projektnr="", handlaggare="", revision=""):
    if underlag not in ("projektering", "berakning", "bada"):
        raise ValueError("Välj projektering, berakning eller bada.")
    meta = dict(titel=titel, projekt=projekt, projektnr=projektnr, handlaggare=handlaggare,
                revision=revision, datum=date.today().isoformat())
    if not all(isinstance(s, str) and len(s) <= 80 for s in meta.values()):
        raise ValueError("Ange högst 80 tecken per fält.")
    # Sync Playwright cannot run on the notebook's asyncio thread.
    with ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(_render, result, meta, underlag).result()


def _render(result, meta, underlag):
    try:
        from playwright.sync_api import Error, sync_playwright
    except ImportError as exc:
        raise ImportError("PDF-export kräver Playwright. Uppdatera an-calcs[notebook].") from exc

    assets = Path(__file__).with_name("palfundament_assets")
    script = "\n".join((assets / (name + ".js")).read_text(encoding="utf-8") for name in
                       ("vendor", "nodes", "scene", "report", "drawing", "pdf"))
    try:
        with sync_playwright() as runtime:
            for channel in (None, "chrome", "msedge"):
                try:
                    browser = runtime.chromium.launch(channel=channel, chromium_sandbox=True)
                    break
                except Error:
                    continue
            else:
                raise RuntimeError("PDF-export kräver Chrome, Edge eller Chromium. "
                                   "Installera med python -m playwright install chromium.")
            try:
                page = browser.new_page(locale="sv-SE", service_workers="block", device_scale_factor=2)
                page.route("**/*", lambda route: route.abort())
                page.emulate_media(media="print")
                page.add_style_tag(path=assets / "pdf.css")
                page.add_script_tag(content=script)
                page.evaluate("args => renderPdf(...args)", [result, meta, underlag])
                return page.pdf(prefer_css_page_size=True, print_background=True)
            finally:
                browser.close()
    except Error as exc:
        raise RuntimeError("PDF-exporten misslyckades: " + str(exc).splitlines()[0]) from exc
