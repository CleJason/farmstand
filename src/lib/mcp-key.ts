import crypto from "crypto";
import { prisma } from "@/lib/prisma";

/**
 * The access key for the recipe connection (MCP, /api/mcp). Only its hash is
 * stored, so the key itself is shown once, when the owner makes it. No key =
 * the connection is off.
 */
const HASH = "MCP_KEY_HASH";
const MADE = "MCP_KEY_MADE_AT";

const hash = (key: string) => crypto.createHash("sha256").update(key).digest("hex");

export async function mcpKeyMadeAt(): Promise<string | null> {
  const rows = await prisma.setting.findMany({ where: { key: { in: [HASH, MADE] } } });
  if (!rows.some((r) => r.key === HASH && r.value)) return null;
  return rows.find((r) => r.key === MADE)?.value || "unknown";
}

/** A new key (any older one stops working). */
export async function makeMcpKey(): Promise<string> {
  const key = `fs_${crypto.randomBytes(32).toString("base64url")}`;
  const set = (k: string, value: string) =>
    prisma.setting.upsert({ where: { key: k }, update: { value }, create: { key: k, value } });
  await prisma.$transaction([set(HASH, hash(key)), set(MADE, new Date().toISOString())]);
  return key;
}

export async function removeMcpKey() {
  await prisma.setting.deleteMany({ where: { key: { in: [HASH, MADE] } } });
}

/** Whether a request's "Authorization: Bearer <key>" is the current key. */
export async function mcpKeyOk(header: string | null): Promise<boolean> {
  const key = /^Bearer\s+(\S+)$/i.exec(header ?? "")?.[1];
  if (!key) return false;
  const row = await prisma.setting.findUnique({ where: { key: HASH } });
  if (!row?.value) return false;
  const a = Buffer.from(hash(key));
  const b = Buffer.from(row.value);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
