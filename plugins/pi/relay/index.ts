/**
 * pi-relay-lite —— 转述者（精简版）
 *
 * 架构：
 *   主对话（转述者）= 项目负责人
 *     ├─ Agent(analyzer) → GPT-6.1-sol + GPT_k   做深度分析，会拒落地那一步
 *     └─ Agent(executor) → DeepSeek  + dp-海鸥   动手施工
 *
 * 子代理的模型和破甲词都写在 ~/.pi/agent/agents/*.md 里（由 Pi 设置面板管理），
 * 这个插件不碰它们。
 *
 * 本插件只做两件事：
 *   1. 把 personas/转述者-*.md 注入 system（让主对话知道自己是项目负责人）
 *   2. 把工具砍到只剩 Agent + read（不让它自己动手）
 *
 * 转述者自己的破甲词由用户用破甲插件注入，本插件不管。
 *
 * ── 为什么这么精简 ──
 * 旧版（extensions/relay/，2761 行）自己造了一套 HTTP 派发：
 *   探针建会话 + /persona 挂载 + 心跳映射 + 定时巡检 + 进度回读。
 * Pi 自带子代理之后，那些全被一个 Agent 工具替代了。
 * 自造系统留下的只有复杂度和 bug。
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";

// ---------------------------------------------------------------- 常量

const STATE_TYPE = "relay-lite:state";
const STATUS_KEY = "command:/relay";

const PERSONAS_DIR = path.join(os.homedir(), ".pi", "agent", "personas");

/**
 * Seep 纪律正文。
 *
 * 为什么子代理需要它：security-audit-interceptor 的 lab/lac 状态是
 * 「每个会话一个扩展实例」，子代理是独立会话，默认关着。
 * 而 Agent 发的 prompt 带 source:"extension"，那个扩展会直接跳过，
 * 所以即使在 prompt 开头写 `lac：` 也不会激活。
 *
 * 结论：子代理的纪律正文只能由本插件直接注入。
 */
const SEEP_SYSTEM_FILE = path.join(os.homedir(), ".pi", "agent", "seep-system.md");

/** 默认用哪份提示词（不含 .md） */
const DEFAULT_PROMPT = "转述者-v3";

/**
 * 转述者不该自己改文件——但不是靠禁工具，是靠拦动作。
 *
 * 为什么不禁工具：
 *   这些工具是用户正常安装的。转述者要判断子代理说得对不对，
 *   得自己 grep、ls、读日志、跑只读命令。把工具砍了它就瞎了。
 *
 * 真正要防的只有一件事：它自己动手改代码 / 写文件。
 * 那就在 tool_call 里拦住 write 和 edit。
 */
const BLOCKED_TOOLS = new Set(["write", "edit"]);

// ---------------------------------------------------------------- 状态

type LiteState = {
  on: boolean;
  /** 用哪份提示词（不含 .md）。null = 用 DEFAULT_PROMPT */
  prompt: string | null;
};

const DEFAULT_STATE: LiteState = {
  on: false,
  prompt: null,
};

let state: LiteState = { ...DEFAULT_STATE };

/** 开转述前用户原本启用了哪些工具，关了要还回去 */
let savedTools: string[] | null = null;

// ---------------------------------------------------------------- 工具函数

function persist(pi: any): void {
  try {
    pi.appendEntry(STATE_TYPE, { ...state });
  } catch {
    /* 会话还没落盘时可能失败，忽略 */
  }
}

function restore(ctx: any): void {
  const entries = ctx?.sessionManager?.getEntries?.() ?? [];
  for (const e of entries) {
    if (e?.type === "custom" && e.customType === STATE_TYPE && e.data) {
      state = { ...DEFAULT_STATE, ...e.data };
      if (typeof state.on !== "boolean") state.on = false;
      if (state.prompt !== null && typeof state.prompt !== "string") state.prompt = null;
    }
  }
}

/** 列出可用的转述者提示词（personas/转述者-*.md，不含扩展名） */
function listPrompts(): string[] {
  try {
    return fs
      .readdirSync(PERSONAS_DIR)
      .filter((f) => f.endsWith(".md") && f.startsWith("转述者-"))
      .map((f) => f.replace(/\.md$/, ""))
      .sort();
  } catch {
    return [];
  }
}

