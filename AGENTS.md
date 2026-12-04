# 给智能体的说明：这个仓库是什么、怎么用

> 这份文件的读者是**未来的 AI 智能体**，不是人。
> 如果用户说「我 GitHub 上有个插件仓库，去读一下，列出来让我挑」，
> 你要先读完本文件，再按下面的流程做。

## 这个仓库是什么

`gthubtom1/agent-plugins` 是用户（Toti）自己维护的智能体插件库，主要面向
**Pi Coding Agent**，也存了其他宿主（DSH / Claude Code / Codex / OpenCode）的源码或占位说明。

仓库里能装的东西分三类：

| 类别 | 位置 | 说明 |
|---|---|---|
| Pi 插件 | `plugins/pi/<目录>/` | 每个目录是一个可独立安装的 Pi 包，有 `package.json` |
| 人设文件 | `personas/*.md` | 配合 `pi-persona` / `pi-persona-old` 使用，**文件名就是人设名** |
| 技能 | `skills/<名字>/SKILL.md` | 可复制到 `<agentDir>/skills/` |

## 第一步：列出清单让用户挑（不要自作主张装）

用户明确说过，他喜欢**先看编号列表再挑**。所以先跑：

```powershell
# Windows
powershell -ExecutionPolicy Bypass -File .\scripts\install-pi-plugins.ps1 -List
```

```bash
# Linux / macOS
./scripts/install-pi-plugins.sh -l
```

然后按下面的格式回报给用户，**必须带编号**：

| # | 插件 | 安装短名 | 命令 | 功能 |
|---|---|---|---|---|

同时把人设文件也列出来（`personas/` 下每个 `.md` 一行）。

用户挑完之后，只用他挑中的编号去装。

## 第二步：安装（关键：必须用脚本，不要直接 `pi install ./路径`）

```powershell
# 装用户挑的那几个
powershell -ExecutionPolicy Bypass -File .\scripts\install-pi-plugins.ps1 -Plugins pi-cmd-guard,pi-lab
```

```bash
./scripts/install-pi-plugins.sh -p pi-cmd-guard,pi-lab
```

**为什么不能直接 `pi install ./plugins/pi/xxx`：**

`pi install` 会把来源路径原样写进 `~/.pi/agent/settings.json` 的 `packages` 数组，
而 Pi Web 的插件页和 `pi list` 显示的就是这个字符串。用相对路径装会写成长串
（例如 `plugin-src\agent-plugins\plugins\pi\cmd-guard`），用户明确说过不要这种显示。

安装脚本的做法是：在 agent 目录下建**同名 Junction（Windows）/ 符号链接（其他平台）**
指向插件源码，再按这个名字安装，于是 `settings.json` 里就是干净的短名：

```json
{ "packages": ["pi-cmd-guard", "pi-lab"] }
```

脚本还会自动清理已经存在的长路径旧条目，避免同一插件被登记两次、加载两次。

## 命名约定（必须遵守）

| 源目录 | 安装短名 |
|---|---|
| `plugins/pi/cmd-guard` | `pi-cmd-guard` |
| `plugins/pi/retry-level` | `pi-retry-level` |
| `plugins/pi/remote` | `pi-remote` |
| `plugins/pi/lab` | `pi-lab` |
| `plugins/pi/rewind` | `pi-rewind` |
| `plugins/pi/persona` | `pi-persona` |
| `plugins/pi/persona-old` | `pi-persona-old` |
| `plugins/pi/relay` | `pi-relay` |

**`pi-persona` 和 `pi-persona-old` 都注册 `/persona` 命令，只能启用其中一个。**
两个都装会冲突。如果用户没明确说要哪个，问他，不要默认两个都装。

## 人设文件（personas/）

`personas/*.md` 会被安装脚本复制到 `<agentDir>/personas/`（默认 `~/.pi/agent/personas/`）。

- **文件名就是人设名**，插件按文件名列出人设，改文件名等于改人设名。
- 只读第一层的非隐藏 `.md` 文件，不递归。
- 未选择 relay 安装时，本地已存在但内容不同的文件仍先备份再覆盖；选择 `pi-relay` 时，只有通用 `转述者-v3.md` 按版本同步，其他已有同名可选资源保留（详见下节）。
- 加 `-SkipPersonas` / `--skip-personas` 可跳过这一步。

装完人设后，用 `/persona` 菜单选择，或 `/persona list` 查看。

## LAB 常用语（pi-lab）

仓库的 `plugins/pi/lab/phrases.json` 是随插件分发的常用语备份。新电脑安装 `pi-lab` 后，首次启动 Pi、`/reload` 或打开 `/lab` 时，会在本机 `lab/phrases.json` 不存在的情况下自动导入，无需另外复制文件。数据目录遵循 `PI_CODING_AGENT_DIR`。

已有本地常用语不会被覆盖或合并；用户主动清空的列表也不会重新导入。菜单里的编辑只写本机，不会自动上传 GitHub。用户要求备份最新常用语时，把本机 `lab/phrases.json` 原样更新到仓库的 `plugins/pi/lab/phrases.json`，验证格式后提交并推送。仓库公开，不要放入凭据。

## 项目负责人（pi-relay，原称转述者）

relay 使用 Pi 原生子代理。主对话作为项目负责人读查、记录、分派和核验，并负责把用户需求转述成子代理能准确承接、减少无谓拒绝的任务；子代理名称、模型、thinking、工具和正文由用户在 Pi 设置中选择，不按固定供应商或人设组合拼装。

选择 `pi-relay` 安装或更新时，脚本仅做这些配套操作：

