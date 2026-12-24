#!/usr/bin/env python3
"""Validate the HomeNet OS kit structure, TOML agent files and skill frontmatter."""
from pathlib import Path
import sys
try:
    import tomllib
except ModuleNotFoundError:
    print("Python 3.11+ is required for TOML validation.")
    raise SystemExit(2)

ROOT = Path(__file__).resolve().parents[1]
REQUIRED = [
    ROOT / "AGENTS.md",
    ROOT / ".codex" / "config.toml",
    ROOT / "docs" / "ai-engineering" / "PROJECT_STATE.md",
    ROOT / "docs" / "ai-engineering" / "START_HERE_CODEX.md",
    ROOT / "docs" / "ai-engineering" / "SAFETY_MODEL.md",
]

def main():
    errors = []
    for path in REQUIRED:
        if not path.exists():
            errors.append(f"Missing: {path.relative_to(ROOT)}")

    config = ROOT / ".codex" / "config.toml"
    if config.exists():
        try:
            tomllib.loads(config.read_text(encoding="utf-8"))
        except Exception as exc:
            errors.append(f"Invalid TOML config: {exc}")

    agent_files = list((ROOT / ".codex" / "agents").glob("*.toml"))
    for path in agent_files:
        try:
            data = tomllib.loads(path.read_text(encoding="utf-8"))
            for key in ("name", "description", "developer_instructions"):
                if not data.get(key):
                    errors.append(f"{path.name}: missing {key}")
        except Exception as exc:
            errors.append(f"{path.name}: invalid TOML: {exc}")

    skill_root = ROOT / ".agents" / "skills"
    skill_files = list(skill_root.glob("*/SKILL.md")) if skill_root.exists() else []
    for path in skill_files:
        content = path.read_text(encoding="utf-8")
        if not content.startswith("---\n"):
            errors.append(f"{path}: missing YAML frontmatter")
            continue
        parts = content.split("---", 2)
        if len(parts) < 3 or "name:" not in parts[1] or "description:" not in parts[1]:
            errors.append(f"{path}: frontmatter requires name and description")

    if errors:
        print("KIT VALIDATION FAILED")
        print("\n".join(f"- {e}" for e in errors))
        raise SystemExit(1)

    print("KIT VALIDATION PASSED")
    print(f"Agents: {len(agent_files)}")
    print(f"Skills: {len(skill_files)}")
    print("No network calls, installs, firmware access or device operations were performed.")

if __name__ == "__main__":
    main()
