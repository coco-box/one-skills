#!/usr/bin/env python3
"""只读发现新旧学习档案，保持原路径并报告续学所需的文件线索。"""

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path


def is_archive_root(directory: Path) -> bool:
    """识别约定学习根目录，不向普通项目的祖先搜索其他学习工作区。"""
    if directory.name != "learning" or not directory.is_dir():
        return False
    return any((directory / name).exists() for name in (
        "INDEX.md", "PROGRESS.md", "plan.md", "tracks", "sessions", "artifacts"
    ))


def locate(start: Path) -> tuple[Path, Path]:
    """允许从总目录、学习根目录、主题或其现有产物目录恢复位置。"""
    start = start.expanduser().resolve()
    if not start.is_dir():
        raise ValueError("目标工作区必须是已存在的目录")
    if (start / "learning").is_dir():
        return start, start / "learning"
    if is_archive_root(start):
        return start.parent, start
    for ancestor in start.parents:
        if is_archive_root(ancestor):
            relative = start.relative_to(ancestor)
            if relative.parts[0] in ("tracks", "sessions", "artifacts", "projects", "templates"):
                return ancestor.parent, ancestor
    return start, start / "learning"


def inspect(workspace: Path) -> dict:
    root, learning = locate(workspace)
    warnings: list[str] = []

    def safe(path: Path) -> bool:
        try:
            within = path.resolve().is_relative_to(root)
        except (OSError, RuntimeError):
            within = False
        if not within:
            warnings.append("跳过越出目标工作区或无法解析的路径：" + str(path.relative_to(root)))
        return within

    def describe(directory: Path, layout: str) -> dict | None:
        if not safe(directory) or not directory.is_dir():
            return None
        evidence = []
        for name in ("PROGRESS.md", "plan.md"):
            path = directory / name
            if safe(path) and path.is_file():
                evidence.append(str(path.relative_to(root)))
        sessions = directory / "sessions"
        session_files = []
        if safe(sessions) and sessions.is_dir():
            session_files = sorted(p for p in sessions.glob("*.md") if safe(p) and p.is_file())
        artifacts = directory / "artifacts"
        has_artifacts = safe(artifacts) and artifacts.is_dir() and any(
            safe(p) for p in artifacts.iterdir()
        )
        if not evidence and not session_files and not has_artifacts:
            return None
        numbers = []
        for path in session_files:
            match = re.match(r"^\d{4}-\d{2}-\d{2}-(\d+)(?:-|\.)", path.name)
            if match:
                numbers.append(int(match.group(1)))
        return {
            "directory": str(directory.relative_to(root)),
            "layout": layout,
            "evidence_files": evidence,
            "recent_session_files": [str(p.relative_to(root)) for p in session_files[-3:]],
            "next_session_number": max(numbers, default=0) + 1,
            "has_artifacts": has_artifacts,
        }

    candidates = []
    index = None
    if safe(learning) and learning.is_dir():
        index_path = learning / "INDEX.md"
        if safe(index_path) and index_path.is_file():
            index = str(index_path.relative_to(root))
        legacy = describe(learning, "legacy-flat")
        if legacy:
            candidates.append(legacy)
        tracks = learning / "tracks"
        if safe(tracks) and tracks.is_dir():
            seen = {learning.resolve()} if legacy else set()
            for directory in sorted(tracks.iterdir(), key=lambda path: (path.is_symlink(), path.name)):
                if not safe(directory) or not directory.is_dir():
                    continue
                resolved = directory.resolve()
                if resolved in seen:
                    continue
                seen.add(resolved)
                candidate = describe(directory, "track")
                if candidate:
                    candidates.append(candidate)
    return {
        "schema_version": 1,
        "workspace": str(root),
        "learning_root": str(learning),
        "index": index,
        "candidates": candidates,
        "warnings": warnings,
        "read_only": True,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="只读检查新旧学习档案，不创建、迁移或修改文件")
    parser.add_argument("--workspace", type=Path, default=Path.cwd(), help="目标工作区或现有学习目录")
    args = parser.parse_args()
    try:
        report = inspect(args.workspace)
    except (OSError, ValueError) as error:
        parser.error(str(error))
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
