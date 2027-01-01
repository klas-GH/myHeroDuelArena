import test from "node:test";
import assert from "node:assert/strict";
import onlineWorker, { TournamentRegistry } from "./worker.mjs";

class MemoryStorage {
  constructor() {
    this.values = new Map();
    this.alarmAt = null;
  }

  async get(key) {
    return structuredClone(this.values.get(key));
  }

  async put(key, value) {
    this.values.set(key, structuredClone(value));
  }

  async setAlarm(timestamp) {
    this.alarmAt = timestamp;
  }

  async deleteAlarm() {
    this.alarmAt = null;
  }

  async transaction(callback) {
    const snapshot = new Map([...this.values].map(([key, value]) => [key, structuredClone(value)]));
    const transaction = {
      get: async key => structuredClone(snapshot.get(key)),
      put: async (key, value) => snapshot.set(key, structuredClone(value))
    };
    const result = await callback(transaction);
    this.values = snapshot;
    return result;
  }
}

function createRegistry() {
  const storage = new MemoryStorage();
  return { storage, registry: new TournamentRegistry({ storage }) };
}

function request(path, method = "GET", body) {
  return new Request(`https://service.test${path}`, {
    method,
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
}

function token(number) {
  return number.toString(16).padStart(64, "0");
}

async function join(registry, number, name = `Player ${number}`) {
  const response = await registry.fetch(request("/api/tournament/join", "POST", {
    name,
    joinToken: token(number)
  }));
  return { response, body: await response.json() };
}

test("the first join creates global tournament ID 1 and exposes no bearer tokens", async () => {
  const { registry, storage } = createRegistry();
  const { response, body } = await join(registry, 1, "  Azure   Captain ");

  assert.equal(response.status, 200);
  assert.equal(body.tournament.id, 1);
  assert.equal(body.tournament.status, "waiting");
  assert.equal(body.tournament.humanCount, 1);
  assert.equal(body.tournament.players[0].name, "Azure Captain");
  assert.equal(JSON.stringify(body).includes(token(1)), false);
  assert.ok(storage.alarmAt > Date.now());
});

test("a full lobby closes registration and seeds four opening matches", async () => {
  const { registry, storage } = createRegistry();
  for (let player = 1; player <= 8; player++) {
    const { response, body } = await join(registry, player);
    assert.equal(response.status, 200);
    if (player === 8) {
      assert.equal(body.tournament.status, "ready");
      assert.equal(body.tournament.humanCount, 8);
      assert.equal(body.tournament.cpuCount, 0);
      assert.equal(body.tournament.openingMatches.length, 4);
    }
  }
  assert.equal(storage.alarmAt, null);

  const { response, body } = await join(registry, 9);
  assert.equal(response.status, 409);
  assert.equal(body.error, "The current tournament lobby is closed.");
});

test("the same token rejoins its existing seat after registration closes", async () => {
  const { registry } = createRegistry();
  const original = await join(registry, 1);
  for (let player = 2; player <= 8; player++) await join(registry, player);

  const rejoin = await join(registry, 1, "A Different Name");
  assert.equal(rejoin.response.status, 200);
  assert.equal(rejoin.body.rejoined, true);
  assert.equal(rejoin.body.playerId, original.body.playerId);
  assert.equal(rejoin.body.tournament.players[0].name, "Player 1");
});

test("the 10-minute alarm fills unclaimed seats with CPU entrants", async () => {
  const { registry, storage } = createRegistry();
  await join(registry, 1);
  const tournament = await storage.get("current-tournament");
  tournament.lobbyClosesAt = Date.now() - 1;
  await storage.put("current-tournament", tournament);

  await registry.alarm();
  const response = await registry.fetch(request("/api/tournament"));
  const body = await response.json();

  assert.equal(body.tournament.status, "ready");
  assert.equal(body.tournament.humanCount, 1);
  assert.equal(body.tournament.cpuCount, 7);
  assert.equal(body.tournament.players.length, 8);
  assert.equal(body.tournament.openingMatches.length, 4);
});

test("malformed requests and invalid player names are rejected", async () => {
  const { registry } = createRegistry();
  const badJson = await registry.fetch(new Request("https://service.test/api/tournament/join", {
    method: "POST",
    body: "{"
  }));
  assert.equal(badJson.status, 400);

  for (const name of ["A", "A".repeat(21), "<script>alert(1)</script>"]) {
    const { response } = await join(registry, 1, name);
    assert.equal(response.status, 400);
  }
});

test("only one shared lobby exists at a time", async () => {
  const { registry } = createRegistry();
  await join(registry, 1);
  const current = await registry.fetch(request("/api/tournament"));
  const body = await current.json();

  assert.equal(body.tournament.id, 1);
  assert.equal(body.tournament.players.length, 1);
  assert.equal(body.tournament.status, "waiting");
});

test("the public Worker applies exact-origin CORS allowlisting", async () => {
  const { registry } = createRegistry();
  const env = {
    ALLOWED_ORIGINS: "https://klas-gh.github.io,http://localhost:8080",
    TOURNAMENTS: {
      idFromName: name => name,
      get: () => registry
    }
  };
  const allowed = await onlineWorker.fetch(new Request("https://service.test/api/tournament", {
    headers: { origin: "https://klas-gh.github.io" }
  }), env);
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get("access-control-allow-origin"), "https://klas-gh.github.io");

  const rejected = await onlineWorker.fetch(new Request("https://service.test/api/tournament", {
    headers: { origin: "https://attacker.example" }
  }), env);
  assert.equal(rejected.status, 403);

  const preflight = await onlineWorker.fetch(new Request("https://service.test/api/tournament/join", {
    method: "OPTIONS",
    headers: { origin: "https://klas-gh.github.io" }
  }), env);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-methods"), "GET, POST, OPTIONS");
});

test("a human can start and submit a server-validated opening match action", async () => {
  const { registry } = createRegistry();
  for (let player = 1; player <= 8; player++) await join(registry, player);

  const start = await registry.fetch(request("/api/tournament/match/R1-M1/start", "POST", {
    joinToken: token(1)
  }));
  assert.equal(start.status, 200);
  const startBody = await start.json();
  assert.equal(startBody.yourTeam, "blue");
  assert.equal(startBody.match.status, "active");
  assert.equal(startBody.match.turn, "blue");
  assert.equal(startBody.match.map.length, 4);
  assert.equal(startBody.match.map[0].length, 10);
  assert.equal(startBody.match.terrainLegend.F, "forest");
  assert.equal(startBody.match.terrainTypes.forest.passable, true);
  assert.equal(startBody.match.units[0].move, 2);
  assert.equal(startBody.match.units[0].footprint, 2);

  const move = await registry.fetch(request("/api/tournament/match/R1-M1/action", "POST", {
    joinToken: token(1),
    action: { type: "move", unitId: "R1-M1-blue-1", col: 3, row: 2 }
  }));
  assert.equal(move.status, 200);
  const moveBody = await move.json();
  assert.equal(moveBody.match.turn, "red");
  const archer = moveBody.match.units.find(unit => unit.id === "R1-M1-blue-1");
  assert.equal(archer.col, 3);
  assert.equal(archer.row, 2);

  const illegal = await registry.fetch(request("/api/tournament/match/R1-M1/action", "POST", {
    joinToken: token(1),
    action: { type: "move", unitId: "R1-M1-blue-1", col: 9, row: 3 }
  }));
  assert.equal(illegal.status, 400);
});

test("match turns rotate through ready fighters and reset at the end of each round", async () => {
  const { registry } = createRegistry();
  const first = await registry.fetch(request("/api/skirmish/join", "POST", {
    name: "Azure Player",
    joinToken: token(301)
  }));
  const firstBody = await first.json();
  await registry.fetch(request("/api/skirmish/join", "POST", {
    name: "Crimson Player",
    joinToken: token(302)
  }));
  await registry.fetch(request("/api/skirmish/start", "POST", {
    joinToken: token(301)
  }));

  const initial = await registry.storage.get(`match:${firstBody.skirmish.id}`);
  const blueIds = initial.units.filter(unit => unit.team === "blue").map(unit => unit.id);
  const redIds = initial.units.filter(unit => unit.team === "red").map(unit => unit.id);

  for (let index = 0; index < blueIds.length; index++) {
    const blue = await registry.fetch(request("/api/skirmish/action", "POST", {
      joinToken: token(301),
      action: { type: "brace", unitId: blueIds[index] }
    }));
    assert.equal(blue.status, 200);
    const blueBody = await blue.json();
    assert.equal(blueBody.match.turn, "red");

    const red = await registry.fetch(request("/api/skirmish/action", "POST", {
      joinToken: token(302),
      action: { type: "brace", unitId: redIds[index] }
    }));
    assert.equal(red.status, 200);
  }

  const refreshed = await registry.fetch(request("/api/skirmish/start", "POST", {
    joinToken: token(301)
  }));
  const body = await refreshed.json();
  assert.equal(body.match.round, 2);
  assert.equal(body.match.turn, "blue");
  assert.equal(body.match.units.every(unit => !unit.hasMoved && !unit.hasAttacked && !unit.braced), true);
});

test("a player cannot submit actions for another participant", async () => {
  const { registry } = createRegistry();
  for (let player = 1; player <= 8; player++) await join(registry, player);
  await registry.fetch(request("/api/tournament/match/R1-M1/start", "POST", {
    joinToken: token(1)
  }));

  const forged = await registry.fetch(request("/api/tournament/match/R1-M1/action", "POST", {
    joinToken: token(2),
    action: { type: "brace", unitId: "R1-M1-blue-0" }
  }));
  assert.equal(forged.status, 403);
});

test("a finished tournament never loses the next tournament ID", async () => {
  const { registry, storage } = createRegistry();
  await join(registry, 1);
  const tournament = await storage.get("current-tournament");
  tournament.status = "champion";
  tournament.championId = tournament.players[0]?.id || null;
  tournament.championName = "Champion";
  await storage.put("current-tournament", tournament);

  const next = await join(registry, 99, "Next Cup");
  assert.equal(next.response.status, 200);
  assert.equal(next.body.tournament.id, 2);
  assert.equal(next.body.tournament.status, "waiting");
  assert.equal(await storage.get("next-tournament-id"), 3);
});

test("quick skirmish pairs two humans and tracks server match turns", async () => {
  const { registry } = createRegistry();
  const first = await registry.fetch(request("/api/skirmish/join", "POST", {
    name: "Azure Player",
    joinToken: token(101)
  }));
  const firstBody = await first.json();
  assert.equal(first.status, 200);
  assert.equal(firstBody.skirmish.status, "waiting");
  assert.equal(firstBody.skirmish.players.length, 1);

  const second = await registry.fetch(request("/api/skirmish/join", "POST", {
    name: "Crimson Player",
    joinToken: token(102)
  }));
  const secondBody = await second.json();
  assert.equal(second.status, 200);
  assert.equal(secondBody.skirmish.status, "active");
  assert.equal(secondBody.skirmish.players.length, 2);

  const started = await registry.fetch(request("/api/skirmish/start", "POST", {
    joinToken: token(101)
  }));
  const startedBody = await started.json();
  assert.equal(started.status, 200);
  assert.equal(startedBody.yourTeam, "blue");
  assert.equal(startedBody.match.status, "active");
});

test("CPU-filled opening matches can execute and close a bracket match", async () => {
  const { registry } = createRegistry();
  await join(registry, 1);
  const tournament = await (await registry.fetch(request("/api/tournament"))).json();
  const stored = await registry.storage.get("current-tournament");
  stored.lobbyClosesAt = Date.now() - 1;
  await registry.storage.put("current-tournament", stored);
  await registry.alarm();

  const start = await registry.fetch(request("/api/tournament/match/R1-M1/start", "POST", {
    joinToken: token(1)
  }));
  assert.equal(start.status, 200);
  const state = await start.json();
  assert.equal(state.match.status, "active");
  assert.equal(state.match.turn, "blue");
});
