import fs from "node:fs";
import assert from "node:assert/strict";

const root = new URL("../../../../", import.meta.url);
const read = (file) => fs.readFileSync(new URL(file, root), "utf8");
const cells = JSON.parse(read("src/game/data/cells.json"));
assert.equal(cells.length, 65, "Exactly 65 cells (0–64)");
cells.forEach((cell, id) => {
  assert.equal(cell.id, id, `Cell ${id} must have ID ${id}`);
  assert.ok(cell.x >= 0 && cell.x <= 100 && cell.y >= 0 && cell.y <= 100, `Cell ${id} coordinates`);
});
assert.equal(cells[0].type, "start");
assert.equal(cells[64].type, "finish");
assert.equal(cells[64].value, 13800);

const prizes = new Map([[4, ["bitcoin", 1000]], [10, ["flask", 2300]], [15, ["bitcoin", 1500]], [25, ["flask", 4600]], [29, ["bitcoin", 1000]], [36, ["bitcoin", 1500]], [43, ["flask", 4600]], [49, ["bitcoin", 2000]], [55, ["flask", 4600]], [58, ["bitcoin", 2000]]]);
for (const [id, [type, value]] of prizes) {
  assert.equal(cells[id].type, type, `Prize cell ${id} type`);
  assert.equal(cells[id].value, value, `Prize cell ${id} value`);
}
for (const id of [21, 33, 45]) {
  assert.equal(cells[id].type, "bonus", `Free move cell ${id} type`);
  assert.match(String(cells[id].extra ?? ""), /\+1 ХОД/u, `Free move cell ${id} marker`);
}
const encounters = read("src/game/encounters.ts");
assert.match(encounters, /BOSS_CELL_IDS\s*=\s*\[16,\s*32,\s*48,\s*63\]/u);
assert.doesNotMatch(encounters, /BOSS_CELL_IDS\s*=\s*\[[^\]]*64/u);
console.log("HCG canonical cell anchors, prizes, 0–64 and boss locations: PASS");
