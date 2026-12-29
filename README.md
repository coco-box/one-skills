# one-skills

个人维护、可分享的 Agent Skills 集合。可用 npm CLI 在项目内独立安装技能，也可以在本机安装一份，让 Codex、Antigravity、WorkBuddy 等客户端通过软链接共用。

## 安装

无需全局安装 CLI。使用 `@latest` 可以直接运行 npm 上的最新版本。

```bash
# 查看当前提供的 skill
pnpm dlx @coco-box/one-skills@latest list

# 查看安装目标及项目级、用户级目录
pnpm dlx @coco-box/one-skills@latest agents
```

### 多个客户端共用一份技能

以 `learning-coach` 为例，先把实体安装到 `~/.agents/skills/learning-coach/`，再给需要兼容入口的客户端建立软链接。

```bash
pnpm dlx @coco-box/one-skills@latest install learning-coach --agent agents --global
pnpm dlx @coco-box/one-skills@latest link learning-coach --agent codex,antigravity,workbuddy --global

# 可选，在当前项目给指定客户端建立入口
pnpm dlx @coco-box/one-skills@latest link learning-coach --agent cursor,claude

# 日后只需更新一次
pnpm dlx @coco-box/one-skills@latest update learning-coach --agent agents --global
```

已有独立安装时，先备份自定义内容，用 `link ... --force --dry-run` 预览替换范围，再去掉 `--dry-run` 执行。只有 one-skills 托管且调用策略兼容的副本才能用 `link --force` 转换。未托管目录、指向其他位置的链接和断链需要先手动核对。WorkBuddy 已有的 `_user_meta.json` 会保留在原目录中。

部分客户端会自动发现 `~/.agents/skills/` 中的技能，即使不创建专用链接，也可能在更多项目或客户端中看到它们。只为需要的入口建链接。项目链接依赖本机的共享目录，团队仓库如需克隆后直接使用，请选择项目级独立安装。Windows 需要具备创建符号链接的权限。

### 安装单个 skill

```bash
# 学习规划、辅导、练习、复盘与留痕
pnpm dlx @coco-box/one-skills@latest install learning-coach --agent codex

# 从项目、网站或截图生成 DESIGN.md 与明暗预览
pnpm dlx @coco-box/one-skills@latest install generate-design-md --agent codex
```

默认安装到当前项目。将 `codex` 换成下表中支持项目级目录的目标即可切换客户端。

### 安装多个或全部 skill

```bash
# 一次安装指定的两个 skill
pnpm dlx @coco-box/one-skills@latest install \
  learning-coach generate-design-md \
  --agent codex

# 给当前项目的三个客户端安装全部 skill
pnpm dlx @coco-box/one-skills@latest install --agent all

# 安装到当前用户，供所有项目使用
pnpm dlx @coco-box/one-skills@latest install --agent codex,cursor,claude --global
```

使用 npm 时，可以把 `pnpm dlx` 换成 `npx`。

```bash
npx @coco-box/one-skills@latest list
```

### 安装目标

`--agent` 接受单个名称或逗号分隔的组合，不区分大小写。为保持旧脚本的操作范围，`--agent all` 仍仅选择 `codex,cursor,claude`。其余目标按需点名。

| 目标 | 别名 | 当前项目 | 用户级（`--global`） |
| --- | --- | --- | --- |
| `agents`（共享目录） | — | `.agents/skills/` | `~/.agents/skills/` |
| `codex` | — | `.codex/skills/` | `~/.codex/skills/` |
| `cursor` | — | `.cursor/skills/` | `~/.cursor/skills/` |
| `claude` | `claude-code` | `.claude/skills/` | `~/.claude/skills/` |
| `antigravity` | `google-antigravity` | `.agents/skills/` | `~/.gemini/config/skills/` |
| `workbuddy` | `workbody` | `.codebuddy/skills/` | `~/.workbuddy/skills/` |
| `workbuddy-ai`（旧版） | — | 仅用户级 | `~/.workbuddy-ai/skills/` |
| `codebuddy` | — | `.codebuddy/skills/` | `~/.codebuddy/skills/` |
| `gemini` | `gemini-cli` | `.gemini/skills/` | `~/.gemini/skills/` |
| `copilot` | `github-copilot` | `.github/skills/` | `~/.copilot/skills/` |
| `opencode` | — | `.opencode/skills/` | `~/.config/opencode/skills/` |
| `trae` | — | `.trae/skills/` | `~/.trae/skills/` |
| `dsh` | `deepseek-harness` | `.dsh/skills/` | `~/.dsh/skills/` |
| `openclaw` | — | `skills/` | `~/.openclaw/skills/` |
| `lingma` | — | `.lingma/skills/` | `~/.lingma/skills/` |
| `zcode` | — | `.zcode/skills/` | `~/.zcode/skills/` |

`install` 会复制完整技能，并在 `.one-skills.json` 记录来源版本。表中同一路径指向同一安装位置，例如 WorkBuddy 和 CodeBuddy 共用项目级目录。对其中一个入口的操作也会影响读取该位置的其他客户端。