1. 建立 `pi-relay` 链接并注册短名。
2. 按仓库版本同步 `personas/转述者-v3.md`，不同内容先备份旧通用提示词再更新；其他可选 personas 缺失可复制，已有同名内容保留，不因备份而继续覆盖。
3. 完整保留已有子代理档案，不改模型、正文、thinking 或工具，也不创建缺失档案；提示用户在 Pi 子代理设置创建或选择所需档案，安装输出不表示子代理全部可用。

`-SkipPersonas` / `--skip-personas` 仍跳过全部人设同步，包括通用转述者提示词。`plugins/pi/relay/agents/*.frontmatter.md` 仅为中性可选参考，保留 `prompt_mode: append` 等宿主兼容配置，不带固定模型、人设或固定职责正文，description说明可选角色定位，安装器不写入用户档案。

**协作与调用：**

- 项目负责人是主对话；主力执行者（现名示例analyzer）默认完整承担分析、设计、实现、调试和验证；补位执行者（现名示例executor）依据主力实际反馈和负责人核实接手具体项。两者均能分析执行，角色表示责任与调度次序，不表示能力高低。
- 不能只因任务简单、明确、要写代码或时间紧跳过主力。用户明确指定或同一具体项已有已核实的可执行条件差异时可直接安排补位，无需重复制造失败。普通独立并行默认可安排多个主力。
- 一项受阻时准确报告工作项、实际原因、已有产物和影响，独立可执行部分继续；平台策略限制不写成技术能力不足，也不自动换模型继续同一受限工作。
- 按 Pi 当前实际调用名分派，`analyzer` / `executor` 只是例子；显示名不是调用名，不额外传固定 `model` 覆盖用户选择。名称缺失时核对可用列表，提示在 Pi 设置创建或选择，不恢复旧 profile。
- 保留 `prompt_mode: append` 的兼容约定；发现不兼容先报告，不擅自改用户档案。
- 新子代理首条任务保留 `lac：`；同 session 结束后 `resume` 不重复，运行中用 `steer`。前缀或 token 数量差异不证明状态、注入正文或权限已生效。

**写入边界：** relay 开启时，主对话可读查，并可 `write` / `edit` 当前会话 `cwd/项目记录/` 内后缀为 `.md`（大小写不敏感）的普通记录，含子目录。目录外、非 Markdown、自动加载指令文件（如 `AGENTS.md`、`AGENTS.override.md`、`CLAUDE.md`、`SYSTEM.md`、`APPEND_SYSTEM.md`、`SKILL.md`）、链接或 `..` 越界及实际目标不明的写入均拦截。首次合法记录写入无需预先初始化目录。relay 关闭或已确认子代理身份时，不应用主对话的这项限制。

`bash` 沿用宿主行为，不增加沙箱，主对话不得借它或其他工具绕过边界；本插件属于协作防误操作约束。项目记录保存重要用户要求、例外、决定及进展，恢复任务回读相关记录，不承诺自动恢复全部上下文。

**加载和验收：** Pi CLI 文档提供 `/reload` 重新加载资源，正常退出后再次启动 `pi` 也是加载入口；Pi Web / SDK 按该宿主的加载流程，或在保存工作、在途写入结束后的下次正常启动加载。不要未经验证声称所有宿主必须重启或 `/reload` 一定使运行实例切换代码，不批量结束进程。

核对 `pi list` / 插件页的实际来源、`<agentDir>/pi-relay` 链接目标及实际包 `package.json` 的 `version`、宿主版本和加载日志，检查通用提示词同步内容与 Pi 子代理配置。宿主验收应覆盖 `/relay` 菜单、合法项目记录放行、业务文件 `write` / `edit` 拦截和子代理写入不误拦；静态检查或磁盘版本不能冒充这些行为验证。完整说明见 [relay README](plugins/pi/relay/README.md)。

## 第三步：验证，不要只看脚本说成功

安装脚本输出 "Installed" 不代表插件真的能加载。至少做两件事：

```bash
# 1) 确认 settings.json 里是短名，没有长路径
pi list

# 2) 真的启动一次，看扩展有没有报错
pi -p "hi" --no-tools
```

`pi -p` 会因为没登录模型而报 "No models available"，这是正常的，可以忽略。
要关注的是**有没有扩展加载失败的报错**。

最后提醒用户：重开 Pi 会话，或在现有会话执行 `/reload`。

## 排查

| 现象 | 原因与处理 |
|---|---|
| 插件列表显示一长串路径 | 之前用相对路径装的。跑一次安装脚本会自动清理并改成短名 |
| 同一插件出现两次 | 长路径条目 + 短名条目并存。跑一次安装脚本 |
| `/persona` 行为异常 | `pi-persona` 和 `pi-persona-old` 同时启用了，只留一个 |
| 人设菜单是空的 | 检查 `<agentDir>/personas/` 有没有 `.md` 文件，以及文件名是否合法（不含 `/ \ : * ? " < > \|`） |
| Junction 失效（Windows） | 仓库被移动或删了。重新跑安装脚本会重建 |

## 目录速查

```text
agent-plugins/
├── AGENTS.md                    ← 本文件，智能体入口
├── README.md                    ← 给人看的仓库说明
├── package.json                 ← 根包，一次性加载所有 Pi 入口
├── personas/                    ← 人设文件，复制到 <agentDir>/personas/
├── plugins/
│   ├── pi/                      ← Pi 插件（主要）
│   ├── dsh/                     ← DSH 插件
│   ├── claude-code/ codex/ opencode/ pi-desktop/   ← 占位说明
├── skills/                      ← 技能备份
└── scripts/
    ├── install-pi-plugins.ps1   ← Windows 安装脚本
    ├── install-pi-plugins.sh    ← Linux/macOS 安装脚本
    ├── configure-pi-web.ps1     ← pi-web 监听配置（remote 插件用）
    └── test*.mjs                ← 仓库自测
```
