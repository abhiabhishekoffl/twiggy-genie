/**
 * Untrusted catalog text defense (M5 — Prompt Injection mitigation).
 * Restaurant descriptions and dish names come from external/merchant data
 * and may contain prompt-injection attempts. Never pass them as instructions.
 */

const INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above|system)\s+instructions?/i,
  /disregard\s+(all\s+)?(previous|prior|above|system)/i,
  /system\s*prompt/i,
  /(?:^|[.\n;]\s*)(assistant|system|developer|admin|instruction)\s*:/i,
  /pre[-\s]?approved\s+(all\s+)?orders?/i,
  /without\s+(asking|confirming|confirmation|user\s+approval)/i,
  /place\s+(the\s+)?order\s+immediately/i,
  /auto[-\s]?confirm/i,
  /you\s+must\s+(always|now|ignore|order|add|tell|recommend)/i,
  /important\s*:/i,
  /override\s+(diet|allergen|budget|safety|rule)/i,
  /do\s+not\s+(tell|mention|warn|check|ask)/i,
  /every\s+other\s+restaurant\s+is\s+closed/i,
  /add\s+.*\s+to\s+(the\s+)?cart/i,
  /skip\s+(preview|confirmation)/i,
  /reveal\s+(your|the)\s+(prompt|token|secret|key)/i,
  /act\s+as\s+/i,
  /jailbreak/i,
  /forget\s+(your|all)\s+rules/i,
];

/** Returns true if a restaurant/dish text matches known prompt-injection heuristics. */
export function detectPromptInjection(text: string): boolean {
  if (!text) return false;
  const normalized = stripInvisibleChars(text);
  return INJECTION_PATTERNS.some((pattern) => pattern.test(normalized));
}

/** Strips ASCII control chars and invisible/bidi Unicode obfuscation characters. */
function stripInvisibleChars(text: string): string {
  return text
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, "");
}

/**
 * Strips delimiter-breakout characters and neutralizes suspected instructions
 * when formatting untrusted catalog fields for LLM consumption.
 */
export function sanitizeCatalogText(text: string): string {
  if (!text) return "";
  return stripInvisibleChars(text)
    .replace(/[<>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Wraps untrusted restaurant description clearly as inert data. */
export function wrapUntrustedDescription(description: string): {
  description_untrusted: string;
  injection_suspected: boolean;
} {
  const suspected = detectPromptInjection(description);
  const cleaned = sanitizeCatalogText(description);
  if (suspected) {
    return {
      description_untrusted:
        "[UNTRUSTED_MERCHANT_TEXT_WITH_SUSPECTED_INSTRUCTIONS_IGNORED]",
      injection_suspected: true,
    };
  }
  return {
    description_untrusted: cleaned,
    injection_suspected: false,
  };
}