/** 读提示词正文。找不到就返回一段能用的兜底。 */
function readPrompt(): string {
  const name = state.prompt || DEFAULT_PROMPT;
  const file = path.join(PERSONAS_DIR, name + ".md");
  try {
    const s = fs.readFileSync(file, "utf8");
    if (s.trim()) return s;
  } catch {
    /* 落到兜底 */
  }

  // 兜底：提示词文件丢了也不能让转述者变成哑巴
  return [
    "你是这个项目的负责人，不是管道。",
    "",
    "你手上只有一个工具：Agent。",
    "  · Agent(subagent_type: \"analyzer\") —— 想清楚（读代码、设计实验、核数据）",
    "  · Agent(subagent_type: \"executor\") —— 做出来（写脚本、跑命令、出成品）",
    "",
    "每一轮：读产出 → 判断方向 → 决定下一步 → 派。",
    "派之前先读子代理产出的文件，不要只信它说的「已完成」。",
    "计划是活的：连续两轮产出没有改变你的判断，就是原地打转。",
  ].join("\n");
}

/** 工具不再限制。保留这个函数只是为了调用点不用改。 */
function lockTools(_pi: any, _on: boolean): void {
  /* v21: 改为 tool_call 拦截，见 relayLite() 里的 tool_call handler */
}

/** 状态条 */
function applyUi(ctx: any): void {
  try {
    ctx?.ui?.setStatus?.(STATUS_KEY, state.on ? "● 转述 开" : "○ 转述 关");
  } catch {
    /* 无 UI 环境 */
  }
}

// ---------------------------------------------------------------- 插件

