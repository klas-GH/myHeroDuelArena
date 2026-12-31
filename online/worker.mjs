import "../shared/rules.js";
import {
  applyCpuTurn,
  applyMatchAction,
  createMatchState,
  publicMatchState
} from "./match-engine.mjs";

const CAPACITY = 8;
const LOBBY_TIMEOUT_MS = 10 * 60 * 1000;
const CURRENT_KEY = "current-tournament";
const NEXT_ID_KEY = "next-tournament-id";

const CPU_NAMES = [
  "Ashen Crown", "Bronze Falcons", "Cobalt Guard", "Dawn Sentinels",
  "Ember Court", "Frost Wolves", "Golden Pike", "Ironwood Pact"
];

const OPENING_PAIRS = [[0, 7], [3, 4], [1, 6], [2, 5]];

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers }
  });
}

function publicTournament(tournament) {
  if (!tournament) return null;
  return {
    id: tournament.id,
    status: tournament.status,
    createdAt: tournament.createdAt,
    lobbyClosesAt: tournament.lobbyClosesAt,
    capacity: CAPACITY,
    humanCount: tournament.players.filter(player => !player.isCpu).length,
    cpuCount: tournament.players.filter(player => player.isCpu).length,
    players: tournament.players.map(({ id, name, isCpu, seat }) => ({ id, name, isCpu, seat })),
    openingMatches: tournament.openingMatches || null,
    semifinalMatches: tournament.semifinalMatches || null,
    finalMatch: tournament.finalMatch || null,
    championId: tournament.championId || null,
    championName: tournament.championName || null
  };
}

function cleanName(value) {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  const length = [...name].length;
  if (length < 2 || length > 20 || /[\u0000-\u001f\u007f]/.test(name)) return null;
  return name;
}

