"""Create the portable source download from an explicit allowlist."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
output = root / "dist" / "LostLink-source.zip"
output.parent.mkdir(exist_ok=True)
# Keep the Render build usable when optional hosting and repository metadata
# were omitted from a source upload. Application manifests are still required.
files = [root / name for name in ("Dockerfile", "package.json", "package-lock.json")]
extras = ("README.md", "HANDOFF.md", "render.yaml", ".dockerignore",
          ".railwayignore", "railway.json", ".gitignore", ".openai/hosting.json")
files.extend(root / name for name in extras if (root / name).is_file())
for directory in ("docs", "tests", "scripts", "src", "web", "mcp", "drizzle"):
    files.extend(p for p in (root / directory).rglob("*") if p.is_file() and "__pycache__" not in p.parts)
with ZipFile(output, "w", ZIP_DEFLATED) as archive:
    for p in sorted(files):
        archive.write(p, "LostLink/" + p.relative_to(root).as_posix())