## 使用

客户端通过 `SKILL.md` 识别技能。能否自动触发、如何显式点名以及是否需要工作区信任，由各客户端的配置和技能的调用策略决定。

### `learning-coach`

这是通用学习技能，适合不同领域的从零学习、学习计划、备考、课程辅导、练习诊断和复盘。它依据可信材料组织范围适当的短课，先让学习者作答，再给提示与解析，并根据实际表现安排主动回忆、间隔复习和迁移练习。

进入持续学习后，默认把会话、材料、作答、批改、进度和复习安排沉淀到目标工作区，无需额外说“记录本次”。用户明确指定的目录优先，否则使用当前工作目录；同一工作区可以管理多个独立学习目标。如果本次不希望落盘，直接说明“不记录”或“只在对话中回答”。

默认先交付一节课声明范围内的完整讲义和练习，再逐题辅导；内容过多就拆成多节完整课。后续作答、评阅和进度会增量维护，讲义发现错误时会按完整结构修订。

默认在对话与 Markdown 中学习。需要图解、模拟、交互自测，或你偏好浏览器时，可以按需生成 HTML；HTML 中的答题结果需被教练实际观察到或由你提交，才会更新相应学习记录。生成或打开课件不等于完成，更不等于掌握。

整个主题的既定学习目标完成后，教练会询问是否整理成正式课程博客。你同意后，它会汇总该主题的全部可用会话、课程、练习、作答、评阅和复习资料，按知识顺序组织完整正文；内容集中时生成单篇，主题庞大时自动分章生成系列。默认保存到主题内的 `blog/`，提供讲解、示例、典型误区、练习解析、来源和阅读导航。选择稍后或不生成后，普通复习不会重复询问。

只保存了会话摘要或无法读取完整历史聊天时，会如实说明材料范围。正式稿件可供你发布，生成文章不代表已经在博客平台发布。

示例：

```text
请使用 learning-coach，根据我每周 6 小时的时间，制定一个 8 周的线性代数学习计划。
```

```text
请使用 learning-coach 继续学习，先恢复我的进度。如果存在多个合理主题，请说明为什么无法确定，列出候选，等我选择。
```

```text
请使用 learning-coach，我今天有 30 分钟，继续之前的线性代数学习。先安排一次闭卷回忆，再根据我的作答决定今天的内容。
```

```text
请使用 learning-coach 查看这个工作区的全部学习进度，不修改状态。
```

```text
请使用 learning-coach，根据我已经学完的【主题】的全部可用学习记录，整理一套可以直接发布的系列课程博客，篇数和章节结构由你判断。
```

也可以指定“本课用 HTML 展示”“给我完整解析”或“这次只聊天”。完整讲义默认交付，测评先作答后解析；用户要求完整解析时按其选择交付，并区分自练与独立测评的证据。

学习档案采用多主题结构：

```text
learning/
├── INDEX.md
└── tracks/
    └── YYYY-MM-DD-topic-slug/
        ├── PROGRESS.md
        ├── plan.md
        ├── sessions/
        ├── artifacts/
        └── projects/
```

每个 track 按阶段和知识单元相邻保存讲义、题目、作答、评阅与复测。`PROGRESS.md` 分别保存学习位置、表现证据和复习任务；跨课来源按需记录在 track 的 `SOURCES.md`。续学无法唯一判断主题时，会解释原因并列出候选，得到明确选择后再产课或更新状态。

单文件小示范可留在课程目录；需要多模块、依赖或服务运行的教学项目单独放在 `projects/<project-slug>/`，源码、测试及运行环境由项目管理，课程与项目通过链接关联。已有独立 `labs/` 目录可以继续使用。

修改本地仓库后，如需立即使用本地版本，可从仓库根目录安装到对应客户端。以下示例选择 Codex、Cursor 和 Claude Code，也可将 `all` 换为其他目标或逗号分隔的组合。

```bash
node bin/one-skills.js install learning-coach --agent all --global

# 已经由 one-skills 安装时使用更新
node bin/one-skills.js update learning-coach --agent all --global
```

这些命令使用本地源码；`pnpm dlx @coco-box/one-skills@latest` 使用 npm 已发布版本，尚未发布的本地修改不会通过它获取。

### `generate-design-md`

适合从本地前端项目、公开网站 URL、页面截图或混合来源中提取设计 token、组件规则与设计推理，并生成：

- `DESIGN.md`
- `preview.html`
- `preview-dark.html`

示例：

```text
请使用 generate-design-md，分析当前前端项目的组件、CSS 和设计 token，在项目根目录生成 DESIGN.md、preview.html 和 preview-dark.html。
```

```text
请根据这个公开网站 URL 和我提供的移动端截图整理一套非官方设计系统，明确哪些值来自证据、哪些是推断，并生成明暗预览。
```

该 skill 会运行自带的 Python 审计脚本检查 token 引用、占位符、预览结构和文档一致性。分析网站或截图时，客户端仍需具备相应的浏览器、截图或联网能力。

## 更新与卸载

