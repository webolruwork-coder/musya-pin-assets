import test from "node:test";
import assert from "node:assert/strict";
import { pendingDates } from "../server-autopilot.mjs";
import { candidatesFromResults, referenceImages } from "../autopilot-research.mjs";
import { fingerprintReference } from "../cli.mjs";

test("partial day stays pending even if the next day is full", () => {
  const runs = ["29","30","31"].flatMap(day => [1,2,3].map(slot => ({
    id: `2026-12-${day}-slot-0${slot}-test`, status: day === "30" && slot === 2 ? "research_ready" : "hosted",
  })));
  assert.deepEqual(pendingDates(runs, "2026-12-28", 3, 5, 2), ["2026-12-30", "2027-01-01"]);
  runs[4].status = "hosted";
  assert.deepEqual(pendingDates(runs, "2026-12-28", 3, 3, 2), []);
});

test("reference selection rejects duplicates and cannot invent missing pins", async () => {
  const item = {type:"pin", id:"e1_123", images:{"474x":{url:"https://i.pinimg.com/474x/a.jpg"}}};
  const candidates = candidatesFromResults([item, {...item,id:"e1_456"}, {...item,type:"ad"}, {type:"pin",id:""}]);
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].public_saves, null);
  await assert.rejects(referenceImages({candidates}, new Set([fingerprintReference(candidates[0].url)]), 3), /Not enough/);
});

import { lastSave } from "../profile-health.mjs";

test("unavailable profile is not reported as a successful import", () => {
  const data = '{"username":"musya_gpt","last_pin_save_time":"Fri, 25 Dec 2026 06:16:50 +0000"}';
  assert.equal(lastSave(data + data), "2026-12-25T06:16:50.000Z");
  assert.throws(() => lastSave("Too Many Requests"));
  assert.throws(() => lastSave(data.replace("musya_gpt","other")));
});

import { cachedReport } from "../autopilot-research.mjs";
test("cached research preserves the actual query and rejects stale or exhausted reports", () => {
  const now = Date.parse("2026-12-25");
  const query = "AI product photography prompt";
  const report = {source:"Pinterest public global search", query, captured_at:"2026-12-24",
    candidates:Array.from({length:9}, (_,i) => ({image_key:String(i),url:"https://www.pinterest.com/pin/"+i+"/"}))};
  const manifest = {search:{query:"surreal scale editorial photography prompt"},production:{pillar:"Сюрреализм"}};
  const config = {search:{query_pool:[query],min_posts_analyzed:9,min_reference_images_reviewed:3}};
  assert.equal(cachedReport([report],manifest,config,new Set(),now),report);
  assert.equal(cachedReport([report],manifest,config,new Set(),now+8*86400000),null);
  assert.equal(cachedReport([report],manifest,config,new Set("0123456"),now),null);
});

import { productionSlots, readJson } from "../cli.mjs";
test("ten daily pins preserve existing slugs and release times across the year boundary", async () => {
  const config = await readJson(new URL("../config.json", import.meta.url));
  const state = await readJson(new URL("../state.json", import.meta.url));
  assert.equal(productionSlots(config, "2026-12-28").length, 3);
  for (const day of ["2026-12-29","2026-12-30","2026-12-31","2027-01-01","2027-01-02"]) {
    const slots = productionSlots(config, day);
    assert.equal(slots.length,10);
    assert.equal(new Set(slots.map(s=>s.time)).size,10);
    assert.equal(new Set(slots.map(s=>s.query)).size,10);
    for (const slot of slots.slice(0,3)) {
      const run = state.runs.find(r=>r.id.startsWith(day+"-slot-0"+slot.index+"-"));
      const m = await readJson(new URL("../../"+run.manifest,import.meta.url));
      assert.equal(slot.query,m.search.query);
      assert.equal(slot.planned_at_local,m.production.planned_at_local);
    }
  }
});
