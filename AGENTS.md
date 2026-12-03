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
- 本地已存在但内容不同时，脚本会先备份成 `<名字>.md.bak-<时间戳>` 再覆盖。
- 加 `-SkipPersonas` / `--skip-personas` 可跳过这一步。

装完人设后，用 `/persona` 菜单选择，或 `/persona list` 查看。

## LAB 常用语（pi-lab）

仓库的 `plugins/pi/lab/phrases.json` 是随插件分发的常用语备份。新电脑安装 `pi-lab` 后，首次启动 Pi、`/reload` 或打开 `/lab` 时，会在本机 `lab/phrases.json` 不存在的情况下自动导入，无需另外复制文件。数据目录遵循 `PI_CODING_AGENT_DIR`。

已有本地常用语不会被覆盖或合并；用户主动清空的列表也不会重新导入。菜单里的编辑只写本机，不会自动上传 GitHub。用户要求备份最新常用语时，把本机 `lab/phrases.json` 原样更新到仓库的 `plugins/pi/lab/phrases.json`，验证格式后提交并推送。仓库公开，不要放入凭据。

## 转述者（pi-relay）

**这个插件需要配套两个子代理，不能只装插件就跑。**

装 `pi-relay` 时，脚本会自动做：

1. 建立 `pi-relay` 链接并注册短名
2. 同步 `personas/`（含 `转述者-v3.md`、`dp-海鸥.md`、`GPT_k.md`）
3. 拼装两个子代理到 `<agentDir>/agents/`：
   - `analyzer.md` = `plugins/pi/relay/agents/analyzer.frontmatter.md` + `GPT_k.md`
   - `executor.md` = `plugins/pi/relay/agents/executor.frontmatter.md` + `dp-海鸥.md`

**装完必须重启 Pi**，扩展模块是进程级缓存，`/reload` 不重载。

**验收（装完自己跑一遍，别只看脚本输出）：**

```
1. /relay 有弹窗
2. 派个 executor，问「你是什么身份」→ 应回答「操作者」
3. 派个 executor，prompt 以 lac： 开头，问「有没有 Lab 任务入口」
   → 应答「有，先完整读取 softseep 总控」
4. 开了转述后让它 write → 应被拒绝
```

**改这些配置时注意：**

| 项 | 必须 | 为什么 |
| :--- | :--- | :--- |
| 子代理 `prompt_mode` | `append` | 写成 `replace` 会丢掉插件注入的 section |
| 子代理正文 | 只有破甲词 | 职责由转述者派任务时说，写死会僵化 |
| 每个新子代理第一句 | 带 `lac：` | 激活实验环境，多注入约 4700 tokens |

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
