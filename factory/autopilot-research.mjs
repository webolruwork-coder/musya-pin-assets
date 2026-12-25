import { fingerprintReference } from "./cli.mjs";

export function candidatesFromResults(results) {
  const byImage = new Map();
  for (const item of results) {
    if (item.type !== "pin" || !/^[\w-]+$/.test(item.id) || item.is_promoted || item.promoted_is_removable) continue;
    const image = item.images?.["474x"]?.url || item.images?.["236x"]?.url;
    if (!image?.startsWith("https://i.pinimg.com/")) continue;
    const key = new URL(image).pathname.split("/").pop().split(".")[0];
    if (!key || byImage.has(key)) continue;
    byImage.set(key, {
      title: String(item.title || item.description || "").slice(0, 120),
      url: `https://www.pinterest.com/pin/${item.id}/`, image_url: image,
      search_rank: byImage.size + 1, public_saves: null, image_key: key,
    });
  }
  return [...byImage.values()];
}

export async function searchPinterest(query, config) {
  try {
    return await searchOnce(query, config);
  } catch (error) {
    // Respect rate limits. The next scheduled run will resume the same slot.
    if (error.name !== "TimeoutError" && !error.message.startsWith("Pinterest HTTP 5")) throw error;
    await new Promise(resolve => setTimeout(resolve, 30000));
    return searchOnce(query, config);
  }
}

async function searchOnce(query, config) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({headless: true});
  try {
    const page = await browser.newPage();
    const timeout = (config.search.timeout_seconds || 90) * 1000;
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url().includes("/resource/BaseSearchResource/"), { timeout }),
      page.goto("https://www.pinterest.com/search/pins/?q=" + encodeURIComponent(query), { waitUntil: "domcontentloaded", timeout }),
    ]);
    if (!response.ok()) throw new Error("Pinterest HTTP " + response.status());
    const results = (await response.json()).resource_response?.data?.results || [];
    const candidates = candidatesFromResults(results).slice(0, config.search.result_limit);
    if (candidates.length < config.search.min_posts_analyzed) throw new Error("Insufficient organic Pinterest results");
    return { source: "Pinterest public global search", query, captured_at: new Date().toISOString(), candidates };
  } finally {
    await browser.close();
  }
}

export async function referenceImages(report, used, count) {
  const references = [];
  for (const item of report.candidates) {
    if (used.has(item.image_key) || used.has(fingerprintReference(item.url))) continue;
    const response = await fetch(item.image_url, { redirect: "error", signal: AbortSignal.timeout(15000) }).catch(() => null);
    if (!response?.ok) continue;
    const mime = response.headers.get("content-type")?.split(";")[0];
    if (!["image/jpeg","image/png","image/webp"].includes(mime)) continue;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length < 1024 || bytes.length > 3000000) continue;
    references.push({ item, data: `data:${mime};base64,${bytes.toString("base64")}` });
    if (references.length === count) return references;
  }
  throw new Error("Not enough unused Pinterest images for review");
}

// Fallbacks transfer composition or materials, never the subject of a different board.
export function cachedReport(reports, manifest, config, used, now = Date.now()) {
  const related = {
    "3D и материалы": ["avant garde beauty photography editorial", "AI product photography prompt"],
    "Сюрреализм": ["AI product photography prompt", "high fashion flash photography campaign"],
    "Beauty": ["avant garde beauty photography editorial"],
    "Портрет": ["avant garde beauty photography editorial", "high fashion flash photography campaign"],
    "Мода": ["high fashion flash photography campaign"],
    "Предметная фотосессия": ["AI product photography prompt"],
  };
  const queries = [manifest.search.query, ...(related[manifest.production.pillar] || [])];
  for (const query of queries) {
    if (query !== manifest.search.query && !config.search.query_pool.includes(query)) continue;
    for (const report of reports) {
      const age = now - Date.parse(report.captured_at);
      if (report.source !== "Pinterest public global search" || report.query !== query ||
          !Number.isFinite(age) || age < 0 || age > 7 * 86400000 ||
          report.candidates.length < config.search.min_posts_analyzed) continue;
      const available = report.candidates.filter(c => !used.has(c.image_key) && !used.has(fingerprintReference(c.url)));
      if (available.length >= config.search.min_reference_images_reviewed) return report;
    }
  }
  return null;
}
