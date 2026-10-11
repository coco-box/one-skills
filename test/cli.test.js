import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { spawnSync } from "node:child_process";

const cli = resolve(import.meta.dirname, "../bin/one-skills.js");

function run(args, cwd) {
  return spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });
}

test("列出清单", () => {
  const result = run(["list"], process.cwd());
  assert.equal(result.status, 0);
  assert.match(result.stdout, /learning-coach/);
  assert.match(result.stdout, /generate-design-md/);
});

test("显示帮助", () => {
  const result = run(["--help"], process.cwd());
  assert.equal(result.status, 0);
  assert.match(result.stdout, /跨客户端管理 Agent Skills/);
});

test("安装、更新和卸载项目 skill", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "one-skills-"));
  assert.equal(run(["install", "learning-coach", "--agent", "codex"], cwd).status, 0);
  const installed = join(cwd, ".codex/skills/learning-coach");
  assert.match(await readFile(join(installed, "SKILL.md"), "utf8"), /name: learning-coach/);
  assert.equal(run(["update", "--agent", "codex"], cwd).status, 0);
  assert.equal(run(["uninstall", "--agent", "codex"], cwd).status, 0);
  assert.notEqual(run(["install", "unknown", "--agent", "codex"], cwd).status, 0);
});

test("预览不写文件", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "one-skills-preview-"));
  const result = run(["install", "--agent", "all", "--dry-run"], cwd);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /\[预览\]/);
});

test("安装 generate-design-md 及其配套资源", async () => {
  const cwd = await mkdtemp(join(tmpdir(), "one-skills-design-"));
  const result = run(["install", "generate-design-md", "--agent", "cursor"], cwd);
  assert.equal(result.status, 0);
  const installed = join(cwd, ".cursor/skills/generate-design-md");
  assert.match(await readFile(join(installed, "SKILL.md"), "utf8"), /name: generate-design-md/);
  assert.match(await readFile(join(installed, "assets/DESIGN.template.md"), "utf8"), /Source Scope/);
  assert.match(await readFile(join(installed, "scripts/audit_design_md.py"), "utf8"), /python/);
});

test("三个客户端更新已有技能时保留全部学习数据并携带兼容检查器", async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), "one-skills-learning-data-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const files = {
    "learning/INDEX.md": "# 索引\n最后学习日期：2026-01-01\n自定义字段：保留\n",
    "learning/PROGRESS.md": "# 早期进度\n已完成第一阶段。\n",
    "learning/plan.md": "# 早期计划\n",
    "learning/sessions/2026-01-01-007-review.md": "# 原始会话\n",
    "learning/artifacts/phase-1/quiz-functions-answers.md": "历史作答与批改\n",
    "learning/tracks/2026-01-01-topic/PROGRESS.md": "# 已有主题进度\n",
    "learning/tracks/2026-01-01-topic/artifacts/phase-01/001-basics/quiz-review.md": "[历史证据](quiz-response.md)\n",
    "learning/tracks/2026-01-01-topic/artifacts/phase-01/001-basics/quiz-response.md": "用户原始回答\n",
  };
  for (const [relative, content] of Object.entries(files)) {
    const path = join(cwd, relative);
    await mkdir(resolve(path, ".."), { recursive: true });
    await writeFile(path, content);
  }
  async function snapshot(directory, relative = "") {
    const result = {};
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      const key = join(relative, entry.name);
      if (entry.isDirectory()) {
        result[key] = "目录";
        Object.assign(result, await snapshot(path, key));
      } else result[key] = (await readFile(path)).toString("hex");
    }
    return result;
  }
  const before = await snapshot(join(cwd, "learning"));
  const source = resolve(import.meta.dirname, "../skills/learning-coach");
  for (const agent of ["codex", "cursor", "claude"]) {
    const installed = join(cwd, `.${agent}/skills/learning-coach`);
    await mkdir(installed, { recursive: true });
    await writeFile(join(installed, "SKILL.md"), "旧版技能包\n");
    await writeFile(join(installed, ".one-skills.json"), JSON.stringify({ package: "@coco-box/one-skills", version: "0.1.4", skill: "learning-coach", agent }));
    const updated = run(["update", "learning-coach", "--agent", agent], cwd);
    assert.equal(updated.status, 0, updated.stderr);
    for (const relative of ["SKILL.md", "references/journal-format.md", "scripts/inspect_learning_archive.py"]) {
      assert.deepEqual(await readFile(join(installed, relative)), await readFile(join(source, relative)));
    }
    assert.deepEqual(await snapshot(join(cwd, "learning")), before);
  }
});
