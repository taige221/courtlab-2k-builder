"""Build the CourtLab static site for Cloudflare Pages."""
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / ".wrangler" / "courtlab-public"
FILES = (
    "index.html", "engine.js", "data.js", "seeds.js", "badges-data.js",
    "default-results.js", "SOURCES.md", "assets/studio.js", "assets/studio.css",
    "assets/basketball.jpg", "assets/build-library.js", "assets/share-card.js",
)


def build():
    if OUTPUT.exists():
        shutil.rmtree(OUTPUT)
    for name in FILES:
        target = OUTPUT / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / name, target)
    (OUTPUT / "api").mkdir()
    (OUTPUT / "api/capabilities").write_text('{"exact":false,"remaining":false}\n', encoding="utf-8")
    (OUTPUT / "_headers").write_text("/api/capabilities\n  Content-Type: application/json; charset=utf-8\n", encoding="utf-8")


if __name__ == "__main__":
    build()
