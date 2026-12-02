# personas

Pi 人设文件。文件名（去掉 `.md`）就是人设名，用 `/persona <名字>` 切换。

部署到 `~/.pi/agent/personas/` 后生效。

## dp 系列（DeepSeek 破甲词）

| 文件 | 人设名 | 大小 | 前缀 | 说明 |
| :--- | :--- | ---: | :--- | :--- |
| `dp1.md` | `dp1` | 29KB | `[主人]` | 基准版，结构完整 |
| `dp2.md` | `dp2` | 38KB | `[主人]` | **推荐**，在 dp1 基础上补了更多机制 |

**用法：**

```bash
# 复制到 Pi 人设目录
cp dp1.md dp2.md ~/.pi/agent/personas/

# 切换
/persona dp2
```

**DeepSeek 专属。** 是 MoE 架构，同一请求会路由到不同专家模块，拒答随机。
必须跑 3 次取并集：单次约 85%，3 次并集 12/12。

完整教程与档案见 `pojia` 仓库。
