const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'loldabang.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');

db.exec(`
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  riot_tag TEXT UNIQUE NOT NULL,
  mmr REAL NOT NULL DEFAULT 1200,
  games INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  last_played TEXT
);

CREATE TABLE IF NOT EXISTS matches (
  match_id TEXT PRIMARY KEY,
  played_at TEXT NOT NULL,
  winner TEXT NOT NULL CHECK (winner IN ('A','B')),
  notes TEXT
);

CREATE TABLE IF NOT EXISTS match_players (
  match_id TEXT NOT NULL,
  player_id INTEGER NOT NULL,
  team TEXT NOT NULL CHECK (team IN ('A','B')),
  PRIMARY KEY (match_id, player_id),
  FOREIGN KEY (match_id) REFERENCES matches(match_id) ON DELETE CASCADE,
  FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT UNIQUE NOT NULL,
  seed_mmr REAL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS team_members (
  team_id INTEGER NOT NULL,
  player_id INTEGER NOT NULL,
  PRIMARY KEY (team_id, player_id),
  FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
  FOREIGN KEY (player_id) REFERENCES players(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_matches_played_at ON matches(played_at);
CREATE INDEX IF NOT EXISTS idx_match_players_match ON match_players(match_id);
CREATE INDEX IF NOT EXISTS idx_match_players_player ON match_players(player_id);
`);

function normaliseTag(raw) {
  return raw.trim();
}

const insertPlayerStmt = db.prepare(`
INSERT INTO players (riot_tag)
VALUES (?)
ON CONFLICT (riot_tag) DO NOTHING
`);

const selectPlayerByTagStmt = db.prepare('SELECT * FROM players WHERE riot_tag = ?');
const selectPlayerByIdStmt = db.prepare('SELECT * FROM players WHERE id = ?');

const upsertTeamStmt = db.prepare(`
INSERT INTO teams (name, seed_mmr, created_at, updated_at)
VALUES (@name, @seed_mmr, datetime('now'), datetime('now'))
ON CONFLICT(name) DO UPDATE SET
  seed_mmr = excluded.seed_mmr,
  updated_at = datetime('now')
RETURNING id
`);

const deleteTeamMembersStmt = db.prepare('DELETE FROM team_members WHERE team_id = ?');
const insertTeamMemberStmt = db.prepare('INSERT INTO team_members (team_id, player_id) VALUES (?, ?)');

const selectTeamsStmt = db.prepare(`
SELECT t.id, t.name, t.seed_mmr, t.created_at, t.updated_at,
       GROUP_CONCAT(p.riot_tag, '\n') AS members
FROM teams t
LEFT JOIN team_members tm ON tm.team_id = t.id
LEFT JOIN players p ON p.id = tm.player_id
GROUP BY t.id
ORDER BY t.updated_at DESC
`);

const selectTeamByNameStmt = db.prepare(`
SELECT t.id, t.name, t.seed_mmr, t.created_at, t.updated_at,
       GROUP_CONCAT(p.riot_tag, '\n') AS members
FROM teams t
LEFT JOIN team_members tm ON tm.team_id = t.id
LEFT JOIN players p ON p.id = tm.player_id
WHERE t.name = ?
GROUP BY t.id
`);

const topPlayersStmt = db.prepare(`
SELECT riot_tag, mmr, games, wins, losses, last_played
FROM players
ORDER BY mmr DESC, games DESC
LIMIT ?
`);

const countPlayersStmt = db.prepare('SELECT COUNT(*) AS total FROM players');
const countMatchesStmt = db.prepare('SELECT COUNT(*) AS total FROM matches');
const lastMatchStmt = db.prepare(`
SELECT match_id, played_at, winner
FROM matches
ORDER BY datetime(played_at) DESC
LIMIT 1
`);

