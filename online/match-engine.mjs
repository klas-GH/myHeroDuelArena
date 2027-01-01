import "../shared/rules.js";

const rules = globalThis.MyHeroDuelRules;

const TERRAIN_TYPES = {
  grass: { id: "grass", cost: 1, def: 0, aim: 0, sight: false, passable: true },
  forest: { id: "forest", cost: 1, def: 2, aim: 0, sight: true, passable: true },
  rock: { id: "rock", cost: 2, def: 1, aim: 0, sight: false, passable: true },
  highground: { id: "highground", cost: 1, def: 0, aim: 1, sight: false, passable: true },
  boulder: { id: "boulder", cost: Infinity, def: 0, aim: 0, sight: true, passable: false }
};

const TERRAIN_LEGEND = { G: "grass", F: "forest", R: "rock", H: "highground", B: "boulder" };

export const MATCH_MAP = [
  "BFGGHHGGFB",
  "GGFFFFFFGG",
  "GRGGHHGGRG",
  "GGFGGGGFGG"
];

const UNIT_STATS = {
  archer: { hp: 40, atk: 14, def: 4, move: 2, range: 3, melee: false, armour: 0.15, shot: { atk: 14 } },
  footman: { hp: 60, atk: 12, def: 6, move: 2, range: 1, melee: true, armour: 0.20 },
  ballista: { hp: 54, atk: 18, def: 3, move: 1, range: 4, melee: false, armour: 0.12, shot: { atk: 18 } },
  chevalier: { hp: 55, atk: 16, def: 5, move: 3, range: 1, melee: true, armour: 0.25 },
  champion: { hp: 90, atk: 20, def: 8, move: 2, range: 1, melee: true, armour: 0.30, shot: { atk: 16 } }
};

const BLUE_FORMATION = [
  { type: "champion", col: 2, row: 3 },
  { type: "archer", col: 2, row: 2 },
  { type: "ballista", col: 2, row: 1 },
  { type: "archer", col: 2, row: 0 },
  { type: "footman", col: 3, row: 3 },
  { type: "footman", col: 3, row: 1 },
  { type: "chevalier", col: 3, row: 0 }
];

function createUnit(team, slot, index, matchId) {
  const stats = UNIT_STATS[slot.type];
  const col = team === "blue" ? slot.col : 9 - slot.col;
  return {
    id: `${matchId}-${team}-${index}`,
    team,
    type: slot.type,
    name: slot.type.charAt(0).toUpperCase() + slot.type.slice(1),
    hp: stats.hp,
    maxHp: stats.hp,
    atk: stats.atk,
    def: stats.def,
    armour: stats.armour,
    move: stats.move,
    range: stats.range,
    melee: stats.melee,
    shot: stats.shot ? { atk: stats.shot.atk } : null,
    footprint: slot.type === "champion" ? 2 : 1,
    footprintDir: team === "blue" ? 1 : -1,
    col,
    row: slot.row,
    alive: true,
    defeated: false,
    hasMoved: false,
    hasAttacked: false,
    braced: false,
    effects: []
  };
}

function seedRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (Math.imul(value ^ (value >>> 16), 0x45d9f3b) + 0x1b9e7e64) >>> 0;
    value = (Math.imul(value ^ (value >>> 16), 0x45d9f3b) + 0x1b9e7e64) >>> 0;
    value ^= value >>> 16;
    return (value >>> 0) / 4294967296;
  };
}

export function createMatchState(matchId, seed, leftId, rightId) {
  const units = [
    ...BLUE_FORMATION.map((slot, index) => createUnit("blue", slot, index, matchId)),
    ...BLUE_FORMATION.map((slot, index) => createUnit("red", slot, index, matchId))
  ];
  return {
    id: matchId,
    leftId,
    rightId,
    status: "active",
    turn: "blue",
    round: 1,
    clash: 1,
    blueWins: 0,
    redWins: 0,
    seed,
    randomState: seed,
    units,
    winnerId: null,
    log: ["The server-authoritative clash begins."]
  };
}

function liveUnits(state) {
  return state.units.filter(unit => unit.alive && !unit.defeated && unit.hp > 0);
}

function aliveTeam(state, team) {
  return liveUnits(state).filter(unit => unit.team === team);
}

function teamHasReadyFighter(state, team) {
  return aliveTeam(state, team).some(unit => !unit.hasMoved && !unit.hasAttacked);
}