```bash
# 更新当前项目中独立安装的 Codex 技能
pnpm dlx @coco-box/one-skills@latest update learning-coach --agent codex

# 更新当前项目三个客户端中的全部 skill
pnpm dlx @coco-box/one-skills@latest update --agent all

# 更新用户级安装
pnpm dlx @coco-box/one-skills@latest update --agent codex,cursor,claude --global

# 卸载指定 skill
pnpm dlx @coco-box/one-skills@latest uninstall generate-design-md --agent cursor

# 移除当前项目的 Claude Code 链接，保留共享实体
pnpm dlx @coco-box/one-skills@latest uninstall learning-coach --agent claude
```

更新用户级链接时，CLI 会更新共享实体，所有链接同步生效。更新项目级链接时，CLI 会提示显式运行 `update learning-coach --agent agents --global`，避免项目命令改写用户级文件。

更新会保留本地的 `agents/openai.yaml` 和 WorkBuddy 导入信息。若 `SKILL.md` 的显式或隐式调用配置与新版本冲突，CLI 会停止并提示核对。已安装的内容与原始校验值不一致时，更新会在安装目录旁保留 `.one-skills-backup-*` 备份。使用 `link --force` 转换副本之前，请自行备份修改过的正文。

卸载链接只移除入口。若要删除共享实体，先在相关项目及客户端移除依赖它的入口，避免遗留断链，再执行 `uninstall learning-coach --agent agents --global --force`。

## CLI

```text
one-skills list
one-skills agents
one-skills install [skill...] --agent <目标> [--global] [--dry-run] [--force]
one-skills link [skill...] --agent <目标> [--global] [--dry-run] [--force]
one-skills update [skill...] --agent <目标> [--global] [--dry-run]
one-skills uninstall [skill...] --agent <目标> [--global] [--dry-run] [--force]
```

- 未给 skill 名时处理全部 skill。
- `--dry-run` 只展示将发生的文件变更。
- `install` 遇到同名目录时默认停止，已有托管安装请用 `update`。
- `link` 需要先用 one-skills 在用户级 `agents` 目录安装对应技能。
- `update` 用当前 npm 包内版本替换目标 skill，只覆盖带 one-skills 安装标记的目录。要先获取最新版，可使用 `pnpm dlx @coco-box/one-skills@latest update ...`。

## 仓库结构

```text
skills/                    # 唯一事实来源：每个子目录是一个独立 skill
  learning-coach/
    SKILL.md
    references/
    scripts/
  generate-design-md/
    SKILL.md
    agents/
    assets/
    references/
    scripts/
bin/one-skills.js          # 无运行时依赖的跨平台 CLI
bin/agents.js              # 安装目录和客户端别名
bin/installations.js       # 安装计划、共享链接和客户端入口
bin/management.js          # 托管标记、策略检查和目录替换
skills.json                # 对外 skill 清单
scripts/validate-skills.js # 静态校验
test/                      # CLI 集成测试
.github/workflows/         # 持续集成检查
```

## 当前 skills

- `learning-coach`：通用学习规划、可信材料短课、先作答后反馈、错题诊断与间隔复习，按目标维护多主题档案及掌握证据；主题学完后经确认整理可发布的课程博客，HTML 按需生成。
- `generate-design-md`：从本地前端项目、在线网站或截图中提取可复用的视觉语言，生成 `DESIGN.md`、`preview.html` 与 `preview-dark.html`，并执行一致性审计。

## 兼容性说明

仓库采用通用的 Agent Skills 目录结构：每个 skill 都以带 `name` 和 `description` frontmatter 的 `SKILL.md` 为入口，额外资源按需加载。各客户端仍可能调整发现路径；CLI 将路径差异集中在一个映射中，后续只需更新安装器而无需复制 skill 内容。

`learning-coach` 的教学和学习档案规则与客户端无关；README 中的客户端名称用于说明安装目标，自然语言“请使用 learning-coach”可用于不同客户端，专属快捷调用语法由客户端决定。

### 更新后的存量学习档案

更新 CLI 技能包只替换对应客户端的技能安装目录，不改动工作区中的 `learning/`。下一次使用 `learning-coach` 续学时，教练自动识别并兼容已有档案：

- 已有 `learning/tracks/<主题>/` 继续使用原目录和历史记录，无需重新建档。
- 早期 `learning/PROGRESS.md`、`learning/plan.md`、`learning/sessions/`、`learning/artifacts/` 原地有效，无需先搬到新结构。
- 缺少索引、新字段或部分状态文件时，根据已有资料自动恢复并按需补齐，不清零进度；目录名、`phase-1/` 等旧布局和原链接继续保留。
- 多主题与旧单主题可以共存；只有无法判断本次学习主题时才请用户选择，不要求用户运行迁移命令或手动整理文件。
- 切换客户端后，在同一目标工作区续学即可沿用相同档案；安装目录随客户端变化，学习数据仍保存在目标工作区。

技能包附带只读档案检查器，供教练自动使用；它不会在安装时扫描用户磁盘，也不会移动或删除学习文件。

## 许可证

[MIT](LICENSE)
