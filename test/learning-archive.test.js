import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, readlink, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

const inspector = resolve(import.meta.dirname, "../skills/learning-coach/scripts/inspect_learning_archive.py");
const python = process.env.LEARNING_COACH_TEST_PYTHON || (process.platform === "win32" ? "python" : "python3");

async function workspace(t, files) {
  const root = await mkdtemp(join(tmpdir(), "learning-coach-compat-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const [relative, content] of Object.entries(files)) {
    const path = join(root, relative);
    await mkdir(resolve(path, ".."), { recursive: true });
    await writeFile(path, content);
  }
  return root;
}

async function snapshot(root) {
  const files = {};
  async function walk(directory, relative = "") {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const key = join(relative, entry.name);
      const path = join(directory, entry.name);
      if (entry.isSymbolicLink()) files[key] = "链接：" + await readlink(path);
      else if (entry.isDirectory()) {
        files[key] = "目录";
        await walk(path, key);
      } else files[key] = (await readFile(path)).toString("hex");
    }
  }
  await walk(root);
  return files;
}

function inspect(path) {
  const result = spawnSync(python, [inspector, "--workspace", path], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || String(result.error));
  return JSON.parse(result.stdout);
}

test("早期单主题在原路径识别，保留阶段、链接与会话编号", async (t) => {
  const root = await workspace(t, {
    "learning/PROGRESS.md": "# 进度\n已完成第一阶段，下次继续第二阶段。\n",
    "learning/plan.md": "# 计划\n保持原学习目标。\n",
    "learning/sessions/2026-01-01-001-start.md": "# 初始记录\n",
    "learning/sessions/2026-01-08-007-review.md": "# 第七次记录\n",
    "learning/artifacts/phase-1/quiz-functions-answers.md": "原作答、答案和评阅\n",
    "learning/artifacts/phase-1/lesson.md": "[历史评阅](quiz-functions-answers.md)\n",
  });
  const before = await snapshot(root);
  const report = inspect(root);
  assert.equal(report.index, null);
  assert.equal(report.read_only, true);
  assert.deepEqual(report.candidates.map(({ directory, layout, next_session_number }) => ({ directory, layout, next_session_number })), [
    { directory: "learning", layout: "legacy-flat", next_session_number: 8 },
  ]);
  for (const path of [join(root, "learning"), join(root, "learning/artifacts/phase-1"), join(root, "learning/sessions")]) {
    assert.equal(inspect(path).workspace, report.workspace);
  }
  assert.deepEqual(await snapshot(root), before);
});

test("多主题缺失索引或进度文件时仍发现历史，不强制新目录命名", async (t) => {
  const root = await workspace(t, {
    "learning/tracks/old-topic/plan.md": "# 原有目标\n",
    "learning/tracks/old-topic/sessions/2026-02-01-012-practice.md": "# 既有练习\n",
    "learning/tracks/2026-01-01-second/PROGRESS.md": "# 暂停的学习\n",
  });
  const before = await snapshot(root);
  const report = inspect(root);
  assert.equal(report.candidates.length, 2);
  assert.equal(report.candidates.find(({ directory }) => directory.endsWith("old-topic")).next_session_number, 13);
  assert.equal(inspect(join(root, "learning/tracks/old-topic/sessions")).workspace, report.workspace);
  assert.deepEqual(await snapshot(root), before);
});

test("旧单主题和多主题共存，不因过期索引丢失实际目录", async (t) => {
  const root = await workspace(t, {
    "learning/INDEX.md": "# 旧索引\n最后学习日期：2026-03-01\n自定义字段：保留\n已失效目录：learning/tracks/missing\n",
    "learning/PROGRESS.md": "# 根目录的旧主题\n",
    "learning/tracks/current-topic/PROGRESS.md": "# 新主题\n",
  });
  const before = await snapshot(root);
  const report = inspect(root);
  assert.equal(report.index, join("learning", "INDEX.md"));
  assert.deepEqual(report.candidates.map(({ directory }) => directory), ["learning", join("learning", "tracks", "current-topic")]);
  assert.deepEqual(inspect(root), report);
  assert.deepEqual(await snapshot(root), before);
});

test("只有历史产物也能发现，空工作区检查不创建文件", async (t) => {
  const root = await workspace(t, { "learning/artifacts/phase-1/weekly-review-w1.md": "# 原复盘\n" });
  const before = await snapshot(root);
  assert.equal(inspect(root).candidates[0].layout, "legacy-flat");
  assert.deepEqual(await snapshot(root), before);
  const empty = await workspace(t, {});
  assert.deepEqual(inspect(empty).candidates, []);
  assert.deepEqual(await snapshot(empty), {});
});

test("跳过越界符号链接，并去重同一学习目录的别名", { skip: process.platform === "win32" }, async (t) => {
  const root = await workspace(t, { "learning/tracks/topic/PROGRESS.md": "# 既有主题\n" });
  const outside = await workspace(t, { "PROGRESS.md": "# 其他工作区\n" });
  await symlink(join(root, "learning/tracks/topic"), join(root, "learning/tracks/alias"), "dir");
  await symlink(outside, join(root, "learning/tracks/outside"), "dir");
  const before = await snapshot(root);
  const report = inspect(root);
  assert.equal(report.candidates.length, 1);
  assert.equal(report.candidates[0].directory, join("learning", "tracks", "topic"));
  assert.equal(report.warnings.length, 1);
  assert.deepEqual(await snapshot(root), before);
});

test("从独立教学项目恢复学习根目录，兼容旧单主题和新 track", async (t) => {
  const root = await workspace(t, {
    "learning/PROGRESS.md": "# 旧主题进度\n",
    "learning/projects/demo/app/main.py": "# 项目源码示范\n",
    "learning/tracks/topic/PROGRESS.md": "# 新主题进度\n",
    "learning/tracks/topic/projects/service/src/main.py": "# 服务入口示范\n",
    "learning/tracks/topic/sessions/2026-10-12-004-project.md": "# 项目实践\n",
  });
  const before = await snapshot(root);
  const report = inspect(root);
  for (const relative of [
    "learning/projects/demo/app",
    "learning/tracks/topic/projects/service/src",
  ]) {
    const fromProject = inspect(join(root, relative));
    assert.equal(fromProject.workspace, report.workspace);
    assert.equal(fromProject.index, report.index);
    assert.deepEqual(fromProject.candidates, report.candidates);
  }
  assert.equal(report.candidates.find(({ directory }) => directory.endsWith("topic")).next_session_number, 5);
  assert.deepEqual(await snapshot(root), before);
});
