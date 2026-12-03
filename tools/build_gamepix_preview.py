"""Build the private preview or the GamePix SDK candidate."""
from pathlib import Path
import re
import argparse
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
parser.add_argument("--sdk", action="store_true", help="include the official GamePix v3 SDK")
args = parser.parse_args()
out = args.output
out.mkdir(parents=True, exist_ok=True)
source = (root / "index.html").read_text(encoding="utf-8")
for marker in ("const BUILD='test';", "<!--POKISDK-->"):
    if source.count(marker) != 1:
        raise ValueError(f"Unexpected platform marker: {marker}")
if source.count("/*TEST*/") != source.count("/*ENDTEST*/"):
    raise ValueError("Unbalanced test sections")
html = re.sub(r"/\*TEST\*/.*?/\*ENDTEST\*/", "", source, flags=re.S)
build = "gamepix" if args.sdk else "gamepix-preview"
sdk = ('<script>window.GamePixConfig={lifecycle:"manual"};</script>'
       '<script src="https://integration.gamepix.com/sdk/v3/gamepix.sdk.js"></script>')
html = html.replace("const BUILD='test';", f"const BUILD='{build}';")
html = html.replace("<!--POKISDK-->", sdk if args.sdk else "<!-- Offline gameplay baseline for private QA -->")
data = html.encode("utf-8")
(out / "index.html").write_bytes(data)
entry = ZipInfo("index.html", (2026, 12, 3, 0, 0, 0))
entry.compress_type = ZIP_DEFLATED
name = "pogo-post-gamepix-sdk.zip" if args.sdk else "pogo-post-gamepix-preview.zip"
with ZipFile(out / name, "w") as archive:
    archive.writestr(entry, data)
