import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type OpenAI from "openai";
import { env } from "../../config/env.js";

export interface ConnectedMcpSession {
  client: Client;
  tools: OpenAI.Chat.Completions.ChatCompletionTool[];
  callTool: (
    name: string,
    args: Record<string, unknown>
  ) => Promise<{
    rawText: string;
    parsed: Record<string, unknown>;
    isError: boolean;
  }>;
  close: () => Promise<void>;
}

/**
 * Connects Genie to the exact same remote Streamable HTTP `/mcp` server that
 * external AI assistants (Claude Desktop, Cursor, MCP Inspector) use.
 * Uses the authenticated user's Bearer token for 100% per-user isolation & guardrail parity.
 */
export async function connectUserMcpClient(
  bearerToken: string,
  mcpEndpointUrl?: string
): Promise<ConnectedMcpSession> {
  const url = new URL(mcpEndpointUrl ?? `http://127.0.0.1:${env.PORT}/mcp`);
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: {
      headers: {
        Authorization: `Bearer ${bearerToken}`,
      },
    },
  });

  const client = new Client({
    name: "twiggy-genie-web-agent",
    version: "1.0.0",
  });

  await client.connect(transport);

  const listed = await client.listTools();
  const tools: OpenAI.Chat.Completions.ChatCompletionTool[] = listed.tools.map((t) => ({
    type: "function",
    function: {
      name: t.name,
      description: t.description ?? "",
      parameters: (t.inputSchema as Record<string, unknown>) ?? {
        type: "object",
        properties: {},
      },
    },
  }));

  async function callTool(name: string, args: Record<string, unknown>) {
    const res = await client.callTool({ name, arguments: args });
    const contentList = Array.isArray(res.content) ? res.content : [];
    const textPart = contentList.find(
      (c): c is { type: "text"; text: string } =>
        typeof c === "object" && c !== null && "type" in c && c.type === "text" && "text" in c
    );
    const rawText = textPart?.text ?? JSON.stringify(res.structuredContent ?? res);
    let parsed: Record<string, unknown> = {};
    if (res.structuredContent && typeof res.structuredContent === "object") {
      parsed = res.structuredContent as Record<string, unknown>;
    } else {
      try {
        parsed = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        parsed = { text: rawText };
      }
    }
    return {
      rawText,
      parsed,
      isError: Boolean(res.isError) || parsed.ok === false,
    };
  }

  async function close() {
    await client.close();
  }

  return { client, tools, callTool, close };
}