const matchByIdStmt = db.prepare(`
SELECT m.match_id, m.played_at, m.winner, m.notes,
       GROUP_CONCAT(CASE WHEN mp.team = 'A' THEN p.riot_tag END, '\n') AS team_a,
       GROUP_CONCAT(CASE WHEN mp.team = 'B' THEN p.riot_tag END, '\n') AS team_b
FROM matches m
LEFT JOIN match_players mp ON mp.match_id = m.match_id
LEFT JOIN players p ON p.id = mp.player_id
WHERE m.match_id = ?
GROUP BY m.match_id
`);

const recentMatchesStmt = db.prepare(`
SELECT m.match_id, m.played_at, m.winner, m.notes,
       GROUP_CONCAT(CASE WHEN mp.team = 'A' THEN p.riot_tag END, '\n') AS team_a,
       GROUP_CONCAT(CASE WHEN mp.team = 'B' THEN p.riot_tag END, '\n') AS team_b
FROM matches m
LEFT JOIN match_players mp ON mp.match_id = m.match_id
LEFT JOIN players p ON p.id = mp.player_id
GROUP BY m.match_id
ORDER BY datetime(m.played_at) DESC
LIMIT @limit OFFSET @offset
`);

const matchesByPlayerStmt = db.prepare(`
SELECT m.match_id, m.played_at, m.winner, m.notes,
       GROUP_CONCAT(CASE WHEN mp_all.team = 'A' THEN p_all.riot_tag END, '\n') AS team_a,
       GROUP_CONCAT(CASE WHEN mp_all.team = 'B' THEN p_all.riot_tag END, '\n') AS team_b
FROM match_players mp_self
JOIN matches m ON m.match_id = mp_self.match_id
LEFT JOIN match_players mp_all ON mp_all.match_id = m.match_id
LEFT JOIN players p_all ON p_all.id = mp_all.player_id
WHERE mp_self.player_id = @playerId
GROUP BY m.match_id
ORDER BY datetime(m.played_at) DESC
LIMIT @limit
`);

const seedPlayerStmt = db.prepare(`
UPDATE players
SET mmr = @mmr
WHERE id = @id AND games = 0
`);

const upsertMatchStmt = db.prepare(`
INSERT INTO matches (match_id, played_at, winner, notes)
VALUES (@match_id, @played_at, @winner, @notes)
`);

const insertMatchPlayerStmt = db.prepare(`
INSERT INTO match_players (match_id, player_id, team)
VALUES (?, ?, ?)
`);

const updatePlayerStatsStmt = db.prepare(`
UPDATE players
SET mmr = ?, games = games + 1, wins = wins + ?, losses = losses + ?, last_played = ?
WHERE id = ?
`);

function upsertPlayers(tags) {
  const map = new Map();
  tags.forEach((tag) => {
    const normalised = normaliseTag(tag);
    insertPlayerStmt.run(normalised);
    const row = selectPlayerByTagStmt.get(normalised);
    map.set(normalised, row);
  });
  return map;
}

function calculateElo({ teamAIds, teamBIds, playersMap, winner }) {
  const K = 32;

  const teamASum = teamAIds.reduce((sum, id) => sum + playersMap.get(id).mmr, 0);
  const teamBSum = teamBIds.reduce((sum, id) => sum + playersMap.get(id).mmr, 0);

  const avgA = teamASum / teamAIds.length;
  const avgB = teamBSum / teamBIds.length;

  const expectedA = 1 / (1 + Math.pow(10, (avgB - avgA) / 400));
  const expectedB = 1 - expectedA;

  const now = new Date().toISOString();

  const results = [];

  for (const id of teamAIds) {
    const player = playersMap.get(id);
    const actual = winner === 'A' ? 1 : 0;
    const newMmr = player.mmr + K * (actual - expectedA);
    results.push({
      id,
      oldMmr: player.mmr,
      newMmr,
      wins: actual === 1 ? 1 : 0,
      losses: actual === 1 ? 0 : 1,
      lastPlayed: now
    });
  }

  for (const id of teamBIds) {
    const player = playersMap.get(id);
    const actual = winner === 'B' ? 1 : 0;
    const newMmr = player.mmr + K * (actual - expectedB);
    results.push({
      id,
      oldMmr: player.mmr,
      newMmr,
      wins: actual === 1 ? 1 : 0,
      losses: actual === 1 ? 0 : 1,
      lastPlayed: now
    });
  }

  return { results, now, avgA, avgB, expectedA, expectedB };
}

