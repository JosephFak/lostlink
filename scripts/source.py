"""Create the portable source download from an explicit allowlist."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
output = root / "dist" / "LostLink-source.zip"
output.parent.mkdir(exist_ok=True)
files = [root / name for name in ("README.md", "HANDOFF.md", "render.yaml", "Dockerfile", ".dockerignore", ".railwayignore", "railway.json", ".gitignore", "package.json", "package-lock.json", ".openai/hosting.json")]
for directory in ("docs", "tests", "scripts", "src", "web", "mcp", "drizzle"):
    files.extend(p for p in (root / directory).rglob("*") if p.is_file() and "__pycache__" not in p.parts)
with ZipFile(output, "w", ZIP_DEFLATED) as archive:
    for p in sorted(files):
        archive.write(p, "LostLink/" + p.relative_to(root).as_posix())
