import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { lstat, mkdir, mkdtemp, readFile, readdir, readlink, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { test } from "node:test";

const cli = resolve(import.meta.dirname, "../bin/one-skills.js");
const skill = "learning-coach";

async function fixture(t) {
  const root = await mkdtemp(join(await realpath(tmpdir()), "one-skills-shared-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const home = join(root, "临时用户");
  const cwd = join(home, "文档", "测试项目");
  await mkdir(cwd, { recursive: true });

  function run(command, agent, ...flags) {
    const result = spawnSync(process.execPath, [cli, command, skill, "--agent", agent, ...flags], {
      cwd,
      env: { HOME: home, USERPROFILE: home, PATH: process.env.PATH },
      encoding: "utf8",
    });
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    return result;
  }
  function ok(...args) {
    const result = run(...args);
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  }
  return { home, cwd, run, ok, shared: join(home, ".agents/skills", skill) };
}

async function missing(path) {
  await assert.rejects(lstat(path), { code: "ENOENT" });
}

async function pointsTo(entry, target) {
  assert.equal(isAbsolute(await readlink(entry)), false, "入口应保存相对路径");
  assert.equal(await realpath(entry), await realpath(target));
}

test("共享技能须先安装，预览只报告计划，旧版 all 仍仅包含三个客户端", async (t) => {
  const { home, cwd, shared, run, ok } = await fixture(t);
  const initial = await readdir(home);
  assert.notEqual(run("link", "codex").status, 0);
  await missing(shared);
  await missing(join(cwd, ".codex/skills", skill));
  assert.match(ok("install", "agents", "--global", "--dry-run"), /预览/);
  assert.deepEqual(await readdir(home), initial);
  ok("install", "agents", "--global");
  const installed = await readdir(home);
  assert.match(ok("link", "codex,antigravity,workbuddy", "--global", "--dry-run"), /预览/);
  assert.deepEqual(await readdir(home), installed);
  ok("install", "all", "--global");
  assert.deepEqual((await readdir(home)).sort(), [...installed, ".codex", ".cursor", ".claude"].sort());
  for (const agent of ["codex", "cursor", "claude"]) {
    assert.ok((await lstat(join(home, "." + agent, "skills", skill))).isDirectory());
  }
});

test("多客户端和项目以相对路径共享，重复链接幂等，卸载只断开选中的入口", async (t) => {
  const { home, cwd, shared, ok } = await fixture(t);
  ok("install", "agents", "--global");
  const project = join(cwd, ".codex/skills", skill);
  const hosts = [".codex", ".cursor", ".claude", ".gemini/config", ".workbuddy"];
  const agents = "codex,cursor,claude,antigravity,workbuddy";
  ok("link", agents, "--global");
  ok("link", agents, "--global");
  ok("link", "workbody", "--global");
  ok("link", "codex");
  for (const host of hosts) await pointsTo(join(home, host, "skills", skill), shared);
  await pointsTo(project, shared);
  const text = await readFile(join(shared, "SKILL.md"), "utf8");
  assert.match(text, /name: learning-coach/);
  ok("uninstall", "codex");
  await missing(project);
  await pointsTo(join(home, ".codex/skills", skill), shared);
  assert.equal(await readFile(join(shared, "SKILL.md"), "utf8"), text);
});

test("替换托管副本需要显式授权，更新不拆散共享入口或重置调用策略", async (t) => {
  const { home, cwd, shared, run, ok } = await fixture(t);
  ok("install", "agents", "--global");
  ok("install", "codex");
  const entry = join(cwd, ".codex/skills", skill);
  assert.notEqual(run("link", "codex").status, 0);
  assert.ok((await lstat(entry)).isDirectory());
  ok("link", "codex", "--force");
  await pointsTo(entry, shared);
  const policy = join(shared, "agents/openai.yaml");
  const explicit = "policy:\n  allow_implicit_invocation: false\n";
  await mkdir(dirname(policy), { recursive: true });
  await writeFile(policy, explicit);
  const source = join(shared, "SKILL.md");
  const original = await readFile(source, "utf8");
  await writeFile(source, "旧版\n");
  const result = run("update", "codex");
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /--agent agents --global/);
  assert.equal(await readFile(source, "utf8"), "旧版\n");
  await pointsTo(entry, shared);
  ok("link", "codex", "--global");
  ok("update", "codex", "--global");
  await pointsTo(join(home, ".codex/skills", skill), shared);
  assert.equal(await readFile(source, "utf8"), original);
  assert.equal(await readFile(policy, "utf8"), explicit);
  ok("update", "agents", "--global");
  await pointsTo(entry, shared);
  assert.equal(await readFile(join(entry, "agents/openai.yaml"), "utf8"), explicit);
});

test("调用策略冲突时即使强制链接也应保留两端配置", async (t) => {
  const { cwd, shared, run, ok } = await fixture(t);
  ok("install", "agents", "--global");
  ok("install", "codex");
  const entry = join(cwd, ".codex/skills", skill);
  const configs = [[entry, false], [shared, true]].map(([folder, allowed]) => [
    join(folder, "agents/openai.yaml"), `policy:\n  allow_implicit_invocation: ${allowed}\n`,
  ]);
  for (const [path, content] of configs) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }
  assert.notEqual(run("link", "codex", "--force").status, 0);
  assert.ok((await lstat(entry)).isDirectory());
  for (const [path, content] of configs) assert.equal(await readFile(path, "utf8"), content);
});

test("保留本地显式调用限制，多客户端预检失败时不改动其他入口", async (t) => {
  const { cwd, run, ok } = await fixture(t);
  ok("install", "agents", "--global");
  ok("install", "claude");
  const file = join(cwd, ".claude/skills", skill, "SKILL.md");
  const local = (await readFile(file, "utf8")).replace(/^---\n/, "---\ndisable-model-invocation: true\n");
  await writeFile(file, local);
  assert.notEqual(run("link", "codex,claude", "--force").status, 0);
  await missing(join(cwd, ".codex/skills", skill));
  assert.equal(await readFile(file, "utf8"), local);
  run("update", "claude");
  assert.match(await readFile(file, "utf8"), /^disable-model-invocation: true$/m);
});

test("未托管的客户端目录和共享目录不能被当成已安装版本", async (t) => {
  const { cwd, shared, run, ok } = await fixture(t);
  const entry = join(cwd, ".cursor/skills", skill);
  await mkdir(entry, { recursive: true });
  await writeFile(join(entry, "SKILL.md"), "用户维护的技能\n");
  ok("install", "agents", "--global");
  assert.notEqual(run("link", "cursor", "--force").status, 0);
  assert.equal(await readFile(join(entry, "SKILL.md"), "utf8"), "用户维护的技能\n");
  await rm(join(shared, ".one-skills.json"));
  assert.notEqual(run("link", "codex").status, 0);
  await missing(join(cwd, ".codex/skills", skill));
});

test("WorkBuddy 已有分项链接时保留导入元数据和共享内容", async (t) => {
  const { home, shared, ok } = await fixture(t);
  ok("install", "agents", "--global");
  const entry = join(home, ".workbuddy/skills", skill);
  await mkdir(entry, { recursive: true });
  const metadata = '{"source":"userImport","installedAt":123}\n';
  await writeFile(join(entry, "_user_meta.json"), metadata);
  for (const name of ["SKILL.md", "references", "scripts"]) {
    await symlink(relative(entry, join(shared, name)), join(entry, name), name === "SKILL.md" ? "file" : "dir");
  }
  ok("link", "workbuddy", "--global");
  ok("update", "agents", "--global");
  assert.equal(await readFile(join(entry, "_user_meta.json"), "utf8"), metadata);
  assert.equal(await realpath(join(entry, "SKILL.md")), await realpath(join(shared, "SKILL.md")));
  await missing(join(shared, "_user_meta.json"));
});

test("外部链接即使带安装标记也不能被跟随写入，悬空链接也不能被强制替换", async (t) => {
  const { home, cwd, run, ok } = await fixture(t);
  ok("install", "agents", "--global");
  const outside = join(home, "用户目录");
  const file = join(outside, "SKILL.md");
  await mkdir(outside);
  await writeFile(file, "原始内容");
  await writeFile(join(outside, ".one-skills.json"), JSON.stringify({ package: "@coco-box/one-skills", skill, agent: "codex" }));
  await symlink(outside, join(cwd, ".claude"), "dir");
  assert.notEqual(run("install", "claude", "--force").status, 0);
  await missing(join(outside, "skills"));
  for (const [agent, target] of [["codex", outside], ["cursor", join(home, "缺失目录")]]) {
    const entry = join(cwd, "." + agent, "skills", skill);
    await mkdir(dirname(entry), { recursive: true });
    await symlink(target, entry, "dir");
    for (const command of ["update", "install", "link"]) {
      assert.notEqual(run(command, agent, "--force").status, 0);
      assert.equal(await readlink(entry), target);
      assert.equal(await readFile(file, "utf8"), "原始内容");
      await missing(join(home, "缺失目录"));
    }
  }
});

test("同一路径只操作一次，旧客户端别名和扩展目标均可用", async (t) => {
  const { home, cwd, ok, run, shared } = await fixture(t);
  const projectTargets = "agents,Antigravity,workbody,codebuddy,cursor,claude-code,codex";
  const report = ok("install", projectTargets);
  assert.equal(report.trim().split("\n").length, 5);
  for (const path of [".agents", ".codebuddy", ".cursor", ".claude", ".codex"]) {
    assert.ok((await lstat(join(cwd, path, "skills", skill))).isDirectory());
  }
  assert.notEqual(run("install", "workbuddy-ai").status, 0);
  assert.notEqual(run("install", "constructor").status, 0);
  ok("install", "agents", "--global");
  ok("link", "gemini-cli,github-copilot,opencode,trae,deepseek-harness,openclaw,lingma,zcode,workbuddy-ai", "--global");
  for (const path of [".gemini", ".copilot", ".config/opencode", ".trae", ".dsh", ".openclaw", ".lingma", ".zcode", ".workbuddy-ai"]) {
    await pointsTo(join(home, path, "skills", skill), shared);
  }
  assert.notEqual(run("uninstall", "agents", "--global").status, 0);
  assert.ok((await lstat(shared)).isDirectory());
});

test("转换两级链接并保留 WorkBuddy 元数据，更新自动补齐缺失的入口", async (t) => {
  const { home, cwd, ok, shared } = await fixture(t);
  ok("install", "codex,agents", "--global");
  const codex = join(home, ".codex/skills", skill);
  const entry = join(home, ".workbuddy/skills", skill);
  const project = join(cwd, ".codex/skills", skill);
  await mkdir(dirname(project), { recursive: true });
  await symlink(codex, project, "dir");
  await mkdir(entry, { recursive: true });
  await writeFile(join(entry, "_user_meta.json"), "{}");
  await symlink(join(codex, "SKILL.md"), join(entry, "SKILL.md"), "file");
  ok("link", "codex", "--global", "--force");
  ok("link", "codex");
  ok("link", "workbuddy", "--global");
  assert.equal(await readlink(project), relative(dirname(project), shared));
  await rm(join(entry, "references"));
  ok("update", "agents", "--global");
  await pointsTo(join(entry, "references"), join(shared, "references"));
  ok("uninstall", "workbuddy", "--global");
  assert.deepEqual(await readdir(entry), ["_user_meta.json"]);
  await pointsTo(project, shared);
});

test("更新托管安装时备份本地附加文件", async (t) => {
  const { ok, shared } = await fixture(t);
  ok("install", "agents", "--global");
  await writeFile(join(shared, "笔记.md"), "用户原文");
  ok("update", "agents", "--global");
  const backup = (await readdir(dirname(shared))).find((name) => name.startsWith(".one-skills-backup-"));
  assert.ok(backup);
  assert.equal(await readFile(join(dirname(shared), backup, skill, "笔记.md"), "utf8"), "用户原文");
});
