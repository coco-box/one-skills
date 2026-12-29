// 路径相对于项目根目录或主目录。没有确认过的项目级入口不自动创建。
export const agents = {
  agents: { project: ".agents/skills", global: ".agents/skills" },
  codex: { project: ".codex/skills", global: ".codex/skills" },
  cursor: { project: ".cursor/skills", global: ".cursor/skills" },
  claude: { project: ".claude/skills", global: ".claude/skills" },
  antigravity: { project: ".agents/skills", global: ".gemini/config/skills" },
  workbuddy: { project: ".codebuddy/skills", global: ".workbuddy/skills" },
  "workbuddy-ai": { project: null, global: ".workbuddy-ai/skills" },
  codebuddy: { project: ".codebuddy/skills", global: ".codebuddy/skills" },
  gemini: { project: ".gemini/skills", global: ".gemini/skills" },
  copilot: { project: ".github/skills", global: ".copilot/skills" },
  opencode: { project: ".opencode/skills", global: ".config/opencode/skills" },
  trae: { project: ".trae/skills", global: ".trae/skills" },
  dsh: { project: ".dsh/skills", global: ".dsh/skills" },
  openclaw: { project: "skills", global: ".openclaw/skills" },
  lingma: { project: ".lingma/skills", global: ".lingma/skills" },
  zcode: { project: ".zcode/skills", global: ".zcode/skills" },
};

const aliases = new Map([
  ["claude-code", "claude"],
  ["google-antigravity", "antigravity"],
  ["workbody", "workbuddy"],
  ["gemini-cli", "gemini"],
  ["github-copilot", "copilot"],
  ["deepseek-harness", "dsh"],
]);

export function selectedAgents(value) {
  const input = value?.trim().toLowerCase();
  if (!input) throw new Error("请使用 --agent 指定客户端");
  // 保持旧命令的操作范围，避免升级时批量安装或卸载到新增的客户端。
  if (input === "all") return ["codex", "cursor", "claude"];
  const names = new Set();
  for (const part of input.split(",")) {
    const key = part.trim();
    if (!key) throw new Error("--agent 的客户端名称不能为空");
    const name = aliases.get(key) ?? key;
    if (!Object.hasOwn(agents, name)) throw new Error(`不支持的客户端：${key}`);
    names.add(name);
  }
  return [...names];
}
