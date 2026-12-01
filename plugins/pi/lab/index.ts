import { getAgentDir, type ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { registerLab } from "./lib/menu.ts";

export default function labExtension(pi: ExtensionAPI): void {
  registerLab(pi, join(getAgentDir(), "lab", "phrases.json"), fileURLToPath(new URL("./phrases.json", import.meta.url)));
}
