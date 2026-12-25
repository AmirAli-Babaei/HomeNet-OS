#!/usr/bin/env python3
"""Validate the HomeNet OS repository structure, optional local agent TOML files, and skill frontmatter."""
from pathlib import Path
import sys
try:
    import tomllib
except ModuleNotFoundError:
    print("Python 3.11+ is required for TOML validation.")
    raise SystemExit(2)

ROOT = Path(__file__).resolve().parents[1]
REQUIRED = [
    Path("AGENTS.md"),
    Path("docs/ai-engineering/PROJECT_STATE.md"),
    Path("docs/ai-engineering/START_HERE_CODEX.md"),
    Path("docs/ai-engineering/SAFETY_MODEL.md"),
]


def validate_kit(root: Path = ROOT) -> tuple[list[str], dict[str, object]]:
    errors: list[str] = []
    for rel in REQUIRED:
        if not (root / rel).exists():
            errors.append(f"Missing: {rel.as_posix()}")

    # .codex/ is gitignored local agent configuration; validate strictly when present.
    config = root / ".codex" / "config.toml"
    codex_config_present = config.exists()
    if codex_config_present:
        try:
            tomllib.loads(config.read_text(encoding="utf-8"))
        except Exception as exc:
            errors.append(f"Invalid TOML config: {exc}")

    agents_dir = root / ".codex" / "agents"
    agent_files = sorted(agents_dir.glob("*.toml")) if agents_dir.exists() else []
    for path in agent_files:
        try:
            data = tomllib.loads(path.read_text(encoding="utf-8"))
            for key in ("name", "description", "developer_instructions"):
                if not data.get(key):
                    errors.append(f"{path.name}: missing {key}")
        except Exception as exc:
            errors.append(f"{path.name}: invalid TOML: {exc}")

    skill_root = root / ".agents" / "skills"
    skill_files = sorted(skill_root.glob("*/SKILL.md")) if skill_root.exists() else []
    for path in skill_files:
        content = path.read_text(encoding="utf-8")
        if not (content.startswith("---\n") or content.startswith("---\r\n")):
            errors.append(f"{path.relative_to(root).as_posix()}: missing YAML frontmatter")
            continue
        parts = content.split("---", 2)
        if len(parts) < 3 or "name:" not in parts[1] or "description:" not in parts[1]:
            errors.append(f"{path.relative_to(root).as_posix()}: frontmatter requires name and description")

    info: dict[str, object] = {
        "codex_config": "validated" if codex_config_present else "absent (optional local-only)",
        "agents": len(agent_files),
        "skills": len(skill_files),
    }
    return errors, info


def main() -> None:
    errors, info = validate_kit(ROOT)
    if errors:
        print("KIT VALIDATION FAILED")
        print("\n".join(f"- {e}" for e in errors))
        raise SystemExit(1)

    print("KIT VALIDATION PASSED")
    print(f"Local .codex/config.toml: {info['codex_config']}")
    print(f"Agents: {info['agents']}")
    print(f"Skills: {info['skills']}")
    print("No network calls, installs, firmware access or device operations were performed.")


if __name__ == "__main__":
    main()
