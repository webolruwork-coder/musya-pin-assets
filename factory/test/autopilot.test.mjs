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