const recordMatchTx = db.transaction(({ matchId, playedAt, winner, notes, teamA, teamB }) => {
  const allTags = [...teamA, ...teamB].map(normaliseTag);
  const playersMap = upsertPlayers(allTags);

  const idToTag = new Map([...playersMap.values()].map((row) => [row.id, row.riot_tag]));

  const matchRow = {
    match_id: matchId,
    played_at: playedAt,
    winner,
    notes: notes || null
  };

  upsertMatchStmt.run(matchRow);

  const teamAIds = teamA.map((tag) => playersMap.get(normaliseTag(tag)).id);
  const teamBIds = teamB.map((tag) => playersMap.get(normaliseTag(tag)).id);

  teamAIds.forEach((id) => insertMatchPlayerStmt.run(matchId, id, 'A'));
  teamBIds.forEach((id) => insertMatchPlayerStmt.run(matchId, id, 'B'));

  const idMap = new Map([...playersMap.values()].map((row) => [row.id, row]));
  const { results } = calculateElo({ teamAIds, teamBIds, playersMap: idMap, winner });

  const enriched = results.map(({ id, newMmr, wins, losses, lastPlayed, oldMmr }) => {
    updatePlayerStatsStmt.run(newMmr, wins, losses, lastPlayed, id);
    const fresh = selectPlayerByIdStmt.get(id);
    return {
      riotTag: idToTag.get(id) || fresh.riot_tag,
      mmr: fresh.mmr,
      previousMmr: oldMmr,
      delta: newMmr - oldMmr,
      games: fresh.games,
      wins: fresh.wins,
      losses: fresh.losses,
      lastPlayed: fresh.last_played
    };
  });

  return enriched;
});

function recordMatch({ matchId, playedAt, winner, notes, teamA, teamB }) {
  if (!teamA?.length || !teamB?.length) {
    throw new Error('Both teamA and teamB must contain at least one player');
  }
  return recordMatchTx({ matchId, playedAt, winner, notes, teamA, teamB });
}

function fetchPlayers(tags) {
  const map = upsertPlayers(tags);
  return tags.map((tag) => map.get(normaliseTag(tag)));
}

function bestBalance(players) {
  const entries = players.map((p) => ({
    riotTag: p.riot_tag,
    mmr: p.mmr
  }));

  const n = entries.length;
  if (n < 2) {
    throw new Error('At least two players are required to balance');
  }
  const teamSize = Math.floor(n / 2);
  const indices = entries.map((_, idx) => idx);

  let best = null;

  const totalCombos = 1 << n;
  for (let mask = 0; mask < totalCombos; mask++) {
    if (countBits(mask) !== teamSize) continue;
    const teamA = [];
    const teamB = [];
    let sumA = 0;
    let sumB = 0;
    for (let i = 0; i < n; i++) {
      if (mask & (1 << i)) {
        teamA.push(entries[i]);
        sumA += entries[i].mmr;
      } else {
        teamB.push(entries[i]);
        sumB += entries[i].mmr;
      }
    }
    const diff = Math.abs(sumA - sumB);
    if (!best || diff < best.diff) {
      best = { teamA, teamB, diff, avgA: sumA / teamA.length, avgB: sumB / teamB.length };
    }
  }

  if (!best) {
    throw new Error('Failed to compute balance');
  }

  return best;
}

function countBits(x) {
  let count = 0;
  while (x) {
    count += x & 1;
    x >>= 1;
  }
  return count;
}