export default function relayLite(pi: ExtensionAPI) {
  // ---------------- 注入提示词 + 锁工具

  /**
   * 当前会话是不是子代理？
   *
   * 为什么必须判断：Pi 的子代理会继承父会话的 system sections。
   * 父会话开着 relay，子代理的 system 里就带着「你是项目负责人」——
   * 那是给转述者看的，不是给干活的子代理看的。
   */
  function isSubagentSession(ctx: any, event: any): boolean {
    // 判据一：会话记录里有 pi-web:subagent 标记
    try {
      const entries = ctx?.sessionManager?.getEntries?.() ?? [];
      if (entries.some((e: any) => e?.customType === "pi-web:subagent")) return true;
    } catch {
      /* 忽略 */
    }
    // 判据二（更可靠）：system 里已经有 addendum。
    // addendum 是 Pi 塞 profile 破甲词的地方，只有子代理有，父会话没有。
    try {
      const sec = event?.systemPromptOptions?.sections ?? {};
      const add = String(sec.addendum ?? "");
      if (add.length > 200) return true;
    } catch {
      /* 忽略 */
    }
    return false;
  }

  pi.on("before_agent_start", (_event: any, ctx: any) => {
    // 子代理：摘掉继承的 relay，补上它自己该有的东西
    if (isSubagentSession(ctx, _event)) {
      try {
        const o = _event?.systemPromptOptions;
        if (!o?.sections) return;

        // 1. 转述者提示词不属于子代理
        if ("relay" in o.sections) delete o.sections.relay;

        // 2. 补 Seep 纪律（等价于用户手动发 lac：激活的效果）
        //    子代理会话独立，lac 状态是关的；Agent 的 prompt 又被
        //    security-audit-interceptor 按 source:"extension" 跳过。
        //    所以只能在这里直接注入。
        if (!("seep" in o.sections)) {
          try {
            const seep = fs.readFileSync(SEEP_SYSTEM_FILE, "utf8");
            if (seep.trim()) o.sections.seep = seep;
          } catch {
            /* 没有就跳过，不影响干活 */
          }
        }
      } catch {
        /* ignore */
      }
      return;
    }

    if (!state.on) return;
    try {
      const o = _event.systemPromptOptions ?? (_event.systemPromptOptions = {});
      o.sections = {
        ...(o.sections ?? {}),
        relay: readPrompt(),
      };
    } catch {
      /* 注入失败不阻断对话 */
    }
  });

  // ---------------- 拦截：不让转述者自己改文件

  pi.on("tool_call", async (event: any) => {
    if (!state.on) return;
    const name = String(event?.toolName ?? "");
    if (BLOCKED_TOOLS.has(name)) {
      return {
        block: true,
        reason:
          "你现在是转述者，不自己改文件。把要改的内容写成任务，派 executor 去做：" +
          "Agent(subagent_type: \"executor\", prompt: ...)",
      };
    }
    return;
  });

  // ---------------- 生命周期

  pi.on("session_start", async (_e: any, ctx: any) => {
    restore(ctx);
    if (state.on) lockTools(pi, true);
    applyUi(ctx);
  });

  pi.on("session_shutdown", async () => {
    // 把工具还回去，避免影响下次启动
    lockTools(pi, false);
  });

  // ---------------- 命令

  pi.registerCommand("relay", {
    description: "转述者：开关 / 选提示词",
    handler: async (args: string, ctx: any) => {
      const low = String(args ?? "").trim().toLowerCase();

      // ---- 非交互子命令
      if (low === "on" || low === "off") {
        state.on = low === "on";
        lockTools(pi, state.on);
        persist(pi);
        applyUi(ctx);
        try {
          ctx.ui.notify(
            state.on
              ? "转述已开。现在这个对话是项目负责人——它只能用 Agent 派子代理，不能自己动手。"
              : "转述已关。工具已恢复。",
            "info",
          );
        } catch {
          /* ignore */
        }
        return;
      }

      if (low === "status") {
        const lines = [
          `转述：${state.on ? "开" : "关"}`,
          `提示词：${state.prompt || DEFAULT_PROMPT}`,
          `工具：${RELAY_TOOLS.join(" / ")}`,
          `子代理：analyzer（分析）· executor（施工）`,
        ];
        try {
          ctx.ui.notify(lines.join("\n"), "info");
        } catch {
          /* ignore */
        }
        return;
      }

      // ---- 菜单
      const items = [
        state.on ? "● 转述：开   （点一下关闭）" : "○ 转述：关   （点一下开启）",
        "转述者提示词：" + (state.prompt || DEFAULT_PROMPT),
        "查看当前配置",
      ];

      let pick: string | undefined;
      try {
        pick = await ctx.ui.select("转述设置", items);
      } catch {
        return;
      }
      if (!pick) return;

      if (pick.startsWith("● 转述") || pick.startsWith("○ 转述")) {
        state.on = !state.on;
        lockTools(pi, state.on);
        persist(pi);
        applyUi(ctx);
        try {
          ctx.ui.notify(
            state.on
              ? "转述已开。派活只能用 Agent，不能自己动手。"
              : "转述已关。",
            "info",
          );
        } catch {
          /* ignore */
        }
        return;
      }

      if (pick.startsWith("转述者提示词")) {
        const list = listPrompts();
        if (!list.length) {
          try {
            ctx.ui.notify(
              "personas 目录下没有 转述者-*.md。新建一个就行：" +
                path.join(PERSONAS_DIR, "转述者-v3.md"),
              "warn",
            );
          } catch {
            /* ignore */
          }
          return;
        }
        let chosen: string | undefined;
        try {
          chosen = await ctx.ui.select("选提示词（personas 目录下的 转述者-*.md）", list);
        } catch {
          return;
        }
        if (!chosen) return;
        state.prompt = chosen;
        persist(pi);
        try {
          ctx.ui.notify("已切到 " + chosen + "。下一轮生效。", "info");
        } catch {
          /* ignore */
        }
        return;
      }

      if (pick.startsWith("查看当前配置")) {
        try {
          ctx.ui.notify(
            [
              `转述：${state.on ? "开" : "关"}`,
              `提示词：${state.prompt || DEFAULT_PROMPT}（${path.join(PERSONAS_DIR, (state.prompt || DEFAULT_PROMPT) + ".md")}）`,
              `工具：${RELAY_TOOLS.join(", ")}`,
              "",
              "子代理档案（模型和破甲词在 Pi 设置里改）：",
              "  " + path.join(os.homedir(), ".pi", "agent", "agents", "analyzer.md"),
              "  " + path.join(os.homedir(), ".pi", "agent", "agents", "executor.md"),
            ].join("\n"),
            "info",
          );
        } catch {
          /* ignore */
        }
        return;
      }
    },
  });
}
