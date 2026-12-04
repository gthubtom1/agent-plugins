/**
 * pi-relay：主对话负责沟通、判断、记录、分派和核验。
 * 使用 Pi 原生子代理；名称、模型与正文由用户在 Pi 设置中管理。
 * 仅对主对话 write/edit 放行 cwd/项目记录/ 下的普通 Markdown。
 * bash 和其他工具维持现状；这是协作防误写，不是执行沙箱。
 */
import { getAgentDir, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const STATE_TYPE = "relay-lite:state";
const STATUS_KEY = "command:/relay";
const DEFAULT_PROMPT = "转述者-v3";
const VERSION = "1.1.3";
const RECORDS_DIR = "项目记录";
const WRITE_TOOLS = new Set(["write", "edit"]);
const INSTRUCTION_NAMES = new Set([
  "agents.md", "agents.override.md", "claude.md", "claude.override.md",
  "system.md", "append_system.md", "skill.md",
]);
type LiteState = { on: boolean; prompt: string | null };

/** 与内置 write/edit 的路径规则对齐，检查后把绝对路径传回工具。 */
function resolveToolPath(input: string, cwd: string): string {
  let p = input.replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g, " ");
  if (p.startsWith("@")) p = p.slice(1);
  if (process.platform === "win32" && !p.includes("\\") && !p.startsWith("//")) {
    const drive = p.match(/^\/(?:mnt\/|cygdrive\/)?([a-z])(?:\/(.*))?$/i);
    if (drive) p = `${drive[1].toUpperCase()}:\\${(drive[2] ?? "").replaceAll("/", "\\")}`;
  }
  if (p === "~") p = os.homedir();
  else if (p.startsWith("~/") || (process.platform === "win32" && p.startsWith("~\\"))) {
    p = path.join(os.homedir(), p.slice(2));
  }
  if (p.startsWith("file://")) p = fileURLToPath(p);
  // URL 解码或 cwd 可能带来新的 Unicode 空格；原生工具会再次规范化绝对路径。
  // 校验并传回同一个稳定目标，不能检查 A 却让原生工具写 B。
  return path.resolve(cwd, p).replace(/[\u00a0\u2000-\u200a\u202f\u205f\u3000]/g, " ");
}
function isInside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}
/** 缺失文件按最近存在祖先解析；断链、权限错误不当作不存在。 */
function resolveExistingAncestor(target: string): string {
  try {
    fs.lstatSync(target);
    return fs.realpathSync(target);
  } catch (error: any) {
    if (error?.code !== "ENOENT") throw error;
    // lstat 能看到断链，不能把断链向父目录回退为合法新文件。
    try {
      if (fs.lstatSync(target).isSymbolicLink()) throw new Error("目标是无法解析的链接");
    } catch (linkError: any) {
      if (linkError?.code !== "ENOENT") throw linkError;
    }
    const parent = path.dirname(target);
    if (parent === target) throw error;
    return path.join(resolveExistingAncestor(parent), path.basename(target));
  }
}
function validateRecordPath(raw: unknown, cwd: string): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.includes("\0")) throw new Error("缺少合法目标路径");
  const target = resolveToolPath(raw, cwd);
  const root = path.resolve(cwd, RECORDS_DIR);
  if (!isInside(root, target)) throw new Error("目标不在当前项目的项目记录目录内");
  if (path.extname(target).toLowerCase() !== ".md") throw new Error("项目记录仅放行 .md 文件");
  const parts = path.relative(root, target).split(path.sep);
  if (parts.some((p) => INSTRUCTION_NAMES.has(p.toLowerCase()))) throw new Error("自动加载的指令文件不是普通项目记录");
  if (process.platform === "win32" && parts.some((p) => /[. ]$/.test(p) || p.includes(":"))) {
    throw new Error("不支持带尾随点/空格或数据流语法的目标路径");
  }
  // 记录目录内只支持普通目录和文件，不通过别名写入其他对象。
  let component = root;
  for (const part of ["", ...parts]) {
    if (part) component = path.join(component, part);
    try {
      if (fs.lstatSync(component).isSymbolicLink()) throw new Error("项目记录写入不经过符号链接或目录联接");
    } catch (error: any) {
      if (error?.code !== "ENOENT") throw error;
    }
  }
  const realRoot = path.join(fs.realpathSync(path.resolve(cwd)), RECORDS_DIR);
  const actual = resolveExistingAncestor(target);
  if (!isInside(realRoot, actual)) throw new Error("链接或目录联接的实际目标超出项目记录范围");
  if (INSTRUCTION_NAMES.has(path.basename(actual).toLowerCase())) throw new Error("实际目标是自动加载的指令文件");
  if (path.extname(actual).toLowerCase() !== ".md") throw new Error("实际目标不是 .md 文件");
  try {
    const stat = fs.statSync(target);
    if (!stat.isFile() || stat.nlink > 1) throw new Error("目标不是普通独立文件");
  } catch (error: any) {
    if (error?.code !== "ENOENT") throw error;
  }
  return target;
}
function branch(ctx: any): any[] {
  return ctx.sessionManager?.getBranch?.() ?? [];
}
function isSubagentSession(ctx: any): boolean {
  const sid = ctx.sessionManager?.getSessionId?.();
  return branch(ctx).some((e: any) => {
    const d = e?.data;
    return e?.type === "custom" && e.customType === "pi-web:subagent" &&
      d && typeof d === "object" && d.version === 1 &&
      typeof d.parentSessionId === "string" && d.parentSessionId.length > 0 &&
      d.parentSessionId !== sid && typeof d.parentSessionPath === "string" && d.parentSessionPath.length > 0;
  });
}
function childStartedWithLac(ctx: any, currentPrompt: unknown): boolean {
  const rows = branch(ctx);
  const marker = rows.findLastIndex((e: any) => e?.type === "custom" && e.customType === "pi-web:subagent");
  const firstUser = rows.slice(marker + 1).find((e: any) => e?.type === "message" && e.message?.role === "user");
  const content = firstUser?.message?.content;
  const firstText = typeof content === "string" ? content : Array.isArray(content)
    ? content.filter((c: any) => c?.type === "text").map((c: any) => c.text ?? "").join("\n")
    : String(currentPrompt ?? "");
  return /^lac[：:]/i.test(firstText);
}
function personaDir(): string { return path.join(getAgentDir(), "personas"); }
function listPrompts(): string[] {
  try {
    return fs.readdirSync(personaDir()).filter((f) => f.startsWith("转述者-") && f.endsWith(".md") &&
      fs.statSync(path.join(personaDir(), f)).isFile()).map((f) => f.slice(0, -3)).sort();
  } catch { return []; }
}
function readPrompt(name: string | null): string {
  const chosen = name ?? DEFAULT_PROMPT;
  if (listPrompts().includes(chosen)) {
    try {
      const root = fs.realpathSync(personaDir());
      const file = fs.realpathSync(path.join(root, chosen + ".md"));
      if (isInside(root, file)) {
        const text = fs.readFileSync(file, "utf8");
        if (text.trim()) return text;
      }
    } catch { /* 缺失或不可读时使用同样职责边界的兜底。 */ }
  }
  return [
    "你是项目负责人：理解需求、读查现状、判断方向、记录决定、分派、核验。",
    "模型和正文由用户在 Pi 设置中选择；按实际子代理调用名派发，不传 model 覆盖。",
    "主对话是项目负责人，核心职责之一是把用户需求转述成子代理能准确承接、减少无谓拒绝的任务。主力执行者默认完整承接分析、设计、实现、调试和验证；补位依据具体反馈和负责人核实接手。",
    "主力执行者可能受平台策略限制，这不等于能力不足；保留实际反馈、范围和已有成果，不自动跨模型绕行。用户明确指定或已核实同一项的可执行条件差异时可直接安排补位，不必重复失败。",
    "你可直接维护 cwd/项目记录/ 内普通 .md；其他 write/edit 拦截。不要借 bash 或其他工具绕过。",
    "重要要求、例外、方案和进展保存后回读；恢复时读取，派发及验收对照。",
    "按session ID核对任务及状态；等待结束不是任务停止。重派共享路径前确认原写入已停止，否则只做隔离候选；接手者完成不代表原写入者已停止。",
    "正常读取和 bash 能力保持现状，hook 不是完整沙箱。读产物和证据，不只信完成声明。",
  ].join("\n");
}

