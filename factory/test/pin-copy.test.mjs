import test from "node:test";
import assert from "node:assert/strict";
import { pinCopy } from "../pin-copy.mjs";
import { buildRssItem } from "../build-rss-feeds.mjs";
import { buildCsvRow, buildPinterestApiPinPayload } from "../publish-pinterest.mjs";
import { loadManifest, readJson } from "../cli.mjs";

test("site captions keep model, domain and destination across Pinterest formats", async () => {
  const config = await readJson("factory/config.json");
  const m = await loadManifest("2026-12-23-slot-02-avant-garde-fashion-prompt");
  const rss = buildRssItem({ manifest: m, config });
  const csv = buildCsvRow(m, config);
  const api = buildPinterestApiPinPayload(m, config, "test");
  assert.equal(rss.title, "Flux 1.1 Pro prompt: Fashion-портрет в капюшоне из белой органзы / musya.app");
  assert.match(rss.description, /органзы.*Flux 1\.1 Pro.*musya\.app\.$/u);
  assert.deepEqual([csv[0], csv[4], csv[5]], [rss.title, rss.description, rss.link]);
  assert.deepEqual([api.title, api.description, api.link], [rss.title, rss.description, m.publishing.target_url]);
  assert.equal(api.alt_text, m.content.title_ru);
  for (const description_ru of ["", "В тгк @musya_gpt", "a".repeat(500)]) {
    assert.throws(() => pinCopy({ ...m.content, description_ru }));
  }
});
