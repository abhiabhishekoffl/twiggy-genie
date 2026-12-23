import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import {
  DEFAULT_CONFIRMATION_TTL_SECONDS,
  DEFAULT_HIGH_VALUE_THRESHOLD_INR,
} from "@twiggy/shared";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root .env if present (works identically in workspace dev and compiled dist).
dotenv.config({ path: path.resolve(__dirname, "../../../../.env") });
dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  PUBLIC_BASE_URL: z.string().url().optional(),
  CORS_ORIGIN: z.string().default("http://localhost:5173"),

  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .default("postgresql://postgres:postgres@localhost:5432/twiggy_genie"),

  JWT_SECRET: z
    .string()
    .min(16, "JWT_SECRET must be at least 16 characters")
    .default("dev-insecure-change-me-twiggy-genie-secret"),
  JWT_EXPIRES_IN: z.string().default("7d"),

  LLM_PROVIDER: z
    .enum(["gemini", "groq", "openrouter", "openai"])
    .default("gemini"),
  LLM_API_KEY: z.string().default(""),
  LLM_BASE_URL: z.string().default("https://generativelanguage.googleapis.com/v1beta/openai/"),
  LLM_MODEL: z.string().default("gemini-3.5-flash-lite"),
  LLM_INPUT_COST_PER_1M: z.coerce.number().min(0).default(0.15),
  LLM_OUTPUT_COST_PER_1M: z.coerce.number().min(0).default(0.6),

  HIGH_VALUE_THRESHOLD_INR: z.coerce
    .number()
    .int()
    .min(1)
    .default(DEFAULT_HIGH_VALUE_THRESHOLD_INR),
  CONFIRMATION_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(30)
    .max(3600)
    .default(DEFAULT_CONFIRMATION_TTL_SECONDS),
  ORDER_SIM_STEP_SECONDS: z.coerce.number().int().min(3).max(3600).default(15),

  EVAL_TOKEN_ENABLED: z
    .union([z.boolean(), z.enum(["true", "false"])])
    .default(true)
    .transform((v) => v === true || v === "true"),
  RATE_LIMIT_MAX_PER_MIN: z.coerce.number().int().min(10).max(5000).default(120),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment variables:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = {
  ...parsed.data,
  BASE_URL: parsed.data.PUBLIC_BASE_URL ?? `http://localhost:${parsed.data.PORT}`,
};

export function assertProductionSecrets(): void {
  if (env.NODE_ENV === "production") {
    if (env.JWT_SECRET.startsWith("dev-insecure-")) {
      throw new Error("Refusing to start in production with default JWT_SECRET.");
    }
    if (!process.env.DATABASE_URL) {
      throw new Error("DATABASE_URL must be explicitly set in production.");
    }
  }
}