export default function relayLite(pi: ExtensionAPI) {
  // 每个扩展实例持有自己的状态，恢复只读取当前分支。
  let state: LiteState = { on: false, prompt: null };
  let promptOptions: any;
  function restore(ctx: any): void {
    state = { on: false, prompt: null };
    for (const e of branch(ctx)) {
      if (e?.type !== "custom" || e.customType !== STATE_TYPE || !e.data) continue;
      const d = e.data;
      state = {
        on: d.on === true,
        prompt: typeof d.prompt === "string" && /^转述者-[^/\\\0]+$/.test(d.prompt) ? d.prompt : null,
      };
    }
  }
  function notify(ctx: any, text: string, level = "info"): void {
    ctx.ui?.notify?.(text, level);
  }
  function persist(ctx: any): void {
    try { pi.appendEntry(STATE_TYPE, { ...state }); }
    catch (error) { notify(ctx, `项目负责人模式状态保存失败：${String(error)}`, "warning"); }
  }
  function applyUi(ctx: any): void {
    ctx.ui?.setStatus?.(STATUS_KEY, isSubagentSession(ctx) ? undefined : state.on ? "● 项目负责人 开" : "○ 项目负责人 关");
  }
  function cleanRelay(options: any): void {
    if (options?.sections) delete options.sections.relay;
  }
  function setEnabled(on: boolean, ctx: any): void {
    state.on = on;
    const current = ctx.getSystemPromptOptions?.();
    if (!on) {
      cleanRelay(promptOptions);
      cleanRelay(current);
    }
    persist(ctx);
    applyUi(ctx);
    notify(ctx, on
      ? `项目负责人模式已开：可读查并维护 ${path.join(ctx.cwd, RECORDS_DIR)} 内普通 .md；业务实现默认交主力执行者。`
      : "项目负责人模式已关：已撤销本插件的负责人 section 和主对话写入限制。");
  }
  function statusLines(ctx: any): string[] {
    return [
      `项目负责人模式：${state.on ? "开" : "关"}（插件 ${VERSION}）`,
      `提示词：${state.prompt ?? DEFAULT_PROMPT}`,
      `提示词目录：${personaDir()}`,
      `主对话记录范围：${path.join(ctx.cwd, RECORDS_DIR)} 内普通 .md`,
      "其他 write/edit 拦截；读查、Agent 和 bash 保持现状，非完整沙箱。",
      `子代理名称、模型和正文：以 Pi 设置为准（档案目录 ${path.join(getAgentDir(), "agents")}）`,
    ];
  }

  pi.on("before_agent_start", (event: any, ctx: any) => {
    const options = event.systemPromptOptions ?? (event.systemPromptOptions = {});
    promptOptions = options;
    if (isSubagentSession(ctx)) {
      cleanRelay(options);
      // 兼容只依据该子代理首条任务的明确 lac 前缀；续接沿用首条选择。
      // 后续临时出现 lac 不能开启此兼容。正文不修改其他扩展的模式状态。
      if (childStartedWithLac(ctx, event.prompt) && !options.sections?.seep) {
        try {
          const text = fs.readFileSync(path.join(getAgentDir(), "seep-system.md"), "utf8");
          if (text.trim()) (options.sections ??= {}).seep = text;
        } catch { /* 可选兼容文件缺失不伪造初始化成功。 */ }
      }
      return;
    }
    if (!state.on) { cleanRelay(options); return; }
    (options.sections ??= {}).relay = readPrompt(state.prompt);
  });

  pi.on("tool_call", (event: any, ctx: any) => {
    if (!state.on || isSubagentSession(ctx) || !WRITE_TOOLS.has(String(event.toolName ?? ""))) return;
    try {
      event.input.path = validateRecordPath(event.input?.path, ctx.cwd);
    } catch (error) {
      return {
        block: true,
        reason: `项目负责人本次写入已拦截：${error instanceof Error ? error.message : String(error)}。` +
          `可直接维护 ${path.join(ctx.cwd, RECORDS_DIR)} 内普通 .md；业务实现默认派主力执行者，` +
          "按 Pi 实际子代理调用名选择，不覆盖其模型。若是重派，先按原session ID核实相关写入已停止；" +
          "确认不了则只写独立候选产物，不接管原共享路径。本次写入被拦不代表旧代理已停止。不要用其他工具绕过。",
      };
    }
  });
  // 原生查询正文未必包含description。只补齐本次查询身份，不推断文件归属或替代状态机。
  pi.on("tool_result", (event: any, ctx: any) => {
    if (!state.on || isSubagentSession(ctx) || event.toolName !== "get_subagent_result") return;
    const id = event.input?.agent_id;
    if (typeof id !== "string" || !id) return;
    const d = event.details;
    const matched = d?.kind === "pi-web-subagent" && d.sessionId === id;
    const known = matched && typeof d.status === "string" &&
      ["queued", "starting", "running", "completed", "failed", "aborted", "interrupted"].includes(d.status);
    const task = matched && typeof d.description === "string" && d.description
      ? `；任务=${JSON.stringify(d.description.slice(0, 240))}` : "";
    const identity = `【本次子代理查询】session=${id}${task}；本次观察=${known ? d.status : "未确认"}。`;
    const guidance = !known || ["queued", "starting", "running"].includes(d.status)
      ? " 尚未确认该ID相关写入已释放；不能把其他ID的错误或本次等待结束当作它已停止。需要接手时先核实，确认不了则只做隔离候选产物。"
      : " 终态只属于这个ID；接手前仍核对已有产物及相关后台写入，不由另一个ID的状态代替。";
    const update: any = { content: [{ type: "text", text: identity + guidance }, ...(event.content ?? [])] };
    // 内容补充不丢掉结构化结果；原details、isError和错误正文由宿主原样保留。
    if ("structuredContent" in event) update.structuredContent = event.structuredContent;
    return update;
  });
  pi.on("session_start", (_event: any, ctx: any) => {
    promptOptions = undefined;
    restore(ctx);
    applyUi(ctx);
  });
  pi.on("session_tree", (_event: any, ctx: any) => {
    restore(ctx);
    if (!state.on) cleanRelay(promptOptions);
    applyUi(ctx);
  });

  pi.registerCommand("relay", {
    description: "项目负责人：开关 / 选提示词 / 查看记录范围（/relay）",
    handler: async (args: string, ctx: any) => {
      if (isSubagentSession(ctx)) {
        notify(ctx, "当前是子代理会话，项目负责人模式开关用于主对话。", "warning");
        return;
      }
      const command = String(args ?? "").trim().toLowerCase();
      if (command === "on" || command === "off") { setEnabled(command === "on", ctx); return; }
      if (command === "status") { notify(ctx, statusLines(ctx).join("\n")); return; }
      const items = [state.on ? "● 项目负责人：开   （点一下关闭）" : "○ 项目负责人：关   （点一下开启）",
        "项目负责人提示词：" + (state.prompt ?? DEFAULT_PROMPT), "查看当前配置"];
      const pick = await ctx.ui?.select?.("项目负责人设置", items);
      if (!pick) return;
      if (pick.startsWith("● 项目负责人") || pick.startsWith("○ 项目负责人")) { setEnabled(!state.on, ctx); return; }
      if (pick.startsWith("查看当前配置")) { notify(ctx, statusLines(ctx).join("\n")); return; }
      if (pick.startsWith("项目负责人提示词")) {
        const names = listPrompts();
        if (!names.length) { notify(ctx, `没有可用的项目负责人提示词（兼容转述者-* 文件名）：${personaDir()}`, "warning"); return; }
        const selected = await ctx.ui?.select?.("选择项目负责人提示词", names);
        if (!selected || !names.includes(selected)) return;
        state.prompt = selected;
        persist(ctx);
        notify(ctx, `已选 ${selected}，下一轮生效。`);
      }
    },
  });
}
