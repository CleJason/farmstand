"use client";

import { useEffect, useState } from "react";

/** Admin → Settings: the access key that lets the owner's bots look up recipes (MCP). */
export default function McpSettings() {
  const [madeAt, setMadeAt] = useState<string | null | undefined>(undefined);
  const [key, setKey] = useState("");
  const [address, setAddress] = useState("/api/mcp");
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetch("/api/settings/mcp")
      .then((r) => (r.ok ? r.json() : { madeAt: null }))
      .then((d) => {
        setMadeAt(d.madeAt);
        setAddress(`${window.location.origin}/api/mcp`);
      })
      .catch(() => setMadeAt(null));
  }, []);

  const change = async (method: "POST" | "DELETE") => {
    if (madeAt) {
      const ask =
        method === "POST"
          ? "Make a new key? The old one stops working right away."
          : "Turn off the recipe connection? Bots using the key lose access right away.";
      if (!confirm(ask)) return;
    }
    setMessage("");
    const res = await fetch("/api/settings/mcp", { method });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) return setMessage(d.error || "Couldn't change that");
    setMadeAt(d.madeAt);
    setKey(d.key ?? "");
  };

  const copy = (text: string) =>
    navigator.clipboard
      .writeText(text)
      .then(() => setMessage("Copied."))
      .catch(() => setMessage("Couldn't copy. Select it and copy by hand."));

  if (madeAt === undefined) return <p className="text-xs text-stone-400">Loading…</p>;
  return (
    <div className="space-y-3 text-sm text-stone-700">
      <div>
        <span className="block text-xs font-medium text-stone-600 mb-1">Address</span>
        <code className="block break-all bg-stone-50 border border-stone-200 rounded-lg px-3 py-2 text-xs">{address}</code>
      </div>
      {key && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-2">
          <p className="text-xs text-amber-800">
            Copy this key now. It won&apos;t be shown again. Anyone who has it can read your recipes.
          </p>
          <code className="block break-all text-xs">{key}</code>
          <button onClick={() => copy(key)} className="text-xs font-semibold text-amber-700 hover:underline">
            Copy key
          </button>
        </div>
      )}
      <p className="text-xs text-stone-500">
        {madeAt
          ? `On.${madeAt !== "unknown" ? ` Key made ${new Date(madeAt).toLocaleDateString()}.` : ""}`
          : "Off. Make a key to turn it on."}{" "}
        Bots send it as <code>Authorization: Bearer &lt;key&gt;</code>.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => change("POST")}
          className="bg-amber-600 hover:bg-amber-700 text-white font-semibold text-sm px-4 py-2 rounded-lg"
        >
          {madeAt ? "Make a new key" : "Make a key"}
        </button>
        {madeAt && (
          <button onClick={() => change("DELETE")} className="text-xs text-stone-500 hover:text-red-600">
            Turn off
          </button>
        )}
        {message && <span className="text-xs text-stone-500">{message}</span>}
      </div>
    </div>
  );
}
