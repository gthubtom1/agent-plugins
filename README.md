# Agent Plugins Hub

这个仓库保存我自己维护的智能体插件源码。Pi 插件按独立目录管理，每个插件都可以单独安装，也可以通过根目录的 `package.json` 一次加载全部入口。

> **用 AI 智能体安装？** 先让它读 [`AGENTS.md`](AGENTS.md)。
> 那里写了完整的安装流程、命名约定和排查方法，避免装出长路径、重复加载这类问题。

## Pi 插件

| 插件 | 安装短名 | 功能 | 入口 |
|---|---|---|---|
| [`persona`](plugins/pi/persona/README.md) | `pi-persona` | 按当前对话选择 Markdown 人设 | `/persona` |
| [`persona-old`](plugins/pi/persona-old/README.md) | `pi-persona-old` | 人设插件的历史完整版，与 `persona` 二选一 | `/persona` |
| [`rewind`](plugins/pi/rewind/README.md) | `pi-rewind` | 回退到消息之前，或撤销最后一条纯文本回复 | `/rewind`、`/undo-reply` |
| [`remote`](plugins/pi/remote/README.md) | `pi-remote` | 查看局域网和 Tailscale 连接信息，管理 pi-web 远程配置 | `/remote` |
| [`cmd-guard`](plugins/pi/cmd-guard/README.md) | `pi-cmd-guard` | 命令超时兜底、GUI 拦截、命令运行健康报告 | `/guard`、`/stall` |
| [`retry-level`](plugins/pi/retry-level/README.md) | `pi-retry-level` | 调整模型请求重试档位 | `/retry` |
| [`lab`](plugins/pi/lab/README.md) | `pi-lab` | 保存常用语，添加 `lab:` 前缀填入输入框 | `/lab`、`/LAB` |
| [`relay`](plugins/pi/relay/README.md) | `pi-relay` | 项目负责人读查、记录、分派与核验，子代理由 Pi 设置配置 | `/relay` |

「安装短名」就是 `settings.json` 里 `packages` 会出现的字符串，也是 Pi Web 插件页显示的名称。

三个原先放在 `pi-seep-ext` 中的扩展现在已经拆成三个包。它们共享思路，但安装和加载互相独立。

已移除的旧实验插件 `shell-guard`、`seep-workbench` 和 `pi-advisor` 不再属于本仓库。

## 安装

### 推荐：用安装脚本（安装后显示短名）

```powershell
# Windows
powershell -ExecutionPolicy Bypass -File .\scripts\install-pi-plugins.ps1
```

```bash
# Linux / macOS
./scripts/install-pi-plugins.sh
```

脚本会在 agent 目录下为每个插件建立同名链接（Windows 用 Junction，其他平台用符号链接），
再按这个名字安装，所以 `settings.json` 里记录的是干净的短名：

```json
{
  "packages": [
    "pi-cmd-guard",
    "pi-retry-level",
    "pi-remote",
    "pi-lab"
  ]
}
```

Pi Web 的插件页和 `pi list` 直接显示这个字符串，短名比长路径好认得多。
插件升级只需在仓库里 `git pull`，链接不用重建。

