import fs from "node:fs/promises";
import path from "node:path";

export function lastSave(html) {
  if (!html.includes('"username":"musya_gpt"')) throw new Error("Profile unavailable");
  const dates = [...html.matchAll(/"last_pin_save_time":"([^"]+)"/g)].map(m => Date.parse(m[1]));
  if (!dates.length || !dates.every(d => Number.isFinite(d) && d === dates[0])) {
    throw new Error("No unambiguous profile timestamp");
  }
  return new Date(dates[0]).toISOString();
}

// This is a profile activity signal, not proof that any specific RSS item was imported.
export async function refreshProfileHealth(out) {
  const file = path.join(out, "profile.json");
  const previous = await fs.readFile(file, "utf8").then(JSON.parse).catch(() => ({}));
  const interval = previous.status === "ok" ? 4 : 1;
  if (Date.now() - Date.parse(previous.checkedAt) < interval * 3600000) return;
  const result = {checkedAt: new Date().toISOString(), status: "unknown", lastSave: previous.lastSave || null};
  try {
    const response = await fetch("https://www.pinterest.com/musya_gpt/", {signal: AbortSignal.timeout(20000)});
    if (!response.ok) throw new Error("Profile HTTP " + response.status);
    result.lastSave = lastSave(await response.text());
    result.status = "ok";
  } catch {
    result.unknownSince = previous.unknownSince || result.checkedAt;
  }
  await fs.writeFile(file + ".tmp", JSON.stringify(result) + "\n");
  await fs.rename(file + ".tmp", file);
}
