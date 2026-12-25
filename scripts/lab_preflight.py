#!/usr/bin/env python3
"""Read-only environment check. Does not install software or alter system settings."""
import platform
import shutil
import sys

TOOLS = [
    "git", "gh", "python3", "node", "npm", "codex",
    "docker", "podman", "qemu-system-x86_64", "qemu-system-aarch64",
    "iptables", "ipset", "nft",
    "binwalk", "unblob", "semgrep", "syft", "grype", "shellcheck",
]

def main():
    print("HomeNet OS LAB_ONLY preflight")
    print("OS:", platform.platform())
    print("Python:", sys.version.split()[0])
    print("Architecture:", platform.machine())
    for name in TOOLS:
        found = shutil.which(name)
        print(f"{name:24} {found if found else 'not found'}")
    print("\nInformational only. Nothing was installed or changed.")

if __name__ == "__main__":
    main()
