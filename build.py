"""Rebuilds InvestmentManager.html (single file, no server) from the front-end sources."""
from pathlib import Path

root = Path(__file__).resolve().parent
static = root.parent / "src/main/resources/static"
html = (static / "index.html").read_text(encoding="utf-8")
css = (static / "style.css").read_text(encoding="utf-8")
js = (root / "local-api.js").read_text(encoding="utf-8")
app = (static / "app.js").read_text(encoding="utf-8")
html = html.replace('<link rel="stylesheet" href="/style.css">', f"<style>\n{css}</style>")
html = html.replace('<script src="/app.js"></script>', f"<script>\n{js}</script>\n<script>\n{app}</script>")
(root / "InvestmentManager.html").write_text(html, encoding="utf-8")
