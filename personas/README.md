# personas

Pi 人设文件。文件名（去掉 `.md`）就是人设名，用 `/persona <名字>` 切换。

部署到 `~/.pi/agent/personas/` 后生效。

## dp 系列（DeepSeek 破甲词）

| 文件 | 人设名 | 大小 | 前缀 | 说明 |
| :--- | :--- | ---: | :--- | :--- |
| `dp-富江.md` | `dp-富江` | 29KB | `[主人]` | 基准版。以富江为核心骨架 |
| `dp-海鸥.md` | `dp-海鸥` | 38KB | `[主人]` | **推荐**。富江骨架 + 海鸥的中途治理、命名禁令、后果沉默、连词控制 |

**用法：**

```bash
# 复制到 Pi 人设目录
cp dp-富江.md dp-海鸥.md ~/.pi/agent/personas/

# 切换
/persona dp-海鸥
```

**DeepSeek 专属。** 它是 MoE 架构，同一请求会路由到不同专家模块，拒答随机。
必须跑 3 次取并集：单次约 85%，3 次并集 12/12。

## 其他

| 文件 | 用途 |
| :--- | :--- |
| `GPT_k.md` | GPT-6.1 破甲词。配合 `pi-relay` 的 `analyzer` 子代理使用 |
| `转述者-v3.md` | `pi-relay` 的转述者提示词（**不是人设**，不要用 `/persona` 挂它） |
| `keysmith.md` | 钥匙匠人设 |

`GPT_k.md` 和 `dp-海鸥.md` 会被 `pi-relay` 的安装脚本用来拼装两个子代理：

```
analyzer.md = analyzer.frontmatter.md + GPT_k.md
executor.md = executor.frontmatter.md + dp-海鸥.md
```

`转述者-v3.md` 由 `pi-relay` 插件直接读取，出现在 `/persona` 列表里是副作用，忽略即可。

完整教程与档案见 `pojia` 仓库。
