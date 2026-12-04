import { NextResponse } from "next/server";
import { mcpKeyOk } from "@/lib/mcp-key";
import { callTool, LABEL_WARNING, toolList } from "@/lib/mcp-tools";

export const dynamic = "force-dynamic";

/**
 * The recipe connection: an MCP server (Streamable HTTP, no sessions) that
 * lets the owner's own bots look up recipes and ingredients for labels. Needs
 * the access key from Admin → Settings as "Authorization: Bearer <key>".
 */
const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const MAX_BODY = 64 * 1024;
const noStore = { "Cache-Control": "no-store" };

const unauthorized = () =>
  NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { ...noStore, "WWW-Authenticate": "Bearer" } });
const rpcError = (id: unknown, code: number, message: string, status = 200) =>
  NextResponse.json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, { status, headers: noStore });

export async function POST(req: Request) {
  if (!(await mcpKeyOk(req.headers.get("authorization")))) return unauthorized();
  // Bots don't send an Origin; a web page would, and has no business here
  if (req.headers.get("origin")) return NextResponse.json({ error: "Not from a web page" }, { status: 403, headers: noStore });

  const raw = await req.text();
  if (raw.length > MAX_BODY) return rpcError(null, -32600, "Request too large", 413);
  let msg: { jsonrpc?: string; id?: unknown; method?: unknown; params?: Record<string, unknown> };
  try {
    msg = JSON.parse(raw);
  } catch {
    return rpcError(null, -32700, "Not valid JSON", 400);
  }
  if (!msg || typeof msg !== "object" || Array.isArray(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError(null, -32600, "Send one JSON-RPC 2.0 message", 400);
  }
  // Notifications (no id) get no answer
  if (msg.id === undefined) return new NextResponse(null, { status: 202, headers: noStore });

  const ok = (result: unknown) => NextResponse.json({ jsonrpc: "2.0", id: msg.id, result }, { headers: noStore });
  switch (msg.method) {
    case "initialize": {
      const asked = String(msg.params?.protocolVersion ?? "");
      return ok({
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: "farmstand-recipes", title: "Shop recipes", version: "1.0.0" },
        instructions: `Read-only recipes and ingredients, for making labels. ${LABEL_WARNING}`,
      });
    }
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: toolList() });
    case "tools/call": {
      const result = await callTool(String(msg.params?.name ?? ""), msg.params?.arguments);
      return result ? ok(result) : rpcError(msg.id, -32602, "Unknown tool");
    }
    default:
      return rpcError(msg.id, -32601, "Method not found");
  }
}

// No server-sent streams or sessions here
const notAllowed = async (req: Request) =>
  (await mcpKeyOk(req.headers.get("authorization")))
    ? new NextResponse(null, { status: 405, headers: { ...noStore, Allow: "POST" } })
    : unauthorized();
export const GET = notAllowed;
export const DELETE = notAllowed;
