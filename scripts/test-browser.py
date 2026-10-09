"""Run browser-only regressions and generated cases against source and both bundles.

Requires Python 3 and Playwright. CHROME_BIN can select an installed Chromium;
otherwise Playwright's installed Chromium is used. No simulated document.all.
"""
import json
import os
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
package_root = Path(os.environ.get("TEMPLATE_PACKAGE_ROOT", str(root))).resolve()
reports = []
with sync_playwright() as p:
    launch = {"headless": True}
    if os.environ.get("CHROME_BIN"):
        launch["executable_path"] = os.environ["CHROME_BIN"]
    browser = p.chromium.launch(**launch)
    try:
        version = browser.version
        for entry in ["src/template.js", "dist/go-template-fn.js", "dist/go-template-fn.min.js"]:
            page = browser.new_page()
            try:
                page.set_content("<!doctype html><meta charset='utf-8'><body></body>")
                if entry.startswith("src/"):
                    page.evaluate("window.module = {exports:{}}")
                page.add_script_tag(path=str(package_root / entry))
                page.add_script_tag(path=str(root / "test/browser/contract.js"))
                result = json.loads(page.locator("#template-test-results").text_content())
                reports.append({"entry": entry, **result})
            finally:
                page.close()
        # Each absence profile gets a fresh page. Disable capabilities before the
        # library's script executes, then restore them before Playwright resumes.
        for entry in ["src/template.js", "dist/go-template-fn.js", "dist/go-template-fn.min.js"]:
            names = None
            index = 0
            while names is None or index < len(names):
                page = browser.new_page()
                try:
                    page.add_script_tag(path=str(root / "test/helpers/native-capabilities.js"))
                    if names is None:
                        names = page.evaluate("templateCapabilities.scenarios.map(function (item) { return item.name; })")
                    scenario = names[index]
                    if entry.startswith("src/"):
                        page.evaluate("window.module = {exports:{}}")
                    code = (package_root / entry).read_text(encoding="utf-8")
                    page.evaluate("""(scenario) => {
                        var fixture = templateCapabilities.prepare(window, scenario);
                        try {
                            (function () {
""" + code + """
}).call(window);
                            templateCapabilities.verify(window.module ? window.module.exports : window.template, fixture);
                        } finally { fixture.restore(); }
                    }""", scenario)
                    reports.append({"entry": entry, "capabilities": scenario, "failures": 0})
                finally:
                    page.close()
                index += 1
    finally:
        browser.close()
print(json.dumps({"browser": version, "artifacts": reports}, ensure_ascii=False, indent=2))
sys.exit(1 if any(report["failures"] for report in reports) else 0)
