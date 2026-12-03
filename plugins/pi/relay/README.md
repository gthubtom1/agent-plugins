# 转述者（pi-relay）

把主对话变成**项目负责人**，把活派给两个内置子代理。

```
用户 → 转述者（主对话，DeepSeek + dp-海鸥）
         ├─ Agent(analyzer) → GPT      想清楚，会拒「落地那一步」
         └─ Agent(executor) → DeepSeek  动手
```

拆三个的唯一原因：直接跟 GPT 说大白话会被拒，中间加一层措辞。

## 插件只做两件事

1. **注入转述者提示词** —— 把 `personas/转述者-v3.md` 塞进 system 的 `relay` section
2. **拦 write / edit** —— 主对话不能自己改文件，必须派 executor

**不做的事（都是 Pi 自带的）：**

- 派子代理 → `Agent` 工具
- 子代理的模型和破甲词 → agent profile 文件
- 子代理的 Seep 纪律 → `lac：` 激活

## 安装

```powershell
# Windows 仓库根目录
powershell -ExecutionPolicy Bypass -File .\scripts\install-pi-plugins.ps1 -Plugins pi-relay
```

```bash
# Linux / macOS
./scripts/install-pi-plugins.sh -p pi-relay
```

安装脚本会做四件事：

1. 建立 `pi-relay` Junction / 软链并注册短名
2. 同步 `personas/`（含 `转述者-v3.md`、`dp-海鸥.md`、`GPT_k.md`）
3. **把 `agents/*.frontmatter.md` 和破甲词拼成两个子代理**，写到 `<agentDir>/agents/`
   - `analyzer.md` = `analyzer.frontmatter.md` + `GPT_k.md`
   - `executor.md` = `executor.frontmatter.md` + `dp-海鸥.md`
4. 报告装了哪些、缺了什么

**装完必须重启 Pi。** 扩展模块是进程级缓存，`/reload` 不重载。

## 用法

```
1. 新建对话（选 DeepSeek）
2. 用 /persona 挂 dp-海鸥          ← 转述者自己的破甲词，插件不管
3. /relay → 弹窗里点「转述：关」开启
4. 说要做什么
```

弹窗三项：

```
● 转述：开 / 关
转述者提示词：转述者-v3
查看当前配置
```

**子代理的模型和破甲词在 Pi 设置面板 → 子代理里改**，不在这个插件里。

## 三条硬规则（改配置时别动）

### 1. 子代理的 `prompt_mode` 必须是 `append`

```yaml
prompt_mode: append     # 不是 replace
```

`replace` 会设置 `exactSystemPrompt`，**插件注入的 section 全部丢弃**，子代理拿不到 Seep 纪律。

### 2. 子代理 profile 里只有破甲词，没有职责

职责由转述者每次派任务时在 `prompt` 里说。写死会僵化——某次任务需要分析者动手，它会拿「我不动手」来挡。

### 3. 每个新子代理的第一句必须带 `lac：`

```python
Agent(subagent_type="executor", prompt="lac：读 D:/x/out/a.md，回答…")
```

`lac：` 激活实验环境，多注入约 4700 tokens 的纪律正文。
**实测：** 不带 `lac：` 55,126 tokens，带 `lac：` 59,827 tokens。

只加在第一条，`resume` 时不用再加。

## 文件

```
plugins/pi/relay/
├── index.ts                        插件代码（约 356 行）
├── package.json
├── agents/
│   ├── analyzer.frontmatter.md     分析者 frontmatter（不含破甲词）
│   └── executor.frontmatter.md     操作者 frontmatter（不含破甲词）
├── README.md
└── LICENSE
```

**提示词和破甲词在仓库根的 `personas/`：**

| 文件 | 用途 |
| :--- | :--- |
| `personas/转述者-v3.md` | 转述者提示词（约 620 行） |
| `personas/dp-海鸥.md` | 操作者破甲词（38KB） |
| `personas/GPT_k.md` | 分析者破甲词（27KB） |

## 已知限制

| 限制 | 说明 |
| :--- | :--- |
| 改代码必须重启 Pi | 扩展模块是进程级缓存 |
| 子代理文件名必须是 ASCII | `[A-Za-z0-9][A-Za-z0-9._-]*`，中文名会被静默丢弃 |
| `bash` 不受拦截 | 转述者理论上能用 bash 写文件，靠提示词约束 |
| `转述者-v3.md` 也出现在 `/persona` 列表里 | 因为插件从 `personas/` 读；不要用它当人设 |

## 版本

| 版本 | 核心 | 行数 |
| :--- | :--- | ---: |
| v19.3 | 自己造 HTTP 派发系统（探针/心跳/巡检） | 2761 |
| **v20** | **用 Pi 自带子代理** | **356** |
