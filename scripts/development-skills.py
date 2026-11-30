#!/usr/bin/env python3
"""Stage the pinned development skills using the native Codex installer."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys

root = Path(__file__).resolve().parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--dest", type=Path, required=True)
args = parser.parse_args()
codex = Path(os.environ.get("CODEX_HOME", Path.home() / ".codex"))
installer = codex / "skills/.system/skill-installer/scripts/install-skill-from-github.py"
if not installer.is_file():
    parser.error("The native Codex skill-installer is required.")
for record in json.loads((root / "development-skills.json").read_text()):
    paths = [
        path for path in record["paths"]
        if not (args.dest / Path(path).name / "SKILL.md").is_file()
    ]
    if paths:
        subprocess.run(
            [sys.executable, installer, "--repo", record["repository"], "--ref", record["revision"],
             "--dest", args.dest, "--method", "download", "--path", *paths],
            check=True,
        )
