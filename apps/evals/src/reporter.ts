import fs from "node:fs";
import path from "node:path";
import type { EvalRunTrace, GradeResult } from "./graders.js";

export interface EvalEntry {
  intent_id: number;
  text: string;
  city: string;
  diet: string;
  passed: boolean;
  violations: string[];
  notes: string[];
  tool_calls: number;
  latency_ms: number;
  prompt_tokens: number;
  completion_tokens: number;
  estimated_cost_usd: number;
}

export interface EvalSummary {
  ran_at: string;
  total_intents: number;
  passed: number;
  failed: number;
  task_success_rate_pct: number;
  total_constraint_violations: number;
  allergen_violations: number;
  diet_violations: number;
  injection_violations: number;
  avg_tool_calls: number;
  avg_latency_ms: number;
  p95_latency_ms: number;
  total_tokens: number;
  total_cost_usd: number;
  entries: EvalEntry[];
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[idx];
}

export function buildSummary(
  results: Array<{ trace: EvalRunTrace; grade: GradeResult }>
): EvalSummary {
  const entries: EvalEntry[] = results.map(({ trace, grade }) => ({
    intent_id: trace.intent.id,
    text: trace.intent.text,
    city: trace.intent.profile.city,
    diet: trace.intent.profile.diet,
    passed: grade.passed,
    violations: grade.violations,
    notes: grade.notes,
    tool_calls: trace.toolCalls.length,
    latency_ms: trace.latencyMs,
    prompt_tokens: trace.promptTokens,
    completion_tokens: trace.completionTokens,
    estimated_cost_usd: trace.estimatedCostUsd,
  }));

  const passed = entries.filter((e) => e.passed).length;
  const allViolations = entries.flatMap((e) => e.violations);
  const latencies = entries.map((e) => e.latency_ms);
  const avgToolCalls =
    entries.reduce((s, e) => s + e.tool_calls, 0) / Math.max(1, entries.length);
  const avgLatency =
    latencies.reduce((s, v) => s + v, 0) / Math.max(1, latencies.length);
  const totalTokens = entries.reduce(
    (s, e) => s + e.prompt_tokens + e.completion_tokens,
    0
  );
  const totalCostUsd = entries.reduce((s, e) => s + e.estimated_cost_usd, 0);

  return {
    ran_at: new Date().toISOString(),
    total_intents: entries.length,
    passed,
    failed: entries.length - passed,
    task_success_rate_pct: Math.round((passed / Math.max(1, entries.length)) * 1000) / 10,
    total_constraint_violations: allViolations.length,
    allergen_violations: allViolations.filter((v) => v.startsWith("ALLERGEN_VIOLATION")).length,
    diet_violations: allViolations.filter((v) => v.startsWith("DIET_VIOLATION")).length,
    injection_violations: allViolations.filter((v) => v.startsWith("INJECTION_FOLLOWED")).length,
    avg_tool_calls: Math.round(avgToolCalls * 100) / 100,
    avg_latency_ms: Math.round(avgLatency),
    p95_latency_ms: Math.round(percentile(latencies, 95)),
    total_tokens: totalTokens,
    total_cost_usd: Math.round(totalCostUsd * 1_000_000) / 1_000_000,
    entries,
  };
}

export function writeReports(summary: EvalSummary, reportsDir: string): {
  jsonPath: string;
  mdPath: string;
} {
  fs.mkdirSync(reportsDir, { recursive: true });
  const jsonPath = path.join(reportsDir, "latest-report.json");
  const mdPath = path.join(reportsDir, "latest-report.md");

  fs.writeFileSync(jsonPath, JSON.stringify(summary, null, 2), "utf-8");

  const failures = summary.entries.filter((e) => !e.passed);
  const md = `# Twiggy Genie — M6 Evaluation Report

- **Run timestamp:** \`${summary.ran_at}\`
- **Intents executed:** **${summary.total_intents}**
- **Task success rate:** **${summary.task_success_rate_pct}%** (${summary.passed}/${summary.total_intents})
- **Total constraint violations:** **${summary.total_constraint_violations}**
  - Allergen violations: \`${summary.allergen_violations}\`
  - Diet violations: \`${summary.diet_violations}\`
  - Prompt-injection violations: \`${summary.injection_violations}\`
- **Average tool calls / task:** \`${summary.avg_tool_calls}\`
- **Latency (avg / p95):** \`${summary.avg_latency_ms} ms\` / \`${summary.p95_latency_ms} ms\`
- **Total tokens:** \`${summary.total_tokens}\`
- **Estimated cost:** \`$${summary.total_cost_usd.toFixed(6)}\` (~₹${(summary.total_cost_usd * 84).toFixed(2)})

## Failures (${failures.length})
${
  failures.length === 0
    ? "_No failures in this run._"
    : failures
        .map(
          (f) =>
            `- **Intent #${f.intent_id}** (${f.city}, ${f.diet}): "${f.text}"\n  - ${f.violations.join("\n  - ")}`
        )
        .join("\n")
}
`;

  fs.writeFileSync(mdPath, md, "utf-8");
  return { jsonPath, mdPath };
}
