import assert from "node:assert/strict";
import test from "node:test";
import "../shared/rules.js";

const rules = globalThis.MyHeroDuelRules;
const terrainTypes = {
  grass: { cost: 1, def: 0, aim: 0, passable: true },
  boulder: { cost: Infinity, def: 0, aim: 0, passable: false }
};
const terrainLegend = { G: "grass", B: "boulder" };
const clearMap = ["GGGGGGGGGG", "GGGGGGGGGG", "GGGGGGGGGG", "GGGGGGGGGG"];

function fighter(id, team, col, row) {
  return {
    id, team, type: "footman", col, row, footprint: 1, footprintDir: team === "blue" ? 1 : -1,
    move: 2, range: 1, melee: true, atk: 12, def: 6, armour: 0.2,
    hp: 60, alive: true, defeated: false, hasMoved: false, hasAttacked: false
  };
}

test("the shared rules module runs without browser globals and validates match actions", () => {
  assert.ok(rules);
  const blue = fighter("blue-1", "blue", 3, 1);
  const red = fighter("red-1", "red", 4, 1);
  const units = [blue, red];

  assert.equal(rules.canMoveTo(blue, 4, 1, units, clearMap, terrainLegend, terrainTypes), false);
  assert.equal(rules.canAttack(blue, red, units, clearMap, terrainLegend, terrainTypes), true);
  assert.equal(rules.calculateDamage(blue, red, {
    units, map: clearMap, legend: terrainLegend, terrainTypes
  }), 7);
});
