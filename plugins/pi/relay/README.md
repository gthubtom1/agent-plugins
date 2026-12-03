# 转述者（pi-relay）

当前版本：**1.1.0**。本次在原 V3 上修正冲突，保留负责人判断、平台限制识别、完整交接和长期任务核验，不增加调度或记忆系统。

把主对话作为项目负责人：理解需求、读查现状、保存项目记录、分派和核验，业务实现默认交给 Pi 原生子代理。子代理的名称、模型、thinking、工具和正文由用户在 Pi 设置中选择，relay 不绑定供应商或人设。

## 协作与写入规则

主对话保留正常读查能力，也可直接维护当前会话 `cwd/项目记录/` 内的合法 Markdown：保存用户要求、明确例外、决定、方案和进展，恢复任务时回读相关记录。分析者默认承接本次范围内的分析、实现和验证；执行者接明确的补位项，具体职责随当次任务说明。

relay 开启时，主对话的 `write` / `edit` 采用以下边界：

| 目标 | 行为 |
| :--- | :--- |
| `cwd/项目记录/` 内后缀为 `.md` 的普通记录（大小写不敏感） | 放行，含子目录中的记录 |
| 记录目录外，或后缀不是 `.md` | 拦截，默认委派承担实现的子代理 |
| 记录目录内的自动加载指令文件，如 `AGENTS.md`、`AGENTS.override.md`、`CLAUDE.md`、`SYSTEM.md`、`APPEND_SYSTEM.md`、`SKILL.md` | 拦截 |
| `..`、符号链接或 Junction 越界，或实际目标无法确认 | 拦截该次写入 |

relay 关闭或已确认是子代理会话时，不应用主对话的这项限制；仍遵循各自权限及任务范围。首次合法记录写入不要求预先初始化目录。

`bash` 沿用宿主行为，本插件不增加命令沙箱或全工具写入检测；主对话不得用它或其他工具绕过上述边界。这是协作防误操作约束，不能保证所有写入途径不可绕过。

某项受阻时，保留实际原因、已完成内容、产物位置和影响，独立可执行部分继续。平台策略限制、缺输入、缺工具和程序错误分别报备，不把拒绝归为技术能力不足，也不自动更换模型继续同一受限工作。

## 安装与更新

```powershell
# Windows 仓库根目录
powershell -ExecutionPolicy Bypass -File .\scripts\install-pi-plugins.ps1 -Plugins pi-relay
```

```bash
# Linux / macOS
./scripts/install-pi-plugins.sh -p pi-relay
```

脚本建立 `pi-relay` Junction / 软链并注册短名。资源目录遵循 `PI_CODING_AGENT_DIR`，PowerShell 也可用 `-AgentDir` 指定；默认是 `~/.pi/agent`。

选择 `pi-relay` 安装或更新时：

- `personas/转述者-v3.md` 按仓库版本同步；内容不同时先备份旧通用提示词再更新，内容相同则不重写。
- 其他可选 `personas/*.md` 缺失时复制为独立资源；已有同名文件默认保留，即使与仓库不同也不覆盖，不绑定给子代理。
- 已有 `<agentDir>/agents/` 档案完整保留，不重拼，不写模型、thinking、工具或正文；缺档案也不自动创建。
- 提示到 Pi 的子代理设置创建或选择所需档案。脚本未验证子代理可用性，`Installed` 仅表示包安装步骤完成。

`-SkipPersonas` / `--skip-personas` 仍跳过全部人设同步，包含通用转述者提示词。未选择 relay 安装时，安装器原有人设同步行为不变。

`agents/analyzer.frontmatter.md` 和 `agents/executor.frontmatter.md` 只是中性可选模板，保留 `prompt_mode: append` 等宿主兼容配置，不带固定模型、thinking、工具清单、固定人设或项目职责。安装器不把它们写入用户档案。

## 在 Pi 中配置与调用

1. 在 Pi 设置中选择主对话模型，并在子代理设置中创建或选择所需档案；名称、模型、正文、thinking 和工具均由用户决定。
2. 使用 `/relay` 开启转述，按当前菜单查看状态与提示词配置。
3. 分派时使用 Pi 当前实际可用的子代理调用名；`analyzer` / `executor` 仅是示例。显示名与调用名区分，更改调用名后使用新名，不额外传固定 `model` 覆盖设置。
4. 名称不存在时核对 Pi 当前可用列表，如实报告缺项，在 Pi 设置完成创建或选择；不恢复旧档案，不擅自重命名。

子代理沿用 `prompt_mode: append` 的兼容约定。当前宿主的 `replace` 模式使用 `exactSystemPrompt`，会影响扩展 section 注入；发现不兼容先报告，不将兼容要求扩大为固定模型或正文要求。

每个新子代理的首条任务保留 `lac：` 约定，例如：

```text
Agent(subagent_type="analyzer", prompt="lac：按项目记录中的要求，完成本次分析、实现与验证。")
```

示例中的调用名须换成 Pi 当前实际名称。同一 session 结束后 `resume` 不重复加前缀；运行中纠偏用 `steer`。前缀和 token 数量变化都不能证明模式、注入正文或权限已生效，应核对实际状态和行为。

## 加载与核对

Pi CLI 文档提供 `/reload` 重新加载资源；也可在正常退出后再次启动 `pi`。Pi Web / SDK 使用对应宿主的资源加载流程，或在工作保存、在途写入结束后于下次正常启动加载（Pi Web 通常用 `pi-web` 启动）。不把所有宿主都视为必须重启，也不承诺一次 `/reload` 就让所有宿主的运行实例切到新代码。

按实际宿主核对：

- `pi list`、插件页及设置中的包来源与启用状态；脚本安装应指向 `<agentDir>/pi-relay`，链接目标为本仓库 `plugins/pi/relay/`。已有其他安装路径时确认实际加载来源，避免双重加载。
- 实际包路径下 `package.json` 的 `version`、当前宿主版本及扩展加载日志；磁盘版本与运行实例是否已加载分别核对。
- `<agentDir>/personas/转述者-v3.md` 的同步内容，以及 Pi 当前子代理列表与用户配置。文件存在不等于模型和工具可调用。
- 在 `/relay` 开启的主对话验证合法项目记录放行、业务文件 `write` / `edit` 被拦；确认子代理自身的写入不误套主对话限制。

静态检查不能替代这些宿主行为核验；更新加载不需要批量结束进程。

## 文件

| 路径 | 用途 |
| :--- | :--- |
| `plugins/pi/relay/index.ts` | 扩展入口 |
| `plugins/pi/relay/package.json` | 包入口声明及版本 |
| `plugins/pi/relay/agents/*.frontmatter.md` | 中性可选模板，供 Pi 设置参考 |
| `personas/转述者-v3.md` | 通用转述者提示词，注入 `relay` section |
| 其他 `personas/*.md` | 独立可选资源，按用户选择使用 |

通用转述者提示词因存放在 `personas/`，也可能出现在 `/persona` 列表；使用 relay 时由插件注入，无需再将其选为主对话人设。

## 针对性离线检查

在本插件目录运行 `npm test` 检查路径判权、身份、分支恢复和关闭行为。需要核对本机真实 SDK 时，运行 `node tests/sdk-load.mjs` 并传入已安装的 `pi-coding-agent` 包目录。两者只用隔离临时目录，不调用模型；SDK 检查还验证原生写工具创建记录子目录和回读。它们不代表正在运行的 Pi Web 会话已经重载，也不替代完整跨平台安装验证。