function resetRound(state) {
  state.round += 1;
  state.turn = "blue";
  for (const unit of liveUnits(state)) {
    unit.hasMoved = false;
    unit.hasAttacked = false;
    unit.braced = false;
  }
  state.log.push(`Round ${state.round} begins.`);
}

function random(state) {
  const random = seedRandom(state.randomState + state.round * 1000 + state.clash * 100);
  const value = random();
  state.randomState = (state.randomState + 1) >>> 0;
  return value;
}

function resetClash(state) {
  state.clash += 1;
  state.round = 1;
  state.turn = "blue";
  state.units = [
    ...BLUE_FORMATION.map((slot, index) => createUnit("blue", slot, index, state.id)),
    ...BLUE_FORMATION.map((slot, index) => createUnit("red", slot, index, state.id))
  ];
  state.log.push(`Clash ${state.clash} begins.`);
}

function finishMatch(state, winnerTeam, reason) {
  state.status = "finished";
  state.winnerTeam = winnerTeam;
  state.winnerId = winnerTeam === "blue" ? state.leftId : state.rightId;
  state.finishReason = reason;
  state.log.push(reason);
}

function checkClashResult(state) {
  const blueAlive = aliveTeam(state, "blue").length;
  const redAlive = aliveTeam(state, "red").length;
  if (blueAlive > 0 && redAlive > 0) return null;
  if (blueAlive === 0 && redAlive === 0) {
    const winnerTeam = random(state) < 0.5 ? "blue" : "red";
    return winnerTeam;
  }
  return blueAlive > 0 ? "blue" : "red";
}

function completeClash(state) {
  const winnerTeam = checkClashResult(state);
  if (!winnerTeam) return false;
  if (winnerTeam === "blue") state.blueWins += 1;
  else state.redWins += 1;
  state.log.push(`${winnerTeam === "blue" ? "Azure" : "Crimson"} wins clash ${state.clash}.`);

  if (state.blueWins >= 2 || state.redWins >= 2) {
    finishMatch(state, state.blueWins >= 2 ? "blue" : "red", "Two clashes won.");
  } else {
    resetClash(state);
  }
  return true;
}

export function publicMatchState(state) {
  if (!state) return null;
  return {
    id: state.id,
    map: MATCH_MAP,
    terrainLegend: TERRAIN_LEGEND,
    terrainTypes: TERRAIN_TYPES,
    status: state.status,
    turn: state.turn,
    round: state.round,
    clash: state.clash,
    blueWins: state.blueWins,
    redWins: state.redWins,
    winnerId: state.winnerId,
    winnerTeam: state.winnerTeam || null,
    finishReason: state.finishReason || null,
    units: state.units.map(unit => ({
      id: unit.id, team: unit.team, type: unit.type, name: unit.name,
      hp: unit.hp, maxHp: unit.maxHp, atk: unit.atk, def: unit.def,
      armour: unit.armour, move: unit.move, range: unit.range, melee: unit.melee,
      shot: unit.shot, footprint: unit.footprint, footprintDir: unit.footprintDir,
      braced: unit.braced, col: unit.col, row: unit.row,
      alive: unit.alive && !unit.defeated, hasMoved: unit.hasMoved,
      hasAttacked: unit.hasAttacked
    })),
    log: state.log.slice(-12)
  };
}

