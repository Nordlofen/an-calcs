"""PDF för pålfundament. Allt innehåll renderas från samma beräknade fall."""

from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path


def skapa_pdf(result, titel, underlag, uppgifter, nomenklatur):
    if underlag not in ("projektering", "berakning", "bada"):
        raise ValueError("Välj projektering, berakning eller bada.")
    if result.get("field"):
        if underlag == "berakning":
            raise ValueError("Fältpålefundament har endast projekteringsunderlag.")
        underlag = "projektering"
    if not isinstance(nomenklatur, bool):
        raise ValueError("Nomenklatur måste vara True eller False.")
    meta = dict(uppgifter, titel=titel, nomenklatur=nomenklatur)
    meta["datum"] = meta["datum"] or date.today().isoformat()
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
                       ("vendor", "nodes", "scene", "report", "nomenclature", "drawing", "pdf"))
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
                bookmarks = page.evaluate("args => renderPdf(...args)", [result, meta, underlag])
                data = page.pdf(prefer_css_page_size=True, print_background=True)
            finally:
                browser.close()
    except Error as exc:
        raise RuntimeError("PDF-exporten misslyckades: " + str(exc).splitlines()[0]) from exc
    if underlag == "projektering":
        return data

    import pymupdf

    with pymupdf.open(stream=data, filetype="pdf") as doc:
        doc.set_toc(bookmarks, collapse=1)
        doc.set_pagemode("UseOutlines")
        return doc.tobytes()
