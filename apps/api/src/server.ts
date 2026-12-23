import { assertProductionSecrets, env } from "./config/env.js";
import { checkDbConnection, pool } from "./config/db.js";
import { logger } from "./config/logger.js";
import { createApp } from "./app.js";
import {
  startOrderSimulator,
  stopOrderSimulator,
} from "./modules/orders/simulator.service.js";

async function bootstrap() {
  assertProductionSecrets();

  const dbOk = await checkDbConnection();
  if (!dbOk) {
    logger.warn(
      "PostgreSQL is not reachable yet at startup. Ensure DATABASE_URL is running and run `npm run db:push && npm run db:seed`."
    );
  } else {
    logger.info("Connected to PostgreSQL successfully.");
  }

  const app = createApp();
  const server = app.listen(env.PORT, "0.0.0.0", () => {
    logger.info(
      {
        port: env.PORT,
        mcpEndpoint: `${env.BASE_URL.replace(/\/$/, "")}/mcp`,
        evalTokenEndpoint: `${env.BASE_URL.replace(/\/$/, "")}/api/eval/token`,
        llmProvider: env.LLM_PROVIDER,
        llmModel: env.LLM_MODEL,
      },
      "Twiggy Genie API & MCP server listening"
    );
  });

  if (dbOk) {
    startOrderSimulator();
  }

  const shutdown = (signal: string) => {
    logger.info({ signal }, "Shutting down gracefully...");
    stopOrderSimulator();
    server.close(async () => {
      await pool.end().catch(() => undefined);
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

bootstrap().catch((err) => {
  logger.error({ err }, "Fatal startup error");
  process.exit(1);
});
