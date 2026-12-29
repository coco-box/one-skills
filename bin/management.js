import { createHash } from "node:crypto";
import { cp, lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

export const marker = ".one-skills.json";
export const userMeta = "_user_meta.json";
const ignored = (name) => name === ".DS_Store" || name === userMeta || name === marker;

export async function inspect(path) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

// 安装目录上层不跟随重定向，避免在工作区之外覆盖其他客户端的文件。
export async function checkParents(base, subpath) {
  let current = base;
  for (const part of subpath.split("/")) {
    current = join(current, part);
    const info = await inspect(current);
    if (!info) break;
    if (!info.isDirectory()) throw new Error(`安装路径必须经过真实目录：${current}`);
  }
}

export async function isManaged(path, name) {
  const file = join(path, marker);
  if (!(await inspect(file))?.isFile()) return false;
  const meta = JSON.parse(await readFile(file, "utf8"));
  return meta.package === "@coco-box/one-skills" && meta.skill === name;
}

async function checksum(path) {
  const hash = createHash("sha256");
  async function walk(current, relative = "") {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (ignored(entry.name)) continue;
      if (!entry.isDirectory() && !entry.isFile()) throw new Error(`技能包含链接或特殊文件，已保留：${current}`);
      const next = join(current, entry.name);
      const name = join(relative, entry.name);
      if (entry.isDirectory()) await walk(next, name);
      else {
        hash.update(name);
        hash.update(await readFile(next));
      }
    }
  }
  await walk(path);
  return hash.digest("hex");
}

async function optionalText(path) {
  const info = await inspect(path);
  if (!info) return null;
  if (!info.isFile()) throw new Error(`不覆盖链接或特殊配置文件：${path}`);
  return readFile(path, "utf8");
}

// 只提取控制调用的前置字段，保留多行值，不将旧版技能描述带入新版本。
async function controls(folder) {
  const text = await optionalText(join(folder, "SKILL.md"));
  const header = text?.match(/^---\r?\n([\s\S]*?)^---[ \t]*\r?$/m)?.[1] ?? "";
  const blocks = header.split(/(?=^[^\s#])/m);
  return blocks.filter((field) => /^(?:disable-model-invocation|user-invocable|disable-slash-command|allowed-tools)\s*:/.test(field))
    .map((field) => field.trimEnd()).sort().join("\n");
}

async function policy(folder) {
  await checkParents(folder, "agents");
  return optionalText(join(folder, "agents/openai.yaml"));
}

export async function checkLinkPolicy(folder, shared) {
  if ((await policy(folder)) !== (await policy(shared)) || (await controls(folder)) !== (await controls(shared))) {
    throw new Error(`${folder} 有不同的调用配置，已保留原目录。请先核对 SKILL.md 和 agents/openai.yaml`);
  }
}

// 先在同一文件系统准备好新版本，替换失败时原样恢复。
export async function replaceEntry(path, present, prepare, backup = false) {
  const parent = dirname(path);
  await mkdir(parent, { recursive: true });
  const stage = await mkdtemp(join(parent, ".one-skills-"));
  const next = join(stage, "new");
  const old = join(stage, "old");
  let restoreNeeded = false;
  try {
    await prepare(next);
    if (present) {
      await rename(path, old);
      restoreNeeded = true;
    }
    try {
      await rename(next, path);
    } catch (error) {
      if (restoreNeeded) {
        await rename(old, path);
        restoreNeeded = false;
      }
      throw error;
    }
    if (backup && present) {
      const saved = await mkdtemp(join(parent, ".one-skills-backup-"));
      await rename(old, join(saved, basename(path)));
      console.log(`本地内容有改动，已备份：${saved}`);
    }
    restoreNeeded = false;
  } finally {
    if (!restoreNeeded) await rm(stage, { recursive: true, force: true });
  }
}

export async function prepareCopy({ path, source, name, agent, present, version }) {
  const yaml = present ? await policy(path) : null;
  const flags = present ? await controls(path) : "";
  if (present && flags !== await controls(source)) {
    throw new Error(`${path} 的 SKILL.md 有独立调用策略，已保留原目录。请先核对本地配置`);
  }
  const meta = present ? await optionalText(join(path, userMeta)) : null;
  const old = present && await isManaged(path, name) ? JSON.parse(await readFile(join(path, marker), "utf8")) : null;
  const backup = present && (!old?.checksum || old.checksum !== await checksum(path));
  return () => replaceEntry(path, present, async (next) => {
    await cp(source, next, { recursive: true, filter: (file) => basename(file) !== ".DS_Store" });
    if (yaml !== null) {
      await mkdir(join(next, "agents"), { recursive: true });
      await writeFile(join(next, "agents/openai.yaml"), yaml);
    }
    if (meta !== null) await writeFile(join(next, userMeta), meta);
    await writeFile(join(next, marker), JSON.stringify({
      package: "@coco-box/one-skills", version, skill: name, agent, checksum: await checksum(next),
    }, null, 2) + "\n");
  }, backup);
}
