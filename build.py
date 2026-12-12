"""Build the self-contained Pages entry point from the browser application."""
import base64
import os
from pathlib import Path
import re
import subprocess

root = Path(__file__).resolve().parent
source = root / "public"
bundle = subprocess.check_output([
    os.environ.get("ESBUILD", "esbuild"), "app.js", "--bundle", "--format=iife",
    "--target=es2022", "--minify", "--legal-comments=inline",
    "--alias:three=./vendor/build/three.module.min.js",
    "--alias:three/addons=./vendor/examples/jsm",
], cwd=source).decode("utf-8")
if "</script" in bundle.lower():
    raise ValueError("Unsafe closing script tag in bundle")

html = (source / "index.html").read_text(encoding="utf-8")
for sheet in ("style.css", "group.css", "choices.css"):
    css = (source / sheet).read_text(encoding="utf-8")
    html = html.replace(f'<link rel="stylesheet" href="{sheet}">', f"<style>{css}</style>")
html = re.sub('<script type="importmap">.*?</script>', '', html)
plan = base64.b64encode((source / "plan.png").read_bytes()).decode("ascii")
entry = '<script type="module" src="./app.js"></script>'
if html.count(entry) != 1:
    raise ValueError("Expected one module entry point")
scripts = f'<script>window.eyePlan="data:image/png;base64,{plan}"</script><script>{bundle}</script>'
html = html.replace(entry, scripts)
licenses = "\n".join((source / "vendor" / name).read_text(encoding="utf-8")
                     for name in ("LICENSE", "LICENSE-lucide"))
html = html.replace("</body>", f"<!--\n{licenses}\n-->\n</body>")
(root / "index.html").write_text(html, encoding="utf-8")
print("Built index.html")
