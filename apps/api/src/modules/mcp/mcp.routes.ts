import { Router } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { requireAuth } from "../../middleware/auth.js";
import { logger } from "../../config/logger.js";
import { createTwiggyMcpServer } from "./mcp.server.js";

export const mcpRouter = Router();

/**
 * Remote MCP Streamable HTTP endpoint mounted at /mcp.
 * Stateless transport mode: each request verifies its own Bearer token and runs
 * an isolated McpServer scoped strictly to that user.
 */
mcpRouter.post("/mcp", requireAuth(), async (req, res) => {
  const user = req.user!;
  const server = createTwiggyMcpServer(user);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  res.on("close", () => {
    void transport.close();
    void server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    logger.error({ err, userId: user.id }, "MCP Streamable HTTP error");
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal MCP server error" },
        id: null,
      });
    }
  }
});

// Explicit JSON-RPC responses for unsupported GET/DELETE in stateless mode
mcpRouter.get("/mcp", requireAuth(), (_req, res) => {
  res.status(405).json({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Method not allowed. Use POST /mcp for Streamable HTTP requests." },
    id: null,
  });
});

mcpRouter.delete("/mcp", requireAuth(), (_req, res) => {
  res.status(405).json({
    jsonrpc: "2.0",
    error: { code: -32000, message: "Method not allowed in stateless MCP mode." },
    id: null,
  });
});
