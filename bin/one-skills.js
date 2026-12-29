#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { agents, selectedAgents } from "./agents.js";
import { applyInstallations } from "./installations.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const catalog = JSON.parse(await readFile(join(root, "skills.json"), "utf8"));

function usage() {
  console.log(`one-skills：跨客户端管理 Agent Skills

用法：
  one-skills list
  one-skills agents
  one-skills install|update|link|uninstall [skill...] --agent <客户端列表> [--global] [--dry-run] [--force]

客户端：${Object.keys(agents).join(", ")}
用逗号分隔客户端。all 保留原有的 codex,cursor,claude 三个目标。
默认操作当前项目。未指定技能名时处理全部技能。--dry-run 仅预览。
共享安装：
  one-skills install learning-coach --agent agents --global
  one-skills link learning-coach --agent codex,antigravity,workbuddy --global
  one-skills update learning-coach --agent agents --global
替换已有托管副本需为 link 指定 --force。卸载链接只断开该入口。`);
}

function parse(argv) {
  const result = { command: argv[0], skills: [], agent: null, global: false, dryRun: false, force: false };
  if (result.command === "--help" || result.command === "-h") result.command = "help";
  for (let index = 1; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--agent" || value === "--tools") result.agent = argv[++index];
    else if (value === "--global") result.global = true;
    else if (value === "--dry-run") result.dryRun = true;
    else if (value === "--force") result.force = true;
    else if (value === "--all") result.skills = [];
    else if (value === "--help" || value === "-h") result.command = "help";
    else if (value.startsWith("-")) throw new Error(`未知选项：${value}`);
    else result.skills.push(value);
  }
  return result;
}

function selectedSkills(names) {
  if (!names.length) return catalog.skills;
  return [...new Set(names)].map((name) => {
    const skill = catalog.skills.find((item) => item.name === name);
    if (!skill) throw new Error(`不存在 skill：${name}`);
    return skill;
  });
}

try {
  const options = parse(process.argv.slice(2));
  if (!options.command || options.command === "help") usage();
  else if (options.command === "list") {
    for (const skill of catalog.skills) console.log(`${skill.name}\t${skill.description}`);
  } else if (options.command === "agents") {
    console.log("客户端\t项目目录\t用户目录");
    for (const [agent, paths] of Object.entries(agents)) {
      console.log(`${agent}\t${paths.project ?? "仅用户级"}\t~/${paths.global}`);
    }
  } else if (["install", "update", "link", "uninstall"].includes(options.command)) {
    await applyInstallations(root, selectedSkills(options.skills), selectedAgents(options.agent), options);
  } else throw new Error(`未知命令：${options.command}`);
} catch (error) {
  console.error(`错误：${error.message}`);
  process.exitCode = 1;
}
