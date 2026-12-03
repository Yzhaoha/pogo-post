"""Build a private, SDK-free gameplay baseline for GamePix evaluation."""
from pathlib import Path
import re
import sys
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
out = Path(sys.argv[1])
out.mkdir(parents=True, exist_ok=True)
source = (root / "index.html").read_text(encoding="utf-8")
for marker in ("const BUILD='test';", "<!--POKISDK-->"):
    if source.count(marker) != 1:
        raise ValueError(f"Unexpected platform marker: {marker}")
if source.count("/*TEST*/") != source.count("/*ENDTEST*/"):
    raise ValueError("Unbalanced test sections")
html = re.sub(r"/\*TEST\*/.*?/\*ENDTEST\*/", "", source, flags=re.S)
html = html.replace("const BUILD='test';", "const BUILD='gamepix-preview';")
html = html.replace("<!--POKISDK-->", "<!-- Offline gameplay baseline for private QA -->")
data = html.encode("utf-8")
(out / "index.html").write_bytes(data)
entry = ZipInfo("index.html", (2026, 12, 3, 0, 0, 0))
entry.compress_type = ZIP_DEFLATED
with ZipFile(out / "pogo-post-gamepix-private-153793e.zip", "w") as archive:
    archive.writestr(entry, data)