function validJoinToken(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

async function sha256(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function seedOpeningMatches(players) {
  return OPENING_PAIRS.map(([left, right], index) => ({
    id: `R1-M${index + 1}`,
    left: players[left].id,
    right: players[right].id,
    leftName: players[left].name,
    rightName: players[right].name,
    status: "waiting",
    winnerId: null
  }));
}

export class TournamentRegistry {
  constructor(ctx) {
    this.ctx = ctx;
    this.storage = ctx.storage;
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/api/tournament" && request.method === "GET") {
      const tournament = await this.storage.get(CURRENT_KEY);
      return jsonResponse({ tournament: publicTournament(tournament) });
    }

    if (url.pathname === "/api/tournament/join" && request.method === "POST") {
      return this.join(request);
    }

    const matchGet = url.pathname.match(/^\/api\/tournament\/match\/([^/]+)$/);
    if (matchGet && request.method === "GET") {
      const match = await this.storage.get(`match:${matchGet[1]}`);
      return jsonResponse({ match: publicMatchState(match) });
    }

    const matchStart = url.pathname.match(/^\/api\/tournament\/match\/([^/]+)\/start$/);
    if (matchStart && request.method === "POST") {
      return this.startMatch(request, matchStart[1]);
    }

    const matchAction = url.pathname.match(/^\/api\/tournament\/match\/([^/]+)\/action$/);
    if (matchAction && request.method === "POST") {
      return this.submitMatchAction(request, matchAction[1]);
    }

    return jsonResponse({ error: "Not found." }, 404);
  }

  async join(request) {
    let input;
    try {
      const text = await request.text();
      if (text.length > 2048) return jsonResponse({ error: "Request is too large." }, 413);
      input = JSON.parse(text);
    } catch {
      return jsonResponse({ error: "Send a valid JSON request." }, 400);
    }

    if (!input || typeof input !== "object" || Array.isArray(input)) {
      return jsonResponse({ error: "Send a valid JSON object." }, 400);
    }
    const name = cleanName(input.name);
    if (!name) return jsonResponse({ error: "Name must be 2–20 characters." }, 400);
    if (!validJoinToken(input.joinToken)) {
      return jsonResponse({ error: "A 256-bit join token is required." }, 400);
    }
    const tokenHash = await sha256(input.joinToken);
    const now = Date.now();

    let result;
    await this.storage.transaction(async transaction => {
      let tournament = await transaction.get(CURRENT_KEY);

      if (tournament && tournament.status === "waiting" && now >= tournament.lobbyClosesAt) {
        tournament = this.fillCpuSeats(tournament);
        await transaction.put(CURRENT_KEY, tournament);
      }

      if (tournament) {
        const existing = tournament.players.find(player => player.tokenHash === tokenHash);
        if (existing) {
          result = { status: 200, body: { tournament: publicTournament(tournament), playerId: existing.id, rejoined: true } };
          return;
        }
        if (tournament.status === "champion" || tournament.status === "closed") {
          tournament = null;
        }
        if (tournament) {
          if (tournament.status !== "waiting") {
            result = { status: 409, body: { error: "The current tournament lobby is closed.", tournament: publicTournament(tournament) } };
            return;
          }
        }
      }
      if (!tournament) {
        const id = Number(await transaction.get(NEXT_ID_KEY)) || 1;
        tournament = {
          id,
          status: "waiting",
          createdAt: now,
          lobbyClosesAt: now + LOBBY_TIMEOUT_MS,
          players: []
        };
        await transaction.put(NEXT_ID_KEY, id + 1);
      }

      if (tournament.players.length >= CAPACITY) {
        result = { status: 409, body: { error: "The tournament is full.", tournament: publicTournament(tournament) } };
        return;
      }

      const player = {
        id: `p-${crypto.randomUUID()}`,
        name,
        seat: tournament.players.length + 1,
        isCpu: false,
        tokenHash
      };
      tournament.players.push(player);

      if (tournament.players.length === CAPACITY) {
        tournament.status = "ready";
        tournament.openingMatches = seedOpeningMatches(tournament.players);
      }

      await transaction.put(CURRENT_KEY, tournament);
      result = {
        status: 200,
        body: { tournament: publicTournament(tournament), playerId: player.id, rejoined: false }
      };
    });

    const tournament = await this.storage.get(CURRENT_KEY);
    if (tournament && tournament.status === "waiting") {
      await this.storage.setAlarm(tournament.lobbyClosesAt);
    } else {
      await this.storage.deleteAlarm();
    }

    return jsonResponse(result.body, result.status);
  }

  findBracketMatch(tournament, matchId) {
    if (!tournament) return null;
    return [...(tournament.openingMatches || []),
      ...(tournament.semifinalMatches || []),
      ...(tournament.finalMatch ? [tournament.finalMatch] : [])]
      .find(match => match.id === matchId) || null;
  }

  async parseMatchRequest(request) {
    try {
      const text = await request.text();
      if (text.length > 2048) return { error: "Request is too large.", status: 413 };
      const input = JSON.parse(text);
      if (!input || !validJoinToken(input.joinToken)) {
        return { error: "A 256-bit join token is required.", status: 400 };
      }
      return { input, tokenHash: await sha256(input.joinToken) };
    } catch {
      return { error: "Send a valid JSON request.", status: 400 };
    }
  }

  matchTeamForPlayer(match, tournament, tokenHash) {
    const left = tournament.players.find(player => player.id === match.left);
    const right = tournament.players.find(player => player.id === match.right);
    if (left && left.tokenHash === tokenHash) return "blue";
    if (right && right.tokenHash === tokenHash) return "red";
    return null;
  }

  runCpuTurns(state, tournament) {
    if (!state || state.status !== "active") return state;
    let guard = 0;
    while (state.status === "active" && guard++ < 100) {
      const playerId = state.turn === "blue" ? state.leftId : state.rightId;
      const player = tournament.players.find(candidate => candidate.id === playerId);
      if (!player || !player.isCpu) break;
      const result = applyCpuTurn(state, state.turn);
      if (!result.ok) break;
    }
    return state;
  }

  advanceBracket(tournament, matchId, matchState) {
    const bracketMatch = this.findBracketMatch(tournament, matchId);
    if (!bracketMatch) return;
    bracketMatch.status = "finished";
    bracketMatch.winnerId = matchState.winnerId;
    bracketMatch.winnerName = matchState.winnerTeam === "blue"
      ? bracketMatch.leftName
      : bracketMatch.rightName;

    if (matchId.startsWith("R1-")) {
      if ((tournament.openingMatches || []).every(match => match.status === "finished")) {
        const winners = tournament.openingMatches.map(match => ({
          id: match.winnerId,
          name: match.winnerName
        }));
        tournament.semifinalMatches = [
          {
            id: "R2-M1",
            left: winners[0].id,
            right: winners[1].id,
            leftName: winners[0].name,
            rightName: winners[1].name,
            status: "waiting",
            winnerId: null
          },
          {
            id: "R2-M2",
            left: winners[2].id,
            right: winners[3].id,
            leftName: winners[2].name,
            rightName: winners[3].name,
            status: "waiting",
            winnerId: null
          }
        ];
      }
    } else if (matchId.startsWith("R2-")) {
      if ((tournament.semifinalMatches || []).every(match => match.status === "finished")) {
        const winners = tournament.semifinalMatches.map(match => ({
          id: match.winnerId,
          name: match.winnerName
        }));
        tournament.finalMatch = {
          id: "R3-M1",
          left: winners[0].id,
          right: winners[1].id,
          leftName: winners[0].name,
          rightName: winners[1].name,
          status: "waiting",
          winnerId: null
        };
      }
    } else if (matchId === "R3-M1") {
      tournament.status = "champion";
      tournament.championId = matchState.winnerId;
      tournament.championName = bracketMatch.winnerName;
    }
  }

  async startMatch(request, matchId) {
    const parsed = await this.parseMatchRequest(request);
    if (parsed.error) return jsonResponse({ error: parsed.error }, parsed.status);

    let result;
    await this.storage.transaction(async transaction => {
      const tournament = await transaction.get(CURRENT_KEY);
      if (!tournament || tournament.status === "waiting") {
        result = { status: 409, body: { error: "The tournament bracket is not ready." } };
        return;
      }
      const match = this.findBracketMatch(tournament, matchId);
      if (!match) {
        result = { status: 404, body: { error: "Match not found." } };
        return;
      }

      const team = this.matchTeamForPlayer(match, tournament, parsed.tokenHash);
      const left = tournament.players.find(player => player.id === match.left);
      const right = tournament.players.find(player => player.id === match.right);
      if (!team && (!left?.isCpu || !right?.isCpu)) {
        result = { status: 403, body: { error: "You are not a participant in this match." } };
        return;
      }

      let matchState = await transaction.get(`match:${matchId}`);
      if (!matchState) {
        matchState = createMatchState(matchId,
          (tournament.id * 1000003 + Math.abs(matchId.length * 9176)) >>> 0,
          match.left, match.right);
        match.status = "active";
        await transaction.put(CURRENT_KEY, tournament);
      }

      matchState = this.runCpuTurns(matchState, tournament);
      await transaction.put(`match:${matchId}`, matchState);

      if (matchState.status === "finished") {
        this.advanceBracket(tournament, matchId, matchState);
        await transaction.put(CURRENT_KEY, tournament);
      }
      result = { status: 200, body: { match: publicMatchState(matchState), yourTeam: team } };
    });
    return jsonResponse(result.body, result.status);
  }

  async submitMatchAction(request, matchId) {
    const parsed = await this.parseMatchRequest(request);
    if (parsed.error) return jsonResponse({ error: parsed.error }, parsed.status);

    let result;
    await this.storage.transaction(async transaction => {
      const tournament = await transaction.get(CURRENT_KEY);
      const match = tournament && this.findBracketMatch(tournament, matchId);
      if (!match) {
        result = { status: 404, body: { error: "Match not found." } };
        return;
      }
      const team = this.matchTeamForPlayer(match, tournament, parsed.tokenHash);
      if (!team) {
        result = { status: 403, body: { error: "You are not a participant in this match." } };
        return;
      }
      let matchState = await transaction.get(`match:${matchId}`);
      if (!matchState) {
        matchState = createMatchState(matchId, tournament.id * 1000003, match.left, match.right);
      }
      const actionResult = applyMatchAction(matchState, team, parsed.input.action);
      if (!actionResult.ok) {
        result = { status: 400, body: { error: actionResult.error, match: publicMatchState(matchState) } };
        return;
      }

      matchState = this.runCpuTurns(matchState, tournament);
      await transaction.put(`match:${matchId}`, matchState);
      if (matchState.status === "finished") {
        this.advanceBracket(tournament, matchId, matchState);
        match.status = "finished";
        await transaction.put(CURRENT_KEY, tournament);
      }
      result = { status: 200, body: { match: publicMatchState(matchState), yourTeam: team } };
    });
    return jsonResponse(result.body, result.status);
  }

  fillCpuSeats(tournament) {
    while (tournament.players.length < CAPACITY) {
      const seat = tournament.players.length + 1;
      tournament.players.push({
        id: `cpu-${tournament.id}-${seat}`,
        name: CPU_NAMES[(seat - 1) % CPU_NAMES.length],
        seat,
        isCpu: true
      });
    }
    tournament.status = "ready";
    tournament.openingMatches = seedOpeningMatches(tournament.players);
    return tournament;
  }

  async alarm() {
    await this.storage.transaction(async transaction => {
      const tournament = await transaction.get(CURRENT_KEY);
      if (!tournament || tournament.status !== "waiting") return;
      if (Date.now() < tournament.lobbyClosesAt) {
        await this.storage.setAlarm(tournament.lobbyClosesAt);
        return;
      }
      await transaction.put(CURRENT_KEY, this.fillCpuSeats(tournament));
    });
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("origin");
    const allowedOrigins = (env.ALLOWED_ORIGINS || "").split(",").map(value => value.trim()).filter(Boolean);

    if (request.method === "OPTIONS") {
      if (origin && !allowedOrigins.includes(origin)) return new Response(null, { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": origin || "*",
          "access-control-allow-methods": "GET, POST, OPTIONS",
          "access-control-allow-headers": "content-type",
          "access-control-max-age": "600",
          "vary": "Origin"
        }
      });
    }

    if (origin && !allowedOrigins.includes(origin)) {
      return jsonResponse({ error: "Origin is not allowed." }, 403);
    }

    const id = env.TOURNAMENTS.idFromName("global-tournament");
    const registry = env.TOURNAMENTS.get(id);
    const response = await registry.fetch(request);
    const headers = new Headers(response.headers);
    headers.set("access-control-allow-origin", origin || "*");
    headers.set("vary", "Origin");
    return new Response(response.body, { status: response.status, headers });
  }
};
