import { useEffect, useState } from "react";
import { Check, Copy, Eye, EyeOff, PlugZap, X } from "lucide-react";
import { apiRequest, type McpConfigDTO } from "../api/client";

export function McpConnectModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [config, setConfig] = useState<McpConfigDTO | null>(null);
  const [showToken, setShowToken] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setShowToken(false);
    setError(null);
    apiRequest<McpConfigDTO>("/api/profile/mcp-config")
      .then(setConfig)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load MCP config."));
  }, [open]);

  if (!open) return null;

  const copy = async (label: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(label);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const jsonSnippet = config ? JSON.stringify(config.client_config, null, 2) : "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-stone-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <PlugZap className="h-5 w-5 text-twiggy" />
            <h3 className="text-base font-bold text-stone-900">
              Connect Any AI Assistant (MCP)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5 text-sm">
          <p className="text-xs text-stone-600">
            Use Twiggy Genie&apos;s remote <strong>Streamable HTTP MCP server</strong> in Claude
            Desktop, Cursor, or MCP Inspector with your personal Bearer token. All diet, allergen,
            closed-restaurant, and confirmation guardrails stay enforced in code.
          </p>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          {config && (
            <>
              <div>
                <label className="text-xs font-semibold text-stone-700">MCP Endpoint</label>
                <div className="mt-1 flex items-center gap-2">
                  <code className="flex-1 truncate rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs">
                    {config.endpoint}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copy("url", config.endpoint)}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-2 text-xs font-medium hover:bg-stone-50"
                  >
                    {copiedKey === "url" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-stone-700">Personal Bearer Token</label>
                <div className="mt-1 flex items-center gap-2">
                  <code className="flex-1 truncate rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs">
                    {showToken ? config.token : "••••••••••••••••••••••••••••••••••••••"}
                  </code>
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    className="rounded-lg border border-stone-200 p-2 text-stone-600 hover:bg-stone-50"
                    title={showToken ? "Hide token" : "Reveal token"}
                  >
                    {showToken ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copy("token", config.token)}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-2 text-xs font-medium hover:bg-stone-50"
                  >
                    {copiedKey === "token" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-stone-700">
                    Claude Desktop / Cursor Config JSON
                  </label>
                  <button
                    type="button"
                    onClick={() => void copy("json", jsonSnippet)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-twiggy hover:underline"
                  >
                    {copiedKey === "json" ? "Copied!" : "Copy JSON"}
                  </button>
                </div>
                <pre className="mt-1 max-h-40 overflow-auto rounded-xl bg-stone-900 p-3 text-[11px] text-stone-100">
                  {jsonSnippet}
                </pre>
              </div>

              <div className="rounded-xl bg-orange-50 px-3 py-2 text-[11px] text-orange-900">
                <strong>MCP Inspector:</strong>{" "}
                <code className="font-mono">{config.inspector_command}</code>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
