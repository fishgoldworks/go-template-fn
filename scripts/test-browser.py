"""Check source, UMD loaders, optional capabilities and the packaged browser example.

Install the pinned Python requirements and Chromium, Firefox and WebKit first.
The default is the full matrix; --browser selects a diagnostic engine only.
"""
import argparse
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import subprocess

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
package_root = Path(os.environ.get("TEMPLATE_PACKAGE_ROOT", str(root / "package"))).resolve()
entries = ["src/template.js", "dist/go-template-fn.js", "dist/go-template-fn.min.js"]
engines = ["chromium", "firefox", "webkit"]


class ScriptSources(HTMLParser):
    def __init__(self):
        super().__init__()
        self.sources = []

    def handle_starttag(self, tag, attrs):
        if tag == "script" and "src" in dict(attrs):
            self.sources.append(dict(attrs)["src"])


def browser_example():
    # Reuse Markdown discovery; regex fences can miss executable examples.
    command = """
const fs = require('node:fs');
const blocks = require('./scripts/documentation-code-blocks');
const examples = blocks(fs.readFileSync(process.argv[1], 'utf8'))
  .filter(block => block.language === 'html').map(block => block.code);
process.stdout.write(JSON.stringify(examples));
"""
    result = subprocess.run(
        [os.environ.get("TEMPLATE_NODE", "node"), "-e", command, str(package_root / "README.md")],
        cwd=root, check=True, capture_output=True, text=True, encoding="utf-8"
    )
    examples = json.loads(result.stdout)
    if len(examples) != 1:
        raise AssertionError("Expected one runnable README browser example")
    return examples[0]


def check_example(browser, markup, metadata):
    prefix = "https://cdn.jsdelivr.net/npm/" + metadata["name"] + "@" + metadata["version"] + "/"
    sources = ScriptSources()
    sources.feed(markup)
    allowed = {prefix + entry: package_root / entry for entry in entries[1:]}
    if len(sources.sources) != 1 or sources.sources[0] not in allowed:
        raise AssertionError("README must load this candidate's exact versioned browser bundle")
    page = browser.new_page()
    errors, requested = [], []
    try:
        page.on("pageerror", lambda error: errors.append(str(error)))

        def route_request(route):
            url = route.request.url
            if url == "http://127.0.0.1/template-example":
                route.fulfill(
                    body="<!doctype html><meta charset='utf-8'><body>"
                    "<script>const template = 'page template'; const render = 'page render';</script>"
                    + markup + "</body>",
                    content_type="text/html",
                )
                return
            if url not in allowed:
                errors.append("Unexpected browser example request: " + url)
                route.abort()
                return
            requested.append(url)
            route.fulfill(path=str(allowed[url]), content_type="text/javascript")

        # No public CDN or older release can accidentally satisfy this check.
        page.route("**/*", route_request)
        page.goto("http://127.0.0.1/template-example", wait_until="load")
        if errors:
            raise AssertionError("Browser example errors: " + "; ".join(errors))
        if requested != sources.sources:
            raise AssertionError("The documented bundle was not loaded exactly once: " + repr(requested))
        if page.locator("#greeting").text_content() != "Hello, Guest!":
            raise AssertionError("Browser example produced the wrong greeting")
        if page.evaluate("[template, render]") != ["page template", "page render"]:
            raise AssertionError("Browser example changed the page bindings")
    finally:
        page.close()


def check_example_controls(browser, markup, metadata):
    controls = [
        markup.replace("<script>", '<script>throw new Error("BROKEN_DOCUMENTED_EXAMPLE");', 1),
        markup.replace("'Guest'", "'Wrong'"),
        markup.replace("@" + metadata["version"] + "/", "@0.0.0/")
    ]
    for broken in controls:
        if broken == markup:
            raise AssertionError("Browser example negative control did not change its input")
        try:
            check_example(browser, broken, metadata)
        except AssertionError:
            continue
        raise AssertionError("Browser example checker accepted a broken example")


def check_engine(engine, browser, markup, metadata):
    reports = []
    for entry in entries:
        modes = ["source"] if entry.startswith("src/") else ["global", "commonjs", "amd", "exports-only"]
        for mode in modes:
            page = browser.new_page()
            try:
                page.set_content("<!doctype html><meta charset='utf-8'><body></body>")
                if mode in ["source", "commonjs"]:
                    page.evaluate("window.module = {exports:{}}; window.exports = window.module.exports")
                elif mode == "amd":
                    page.evaluate("window.define = function (deps, factory) { window.amdResult = factory(); }; define.amd = true")
                elif mode == "exports-only":
                    page.evaluate("window.exports = {template: 'host template'}")
                page.add_script_tag(path=str(package_root / entry))
                if mode in ["source", "commonjs"]:
                    page.evaluate("window.goTemplateFn = window.module.exports")
                elif mode == "amd":
                    page.evaluate("window.goTemplateFn = window.amdResult")
                elif mode == "exports-only":
                    if page.evaluate("window.exports.template") != "host template":
                        raise AssertionError("Bundle replaced the host's template export")
                    page.evaluate("window.goTemplateFn = window.exports.goTemplateFn")
                page.add_script_tag(path=str(root / "test/browser/contract.js"))
                result = json.loads(page.locator("#template-test-results").text_content())
                if result["failures"]:
                    raise AssertionError(json.dumps(result["failures"]))
                reports.append({"entry": entry, "loader": mode, "checks": result["total"]})
            finally:
                page.close()

    # Each profile gets a fresh realm and removes capabilities before loading.
    for entry in entries:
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
                        templateCapabilities.verify(window.module ? window.module.exports : window.goTemplateFn, fixture);
                    } finally { fixture.restore(); }
                }""", scenario)
                reports.append({"entry": entry, "capabilities": scenario})
            finally:
                page.close()
            index += 1

    check_example(browser, markup, metadata)
    check_example_controls(browser, markup, metadata)
    return {"engine": engine, "version": browser.version, "artifacts": reports,
            "readmeExample": "passed", "negativeControls": 3}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", choices=engines, help="Run one engine as a focused diagnostic")
    args = parser.parse_args()
    metadata = json.loads((package_root / "package.json").read_text(encoding="utf-8"))
    markup = browser_example()
    with sync_playwright() as playwright:
        for engine in ([args.browser] if args.browser else engines):
            launch = {"headless": True}
            if engine == "chromium" and os.environ.get("CHROME_BIN"):
                launch["executable_path"] = os.environ["CHROME_BIN"]
            browser = getattr(playwright, engine).launch(**launch)
            try:
                print(json.dumps(check_engine(engine, browser, markup, metadata), ensure_ascii=False), flush=True)
            finally:
                browser.close()


if __name__ == "__main__":
    main()