const registerTeamTx = db.transaction(({ name, members, seedMmr }) => {
  const normalisedName = name.trim();
  const uniqueMembers = Array.from(new Set(members.map(normaliseTag)));
  const playersMap = upsertPlayers(uniqueMembers);

  const teamRow = upsertTeamStmt.get({
    name: normalisedName,
    seed_mmr: typeof seedMmr === 'number' && !Number.isNaN(seedMmr) ? seedMmr : null
  });

  deleteTeamMembersStmt.run(teamRow.id);

  uniqueMembers.forEach((tag) => {
    const player = playersMap.get(tag);
    insertTeamMemberStmt.run(teamRow.id, player.id);
    if (seedMmr != null && !Number.isNaN(seedMmr) && player.games === 0) {
      seedPlayerStmt.run({ mmr: seedMmr, id: player.id });
    }
  });

  return {
    id: teamRow.id,
    name: normalisedName,
    seedMmr: typeof seedMmr === 'number' && !Number.isNaN(seedMmr) ? seedMmr : null,
    members: uniqueMembers
  };
});

function registerTeam({ name, members, seedMmr }) {
  if (!name || typeof name !== 'string' || !name.trim()) {
    throw new Error('Team name is required');
  }
  if (!Array.isArray(members) || !members.length) {
    throw new Error('At least one team member is required');
  }
  if (members.length > 6) {
    throw new Error('A team can have at most 6 members');
  }

  return registerTeamTx({ name, members, seedMmr });
}

function listTeams() {
  return selectTeamsStmt.all().map(formatTeamRow);
}

function getTeamByName(name) {
  const row = selectTeamByNameStmt.get(name.trim());
  return row ? formatTeamRow(row) : null;
}

function formatTeamRow(row) {
  return {
    id: row.id,
    name: row.name,
    seedMmr: row.seed_mmr,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    members: row.members ? row.members.split('\n').filter(Boolean) : []
  };
}

function getTopPlayers(limit = 10) {
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 50) : 10;
  return topPlayersStmt.all(safeLimit);
}

function getDebugStats() {
  const players = countPlayersStmt.get().total;
  const matches = countMatchesStmt.get().total;
  const lastMatch = lastMatchStmt.get();
  return {
    players,
    matches,
    lastMatch: lastMatch || null
  };
}

function splitTeamString(value) {
  return value
    ? value
        .split('\n')
        .map((entry) => entry.trim())
        .filter(Boolean)
    : [];
}

function formatMatchRow(row) {
  if (!row) return null;
  return {
    matchId: row.match_id,
    playedAt: row.played_at,
    winner: row.winner,
    notes: row.notes || null,
    teamA: splitTeamString(row.team_a),
    teamB: splitTeamString(row.team_b)
  };
}

function listRecentMatches({ limit = 20, offset = 0 } = {}) {
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 100) : 20;
  const safeOffset = Number.isFinite(offset) && offset >= 0 ? Math.floor(offset) : 0;
  return recentMatchesStmt.all({ limit: safeLimit, offset: safeOffset }).map(formatMatchRow);
}

function getMatchById(matchId) {
  if (!matchId) return null;
  const row = matchByIdStmt.get(matchId);
  return row ? formatMatchRow(row) : null;
}

function getRecentMatchesForTag(tag, limit = 5) {
  if (!tag || typeof tag !== 'string') return [];
  const row = selectPlayerByTagStmt.get(normaliseTag(tag));
  if (!row) return [];
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 25) : 5;
  return matchesByPlayerStmt.all({ playerId: row.id, limit: safeLimit }).map(formatMatchRow);
}

module.exports = {
  normaliseTag,
  fetchPlayers,
  recordMatch,
  bestBalance,
  registerTeam,
  listTeams,
  getTeamByName,
  getTopPlayers,
  getDebugStats,
  listRecentMatches,
  getMatchById,
  getRecentMatchesForTag
};