export function applyMatchAction(state, playerTeam, action) {
  if (!state || state.status !== "active") return { ok: false, error: "This match is not active." };
  if (state.turn !== playerTeam) return { ok: false, error: "It is not your turn." };

  const units = liveUnits(state).filter(unit => unit.team === playerTeam);
  if (!units.length) return { ok: false, error: "No fighters remain." };

  if (!action || typeof action !== "object") return { ok: false, error: "An action is required." };
  if (action.type === "move") {
    const unit = units.find(candidate => candidate.id === action.unitId);
    if (!unit) return { ok: false, error: "Unknown fighter." };
    if (!rules.canMoveTo(unit, Number(action.col), Number(action.row), state.units,
      MATCH_MAP, TERRAIN_LEGEND, TERRAIN_TYPES)) {
      return { ok: false, error: "That move is not legal." };
    }
    unit.col = Number(action.col);
    unit.row = Number(action.row);
    unit.hasMoved = true;
    unit.hasAttacked = true;
  } else if (action.type === "attack") {
    const unit = units.find(candidate => candidate.id === action.unitId);
    const target = liveUnits(state).find(candidate => candidate.id === action.targetId);
    if (!unit || !target) return { ok: false, error: "Unknown fighter or target." };
    if (!rules.canAttack(unit, target, state.units, MATCH_MAP, TERRAIN_LEGEND, TERRAIN_TYPES)) {
      return { ok: false, error: "That attack is not legal." };
    }
    let damage = rules.calculateDamage(unit, target, {
      units: state.units,
      map: MATCH_MAP,
      legend: TERRAIN_LEGEND,
      terrainTypes: TERRAIN_TYPES,
      random: () => random(state)
    });
    const bonus = 1 + Math.floor(random(state) * 6);
    if (random(state) < 0.05) damage *= 2;
    damage += bonus;
    damage = Math.max(1, Math.round(damage));
    target.hp -= damage;
    unit.hasAttacked = true;
    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      target.defeated = true;
    }
  } else if (action.type === "brace") {
    const unit = units.find(candidate => candidate.id === action.unitId);
    if (!unit || unit.hasMoved || unit.hasAttacked) {
      return { ok: false, error: "This fighter cannot brace." };
    }
    unit.braced = true;
    unit.hasMoved = true;
    unit.hasAttacked = true;
  } else {
    return { ok: false, error: "Unsupported action." };
  }

  state.log.push(`${action.type} submitted by ${playerTeam}.`);
  if (completeClash(state)) return { ok: true, finished: state.status === "finished", state };

  const otherTeam = playerTeam === "blue" ? "red" : "blue";
  const currentHasReady = teamHasReadyFighter(state, playerTeam);
  const otherHasReady = teamHasReadyFighter(state, otherTeam);
  if (!currentHasReady && !otherHasReady) {
    resetRound(state);
  } else {
    state.turn = otherHasReady ? otherTeam : playerTeam;
  }

  if (state.round > 30) {
    const blueHp = aliveTeam(state, "blue").reduce((total, unit) => total + unit.hp, 0);
    const redHp = aliveTeam(state, "red").reduce((total, unit) => total + unit.hp, 0);
    const winnerTeam = blueHp === redHp
      ? (random(state) < 0.5 ? "blue" : "red")
      : (blueHp > redHp ? "blue" : "red");
    finishMatch(state, winnerTeam, "The 30-round clash limit was reached.");
  }
  return { ok: true, finished: state.status === "finished", state };
}

export function applyCpuTurn(state, cpuTeam) {
  if (!state || state.status !== "active" || state.turn !== cpuTeam) return { ok: false, error: "No CPU turn." };
  const units = liveUnits(state).filter(unit => unit.team === cpuTeam);
  for (const unit of units) {
    if (unit.hasMoved || unit.hasAttacked) continue;
    const enemies = liveUnits(state).filter(candidate => candidate.team !== cpuTeam);
    const target = enemies.find(candidate => rules.canAttack(unit, candidate, state.units,
      MATCH_MAP, TERRAIN_LEGEND, TERRAIN_TYPES));
    if (target) {
      return applyMatchAction(state, cpuTeam, { type: "attack", unitId: unit.id, targetId: target.id });
    }
  }
  const mover = units.find(unit => !unit.hasMoved && !unit.hasAttacked);
  if (mover) {
    const enemies = liveUnits(state).filter(candidate => candidate.team !== cpuTeam);
    const target = enemies[0];
    if (target) {
      const forward = cpuTeam === "blue" ? 1 : -1;
      const candidates = rules.reachableCells(mover, state.units, MATCH_MAP,
        TERRAIN_LEGEND, TERRAIN_TYPES)
        .sort((a, b) => {
          const da = Math.abs(a.col - target.col) + Math.abs(a.row - target.row);
          const db = Math.abs(b.col - target.col) + Math.abs(b.row - target.row);
          return da - db || (cpuTeam === "blue" ? b.col - a.col : a.col - b.col);
        });
      if (candidates.length) {
        const destination = candidates[0];
        return applyMatchAction(state, cpuTeam, {
          type: "move", unitId: mover.id, col: destination.col, row: destination.row
        });
      }
    }
  }
  const bracer = units.find(unit => !unit.hasMoved && !unit.hasAttacked);
  if (bracer) return applyMatchAction(state, cpuTeam, { type: "brace", unitId: bracer.id });
  state.turn = cpuTeam === "blue" ? "red" : "blue";
  return { ok: true, state };
}
