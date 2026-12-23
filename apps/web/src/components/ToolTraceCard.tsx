import { useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ShieldAlert,
  Wrench,
  XCircle,
} from "lucide-react";
import type { ToolTraceDTO } from "@twiggy/shared";

export function ToolTraceCard({ traces }: { traces: ToolTraceDTO[] }) {
  const [open, setOpen] = useState(false);

  if (!traces || traces.length === 0) return null;

  const totalMs = traces.reduce((s, t) => s + t.latency_ms, 0);
  const blockedCount = traces.filter((t) => t.guardrail_blocked).length;

  return (
    <div className="mb-2 overflow-hidden rounded-xl border border-stone-200 bg-stone-50/90 text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-stone-700 hover:bg-stone-100/80 transition"
      >
        <span className="flex items-center gap-2 font-medium">
          <Wrench className="h-3.5 w-3.5 text-twiggy" />
          <span>
            Tool trace ({traces.length} call{traces.length > 1 ? "s" : ""} · {totalMs} ms)
          </span>
          {blockedCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">
              <ShieldAlert className="h-3 w-3" />
              {blockedCount} guardrail block{blockedCount > 1 ? "s" : ""}
            </span>
          )}
        </span>
        {open ? (
          <ChevronDown className="h-3.5 w-3.5 text-stone-500" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-stone-500" />
        )}
      </button>

      {open && (
        <div className="divide-y divide-stone-200/80 border-t border-stone-200 bg-white px-3 py-1.5">
          {traces.map((t) => (
            <div key={t.id} className="py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-mono font-semibold text-stone-800">
                  {t.guardrail_blocked ? (
                    <ShieldAlert className="h-3.5 w-3.5 text-red-600" />
                  ) : t.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-amber-600" />
                  )}
                  {t.name}
                </span>
                <span className="text-[11px] text-stone-400">{t.latency_ms} ms</span>
              </div>
              <p
                className={`mt-1 text-[11px] ${
                  t.guardrail_blocked
                    ? "font-medium text-red-700"
                    : t.ok
                      ? "text-stone-600"
                      : "text-amber-700"
                }`}
              >
                {t.summary}
              </p>
              {Object.keys(t.args ?? {}).length > 0 && (
                <pre className="mt-1 overflow-x-auto rounded bg-stone-50 px-2 py-1 text-[10px] text-stone-500">
                  {JSON.stringify(t.args)}
                </pre>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