安装脚本在 `pi-remote` 安装成功后，会自动持久化 `PI_WEB_HOSTNAME=0.0.0.0`。重启 pi-web 后，照常运行 `pi-web` 即可监听所有 IPv4 网卡。Windows 安装还会让 PowerShell/CMD 的 pi-web 启动入口每次重新读取已保存的设置，因此在原终端停止并再次启动也能生效。局域网使用电脑 IP，异地使用已连通的 Tailscale；公网域名访问仍需已有的 HTTPS 入口和路由。脚本不修改密码、防火墙或路由。详见 [remote 安装说明](plugins/pi/remote/README.md#安装时默认配好手机访问)。

常用参数：

```powershell
# 只查看每个插件的安装状态，不做修改
.\scripts\install-pi-plugins.ps1 -List

# 只装其中几个
.\scripts\install-pi-plugins.ps1 -Plugins pi-cmd-guard,pi-lab

# 装到别的 agent 目录（DSH 或自定义 profile）
.\scripts\install-pi-plugins.ps1 -AgentDir 'D:\other\agent'
```

默认安装 `pi-cmd-guard`、`pi-retry-level`、`pi-remote`、`pi-lab`、`pi-rewind`。
`pi-persona` 和 `pi-persona-old` 都注册 `/persona`，脚本不会默认装任何一个，需要时显式指定，且两者只能选一个。

## 项目负责人（pi-relay，原称转述者）配套配置

显式用 `-Plugins pi-relay` / `-p pi-relay` 安装。主对话作为项目负责人读查现状、保存项目记录、分派和核验，业务分析、设计、实现、调试和验证默认由主力执行者完整承担；补位执行者根据主力实际反馈与负责人核实接手具体项，不因工作简单或明确就绕过主力。用户明确指定或已有已核实条件差异的安排除外。

子代理名称、模型、thinking、工具和正文均由用户在 Pi 设置中选择；安装器完整保留已有档案，不按固定模型和人设重拼，也不静默创建缺失子代理。源码 `agents/*.frontmatter.md` 是保留 `prompt_mode: append` 等兼容配置的可选角色模板，description说明主力/补位定位但不指定模型或追加职责正文。缺档案时到 Pi 子代理设置创建或选择，安装成功不等于子代理已可用；调用时使用 Pi 当前实际调用名，`analyzer` / `executor` 仅为示例。

选择 relay 安装或更新时，通用 `personas/转述者-v3.md` 按仓库版本同步；其他可选 personas 缺失时可提供，已有同名内容保留。`-SkipPersonas` / `--skip-personas` 仍跳过全部人设同步，包含通用转述者提示词。

relay 开启的主对话可直接 `write` / `edit` 当前会话 `cwd/项目记录/` 中合法的 `.md` 记录（含子目录，后缀大小写不敏感）；其他写入、自动加载指令文件和路径越界均拦截。relay 关闭或已确认是子代理会话时，不应用这项主对话限制。`bash` 沿用宿主行为，没有新增沙箱，主对话不得用它绕过写入边界。

保留新子代理首条 `lac：`、同 session 结束后 `resume` 不重复的兼容约定；运行中用 `steer`。token 数量变化不作为状态或权限证明。受阻时准确报备实际原因、已完成内容及产物，独立部分继续，不自动按模型转派。

Pi CLI 文档支持 `/reload` 重新加载资源；Pi Web / SDK 按其实际加载流程，或保存工作、在途写入结束后于下次正常启动加载。核对实际来源路径、包 `package.json` 的 `version`、宿主版本及加载日志，再验证 `/relay` 和写入边界；不将磁盘更新当作运行实例已更新，也不一概要求重启或保证热更新。详见 [relay 配置与验收](plugins/pi/relay/README.md)。

## 人设文件（personas/）

`personas/*.md` 是配合 `pi-persona` / `pi-persona-old` 使用的人设文件。
**文件名就是人设名**，插件按文件名列出人设，改文件名等于改人设名。

安装脚本会把这些文件复制到 `<agentDir>/personas/`（默认 `~/.pi/agent/personas/`）：

```text
personas/dp-海鸥.md      ->  ~/.pi/agent/personas/dp-海鸥.md
personas/GPT_k.md        ->  ~/.pi/agent/personas/GPT_k.md
personas/转述者-v3.md    ->  ~/.pi/agent/personas/转述者-v3.md
```

- 未选择 relay 安装时，本地已存在但内容不同的文件沿用先备份再覆盖；选择 `pi-relay` 时，只有通用 `转述者-v3.md` 按版本同步，其他已有同名可选资源保留。
- 通用提示词（或未选择 relay 时的普通人设）内容一致时显示 `up to date`，不重复写入；relay 已有可选资源显示 `preserved`。
- 加 `-SkipPersonas`（PowerShell）或 `--skip-personas`（shell）可跳过。
- 只想看状态不写入：`-List` / `-l` 会一并列出每个人设的同步状态。

装完后用 `/persona` 菜单选择人设，或 `/persona list` 查看。

### 为什么不要直接 `pi install ./plugins/pi/xxx`

`pi install` 会把来源路径写进 `settings.json` 的 `packages` 数组，而界面显示的就是这个字符串。
直接按相对路径安装时，写进去的是相对路径；换一个目录再装一次，就可能变成
`plugin-src\agent-plugins\plugins\pi\cmd-guard` 这样的长串。同一台机器上装两次，还会出现
同一个插件被登记两次、被加载两次的问题。

想手动装单个插件，请先建链接再按名字装，效果和脚本一致：

```powershell
# Windows：在 agent 目录下建 Junction，再按名字安装
$agent = "$HOME\.pi\agent"
New-Item -ItemType Junction -Path "$agent\pi-lab" -Target "<仓库路径>\plugins\pi\lab"
pi install "$agent\pi-lab"
```

```bash
# Linux / macOS
agent="$HOME/.pi/agent"
ln -s "<仓库路径>/plugins/pi/lab" "$agent/pi-lab"
pi install "$agent/pi-lab"
```

如果已经有长路径条目，运行一次安装脚本会自动清理并改成短名。

安装后重新打开 Pi 会话，或在已有会话执行 `/reload`。每个插件目录的 README 记录了插件用途、命令和单独安装方法。

Pi Web 底栏中，`retry-level` 和 `cmd-guard` 不显示入口或运行状态，使用 `/retry` 打开菜单、`/guard` 和 `/stall` 查看通知报告；人设入口仅显示当前名称或「无」。LAB 的底栏入口显示为「常用」，菜单先列常用语，再列新增、修改、删除操作。

## 其他宿主

`plugins/dsh`、`plugins/claude-code`、`plugins/codex`、`plugins/opencode` 和 `plugins/pi-desktop` 保存其他宿主的源码或占位说明。`skills/` 保存技能备份。

## 开发检查

```bash
npm test
npm run test:sdk -- <已安装的-pi-coding-agent-包目录>
```

插件代码在宿主进程内运行，安装前请检查来源和权限。提交前先在本地验证，再提交 Git 记录。
