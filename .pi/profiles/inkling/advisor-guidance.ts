// When the ask_advisor tool is loaded, tell Inkling when to use it (rules taken from
// pi-config's tool-routing.ts, without its hc delegation part). Does nothing when the tool
// is absent, e.g. in localaibench's augmented mode.
//
// Kept outside extensions/ on purpose: bench --profile loads every extensions/* file.
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

const SECTION = "inkling_advisor_guidance";

const GUIDANCE = [
  "Use ask_advisor at decision points, not only when stuck: before a non-obvious plan or design, when two or more approaches look viable, after two failed attempts or a surprising result, when you need facts about a library or tool you cannot check locally, and before you call a meaningful change done (send a short draft: what you did, how you checked it, what is still risky).",
  "Treat the advisor's answer as strong guidance to weigh against evidence, not as proof. If you do something else, say why. Skip it for trivial or mechanical steps.",
].map((r) => `- ${r}`).join("\n");

export default function (pi: ExtensionAPI): void {
  pi.on("before_agent_start", (event) => {
    const options = event.systemPromptOptions;
    if (!options) return;
    if (options.selectedTools.includes("ask_advisor")) options.sections[SECTION] = GUIDANCE;
    else delete options.sections[SECTION];
  });
}
