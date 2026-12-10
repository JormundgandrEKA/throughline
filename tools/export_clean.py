"""Copy Throughline's tracked files into a new folder and start a fresh git history there (one commit, no past history).

    python tools/export_clean.py <target folder>

The target must not exist yet. Builds, workspaces and anything git ignores are left behind; nothing is pushed anywhere.
"""
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main(target):
    out = Path(target).resolve()
    if out.exists():
        sys.exit(f"{out} already exists; choose a new folder.")
    files = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True).stdout.splitlines()
    for f in files:
        dst = out / f
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / f, dst)
    version = next(l.split('"')[1] for l in (ROOT / "throughline" / "__init__.py").read_text(encoding="utf-8").splitlines() if l.startswith("__version__"))
    git = lambda *a: subprocess.run(["git", *a], cwd=out, check=True)
    git("init", "-q", "-b", "main")
    for k in ("user.name", "user.email"):            # the same author identity as this repository, set in the new one only
        v = subprocess.run(["git", "config", k], cwd=ROOT, capture_output=True, text=True).stdout.strip()
        if v:
            git("config", k, v)
    git("add", "-A")
    git("commit", "-q", "-m", f"Throughline {version}")
    print(f"Exported {len(files)} files to {out} as a new repository (Throughline {version}, one commit).")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
