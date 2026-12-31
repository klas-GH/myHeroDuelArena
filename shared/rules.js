(function attachDuelRules(root) {
  "use strict";

  const COLS = 10;
  const ROWS = 4;
  const MIN_COL = 2;
  const MAX_COL = 7;
  const DIRECTIONS = [
    [0, 1], [0, -1], [1, 0], [-1, 0],
    [1, 1], [1, -1], [-1, 1], [-1, -1]
  ];

  function alive(unit) {
    return !!unit && unit.alive !== false && unit.defeated !== true;
  }

  function inBounds(col, row) {
    return col >= 0 && col < COLS && row >= 0 && row < ROWS;
  }

  function terrainAt(map, col, row, legend, types) {
    if (!inBounds(col, row)) return types.boulder;
    const key = map[row][col] || "G";
    return types[legend[key]] || types.grass;
  }

  function footprintCells(unit, pos = unit) {
    const span = unit.footprint > 1 ? unit.footprint : 1;
    const dir = unit.footprintDir || 1;
    return Array.from({ length: span }, (_, index) => ({
      col: pos.col + index * dir,
      row: pos.row
    }));
  }

  function groundTaken(units, col, row, excludeId) {
    return units.some(unit => alive(unit) && unit.id !== excludeId &&
      footprintCells(unit).some(cell => cell.col === col && cell.row === row));
  }

  function canStandAt(unit, col, row, units) {
    if (!inBounds(col, row) || col < MIN_COL || col > MAX_COL) return false;
    for (const cell of footprintCells(unit, { col, row })) {
      if (cell.col < MIN_COL || cell.col > MAX_COL ||
          groundTaken(units, cell.col, cell.row, unit.id)) return false;
    }
    return true;
  }

  function diagonalOpen(fromCol, fromRow, dc, dr, unit, units, map, legend, types) {
    const blockedA = !terrainAt(map, fromCol + dc, fromRow, legend, types).passable ||
      groundTaken(units, fromCol + dc, fromRow, unit.id);
    const blockedB = !terrainAt(map, fromCol, fromRow + dr, legend, types).passable ||
      groundTaken(units, fromCol, fromRow + dr, unit.id);
    return !(blockedA && blockedB);
  }

  function reachableCells(unit, units, map, legend, types) {
    if (!alive(unit)) return [];
    const startKey = `${unit.col},${unit.row}`;
    const best = new Map([[startKey, 0]]);
    const queue = [{ col: unit.col, row: unit.row, cost: 0 }];

    while (queue.length) {
      let bestIndex = 0;
      for (let index = 1; index < queue.length; index++) {
        if (queue[index].cost < queue[bestIndex].cost) bestIndex = index;
      }
      const current = queue.splice(bestIndex, 1)[0];
      const currentKey = `${current.col},${current.row}`;
      if (current.cost > best.get(currentKey)) continue;

      for (const [dc, dr] of DIRECTIONS) {
        const col = current.col + dc;
        const row = current.row + dr;
        if (!canStandAt(unit, col, row, units)) continue;
        const terrain = terrainAt(map, col, row, legend, types);
        if (!terrain.passable) continue;
        if (dc !== 0 && dr !== 0 &&
            !diagonalOpen(current.col, current.row, dc, dr, unit, units, map, legend, types)) continue;

        const cost = current.cost + terrain.cost;
        if (cost > unit.move) continue;
        const key = `${col},${row}`;
        if (cost < (best.has(key) ? best.get(key) : Infinity)) {
          best.set(key, cost);
          queue.push({ col, row, cost });
        }
      }
    }

    return [...best]
      .filter(([key]) => key !== startKey)
      .map(([key, cost]) => {
        const [col, row] = key.split(",").map(Number);
        return { col, row, cost };
      })
      .sort((a, b) => a.col - b.col || a.row - b.row);
  }

  function canMoveTo(unit, col, row, units, map, legend, types) {
    if (!alive(unit) || unit.hasMoved || unit.hasAttacked ||
        !canStandAt(unit, col, row, units) ||
        !terrainAt(map, col, row, legend, types).passable) return false;
    return reachableCells(unit, units, map, legend, types)
      .some(cell => cell.col === col && cell.row === row);
  }

  function distance(a, b) {
    return Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row));
  }

  function isShielded(attackerPos, targetPos, defenderTeam, attackerTeam, units) {
    const forward = attackerTeam === "blue" ? 1 : -1;
    const step = (targetPos.col - attackerPos.col) * forward;
    if (step <= 1) return false;
    const low = Math.max(attackerPos.row - 1, targetPos.row - 1);
    const high = Math.min(attackerPos.row + 1, targetPos.row + 1);
    if (low > high) return false;
    for (let col = attackerPos.col + forward; col !== targetPos.col; col += forward) {
      if (col < 0 || col >= COLS) return false;
      for (let row = low; row <= high; row++) {
        if (!units.some(unit => alive(unit) && unit.team === defenderTeam &&
            footprintCells(unit).some(cell => cell.col === col && cell.row === row))) return false;
      }
    }
    return true;
  }

  function meleeCellAllowed(attacker, from, to, defenderTeam, units) {
    const forward = attacker.team === "blue" ? 1 : -1;
    const step = (to.col - from.col) * forward;
    const reach = Math.min(attacker.range || 0, 1);
    if (step < 0 && distance(from, to) > 1) return false;
    if (step > reach || distance(from, to) > reach) return false;
    return !isShielded(from, to, defenderTeam, attacker.team, units);
  }

  function meleeAllowed(attacker, attackerPos, target, units) {
    if (!attacker.melee) return false;
    const defenderTeam = target.team ||
      (attacker.team === "blue" ? "red" : "blue");
    const from = footprintCells(attacker, attackerPos);
    const to = footprintCells(target);
    return from.some(a => to.some(t => meleeCellAllowed(attacker, a, t, defenderTeam, units)));
  }

  function chargeCapable(unit) {
    return unit.melee && (unit.type === "chevalier" || unit.type === "champion");
  }

  function chargeReachable(unit, units, map, legend, types) {
    const steps = new Map([[`${unit.col},${unit.row}`, 0]]);
    const queue = [{ col: unit.col, row: unit.row }];
    for (let head = 0; head < queue.length; head++) {
      const current = queue[head];
      const distanceFromStart = steps.get(`${current.col},${current.row}`);
      for (const [dc, dr] of DIRECTIONS) {
        const col = current.col + dc;
        const row = current.row + dr;
        const key = `${col},${row}`;
        if (steps.has(key) || !canStandAt(unit, col, row, units) ||
            !terrainAt(map, col, row, legend, types).passable) continue;
        if (dc !== 0 && dr !== 0 &&
            !diagonalOpen(current.col, current.row, dc, dr, unit, units, map, legend, types)) continue;
        steps.set(key, distanceFromStart + 1);
        queue.push({ col, row });
      }
    }
    return steps;
  }

  function canCharge(unit, target, units, map, legend, types) {
    if (!chargeCapable(unit) || !alive(target) || unit.team === target.team) return false;
    if (meleeAllowed(unit, unit, target, units)) return true;
    const reachable = chargeReachable(unit, units, map, legend, types);
    for (const [key, steps] of reachable) {
      if (!steps) continue;
      const [col, row] = key.split(",").map(Number);
      if (meleeAllowed(unit, { col, row }, target, units)) return true;
    }
    return false;
  }

  function strikeKind(attacker, attackerPos, target, units) {
    if (attacker.melee && meleeAllowed(attacker, attackerPos, target, units)) return "melee";
    if (!attacker.melee || attacker.shot) return "ranged";
    return null;
  }

  function canAttack(attacker, target, units, map, legend, types) {
    if (!alive(attacker) || !alive(target) || attacker.team === target.team ||
        attacker.hasMoved || attacker.hasAttacked || !units.includes(target)) return false;
    return !!strikeKind(attacker, attacker, target, units) ||
      canCharge(attacker, target, units, map, legend, types);
  }

  function getUnitBonus(unit, stat) {
    return (unit.effects || []).reduce((total, effect) =>
      effect.stat === stat ? total + effect.amount : total, 0);
  }

  function calculateDamage(attacker, defender, options) {
    const opts = options || {};
    const units = opts.units || [attacker, defender];
    const map = opts.map;
    const legend = opts.legend;
    const types = opts.terrainTypes;
    const attackerPos = opts.attackerPos || attacker;
    const defenderPos = opts.defenderPos || defender;
    const targetAtPosition = Object.assign({}, defender, defenderPos);
    const strike = strikeKind(attacker, attackerPos, targetAtPosition, units);
    const attack = strike === "ranged" && attacker.shot ? attacker.shot.atk : attacker.atk;
    const attackerTerrain = terrainAt(map, attackerPos.col, attackerPos.row, legend, types);
    const defenderTerrain = terrainAt(map, defenderPos.col, defenderPos.row, legend, types);
    const aimBonus = strike === "ranged" ? attackerTerrain.aim : 0;
    const terrainAim = opts.useTerrainAim === false || strike !== "ranged" ? 0 : aimBonus;
    let raw = attack + getUnitBonus(attacker, "atk") + (opts.extraDamage || 0) +
      (opts.aimAssist || 0) + terrainAim -
      Math.floor((defender.def + getUnitBonus(defender, "def") + defenderTerrain.def) / 2);
    if (opts.suddenDeath) raw = Math.round(raw * (opts.suddenDeathMultiplier || 1.5));
    if (opts.variance > 0) {
      raw = Math.round(raw * (1 + (opts.random() * 2 - 1) * opts.variance));
    }
    const baseArmour = Number(defender.armour);
    const armour = Math.min(0.9,
      (Number.isFinite(baseArmour) && baseArmour > 0 ? baseArmour : 0) +
      (defender.braced ? (opts.defenceStandArmour || 0.2) : 0));
    return Math.max(1, Math.round(raw * (1 - armour)));
  }

  root.MyHeroDuelRules = Object.freeze({
    COLS,
    ROWS,
    MIN_COL,
    MAX_COL,
    inBounds,
    terrainAt,
    footprintCells,
    canStandAt,
    reachableCells,
    canMoveTo,
    distance,
    meleeAllowed,
    chargeCapable,
    canCharge,
    strikeKind,
    canAttack,
    calculateDamage
  });
})(globalThis);
