import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-input";
import { makeMcpKey, mcpKeyMadeAt, removeMcpKey } from "@/lib/mcp-key";

export const dynamic = "force-dynamic";
const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });
const noStore = { headers: { "Cache-Control": "no-store" } };

/** The recipe connection for bots: whether it has an access key. */
export async function GET() {
  if (!(await isAdmin())) return unauthorized();
  return NextResponse.json({ madeAt: await mcpKeyMadeAt() }, noStore);
}

/** Make a key (replacing any old one). This is the only time it's shown. */
export async function POST() {
  if (!(await isAdmin())) return unauthorized();
  return NextResponse.json({ key: await makeMcpKey(), madeAt: await mcpKeyMadeAt() }, noStore);
}

/** Turn the connection off. */
export async function DELETE() {
  if (!(await isAdmin())) return unauthorized();
  await removeMcpKey();
  return NextResponse.json({ madeAt: null }, noStore);
}
