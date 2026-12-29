import { copyFile, mkdir, readFile, readdir, readlink, realpath, rm, symlink, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, relative } from "node:path";
import { agents } from "./agents.js";
import { checkLinkPolicy, checkParents, inspect, isManaged, prepareCopy, replaceEntry, userMeta } from "./management.js";

async function requireShared({ home, shared, name }) {
  await checkParents(home, agents.agents.global);
  if (!(await inspect(shared))?.isDirectory() || !await isManaged(shared, name)
    || !(await inspect(join(shared, "SKILL.md")))?.isFile()) {
    throw new Error(`共享技能不存在或未托管，请先执行 one-skills install ${name} --agent agents --global`);
  }
}

async function validateLink(path, target) {
  const actual = await realpath(path).catch(() => null);
  if (actual !== target || (await inspect(target))?.isSymbolicLink()) {
    throw new Error(`拒绝改写外部或失效的软链接：${path}`);
  }
  return (await readlink(path)) === relative(dirname(path), target);
}

// WorkBuddy 的安装时间与导入来源属于各自客户端，只有技能内容共用。
async function inspectEntry(item) {
  const { path, shared } = item;
  const info = await inspect(path);
  if (!info) return {};
  if (info.isSymbolicLink()) {
    await requireShared(item);
    return { linked: true, current: await validateLink(path, shared) };
  }
  if (!info.isDirectory()) throw new Error(`目标不是技能目录：${path}`);
  const meta = await inspect(join(path, userMeta));
  if (meta && !meta.isFile()) throw new Error(`无效的客户端安装信息：${path}`);
  const entries = (await readdir(path, { withFileTypes: true }))
    .filter((entry) => entry.name !== userMeta && !(entry.name === ".DS_Store" && entry.isFile()));
  if (!entries.some((entry) => entry.isSymbolicLink())) return { split: !!meta, empty: !!meta && !entries.length };
  if (!meta || entries.some((entry) => !entry.isSymbolicLink())) {
    throw new Error(`目录内含独立链接，已保留：${path}`);
  }
  await requireShared(item);
  const names = await contentNames(shared);
  let current = entries.length === names.length;
  for (const { name } of entries) {
    // 旧版本分项若已被移除，只认可原来直接指向同名共享内容的链接。
    if (!names.includes(name) && await readlink(join(path, name)) === relative(path, join(shared, name))) {
      current = false;
      continue;
    }
    if (!await validateLink(join(path, name), join(shared, name))) current = false;
  }
  return { linked: true, split: true, current };
}

async function contentNames(shared) {
  return (await readdir(shared)).filter((name) => name !== userMeta && name !== ".DS_Store");
}

async function linkEntry({ path, shared, present, split }) {
  await replaceEntry(path, present, async (next) => {
    if (!split) return symlink(relative(dirname(path), shared), next, "dir");
    await mkdir(next);
    await copyFile(join(path, userMeta), join(next, userMeta));
    for (const name of await contentNames(shared)) {
      const target = join(shared, name);
      const info = await inspect(target);
      if (!info || info.isSymbolicLink()) throw new Error(`异常的共享内容：${target}`);
      await symlink(relative(path, target), join(next, name), info.isDirectory() ? "dir" : "file");
    }
  });
}

async function detach({ path, split }) {
  if (!split) return unlink(path);
  for (const entry of await readdir(path, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) await unlink(join(path, entry.name));
  }
}

// 只刷新已链接的 WorkBuddy 入口。升级新增顶层资源时，导入记录仍留在客户端目录。
async function refreshImports({ home, shared, name }) {
  for (const agent of ["workbuddy", "workbuddy-ai"]) {
    const subpath = agents[agent].global;
    const path = join(home, subpath, name);
    if (!(await inspect(path))?.isDirectory()) continue;
    if (!(await inspect(join(path, userMeta)))?.isFile()) continue;
    const file = join(path, "SKILL.md");
    if (!(await inspect(file))?.isSymbolicLink() || await realpath(file).catch(() => null) !== join(shared, "SKILL.md")) continue;
    await checkParents(home, subpath);
    const state = await inspectEntry({ home, shared, name, path });
    if (state.linked && !state.current) await linkEntry({ path, shared, split: true, present: true });
  }
}

async function plan(item, options) {
  const { path, name, shared, source } = item;
  const { command, force, global } = options;
  if (path === source) throw new Error(`目标与技能源码相同：${path}`);
  if (path === shared && (!global || command === "link")) throw new Error("不能将共享实体链接到自身或作为项目入口覆盖");
  const state = await inspectEntry(item);
  const present = !!(await inspect(path));
  const entry = { ...item, ...state, present };
  const owned = present && !state.linked && await isManaged(path, name);

  if (command === "link") {
    await requireShared(item);
    if (state.current) return { path, text: "已链接" };
    if (present && !state.linked && !state.empty) {
      if (!owned || !force) throw new Error(`${path} 已存在。仅可用 --force 转换 one-skills 托管副本`);
      await checkLinkPolicy(path, shared);
    }
    return { path, text: `链接到 ${shared}`, run: () => linkEntry(entry) };
  }

  if (command === "uninstall") {
    if (!present || state.empty) return { path, text: "未安装" };
    if (state.linked) return { path, text: "断开链接", run: () => detach(entry) };
    if (path === shared && !force) throw new Error("请先断开所有入口，确认后使用 --force 卸载共享实体");
    if (!owned && !force) throw new Error(`${path} 不是 one-skills 管理的目录`);
    return { path, text: "卸载", run: () => rm(path, { recursive: true }) };
  }

  if (state.linked) {
    if (command !== "update" || !global) {
      throw new Error(`${path} 已链接，请执行 one-skills update ${name} --agent agents --global`);
    }
    // 由全局兼容入口发起更新时，只在已经验证过的共享位置更新一次。
    return plan({ ...item, agent: "agents", path: shared }, options);
  }
  if (present && command === "install" && !force) throw new Error(`${path} 已存在，请使用 update 或 --force`);
  if (present && !owned && !force) throw new Error(`${path} 不是 one-skills 管理的目录，已保留`);
  const copy = await prepareCopy(entry);
  return {
    path, text: present ? "更新" : "安装",
    async run() {
      await copy();
      if (path === shared && present) await refreshImports(item);
    },
  };
}

export async function applyInstallations(root, skills, targets, options) {
  const home = await realpath(homedir());
  const base = options.global ? home : process.cwd();
  const version = JSON.parse(await readFile(join(root, "package.json"), "utf8")).version;
  const plans = new Map();
  for (const agent of targets) {
    const subpath = agents[agent][options.global ? "global" : "project"];
    if (!subpath) throw new Error(`${agent} 仅支持 --global`);
    await checkParents(base, subpath);
    for (const skill of skills) {
      const path = join(base, subpath, skill.name);
      const shared = join(home, agents.agents.global, skill.name);
      const action = await plan({ home, shared, path, name: skill.name, source: join(root, skill.path), agent, version }, options);
      plans.set(action.path, action);
    }
  }
  for (const { path, text, run } of plans.values()) {
    console.log(`${options.dryRun ? "[预览] " : ""}${text}：${path}`);
    if (!options.dryRun) await run?.();
  }
}
