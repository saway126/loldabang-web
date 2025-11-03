/**
 * web-gateway/server.js
 *
 * Cloud Run facing Express server that serves the static React frontend and
 * proxies requests to the existing Railway backend. It also exposes webhook
 * endpoints that the Discord bot can call to publish match-balance results.
 */

require('dotenv').config();

const express = require('express');
const fetch = require('node-fetch');
const path = require('path');
const { URL } = require('url');
const {
  fetchPlayers,
  recordMatch,
  bestBalance,
  registerTeam,
  listTeams,
  getTeamByName,
  getTopPlayers,
  getDebugStats
} = require('./db');

const app = express();

const PORT = Number(process.env.PORT) || 8080;
const RAILWAY_BASE_URL = process.env.RAILWAY_BASE_URL || 'https://loldabang-production.up.railway.app';
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || '';

let lastBalanceResult = null;

app.use(express.json({ limit: '1mb' }));

app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'");
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, x-webhook-secret');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  next();
});

app.use(express.static(path.join(__dirname, 'public')));

async function proxyToRailway(req, res) {
  try {
    const target = new URL(req.originalUrl.replace(/^\/api/, '/api'), RAILWAY_BASE_URL);

    const headers = { ...req.headers };
    delete headers.host;
    delete headers['content-length'];

    const method = req.method.toUpperCase();

    let body = undefined;
    if (!['GET', 'HEAD'].includes(method)) {
      body = req.body ? JSON.stringify(req.body) : undefined;
      headers['content-type'] = 'application/json';
    }

    const response = await fetch(target.toString(), {
      method,
      headers,
      body,
      redirect: 'manual'
    });

    const text = await response.text();
    const contentType = response.headers.get('content-type') || 'text/plain';
    res.status(response.status);
    res.setHeader('content-type', contentType);

    if (contentType.includes('application/json')) {
      try {
        res.send(JSON.parse(text));
      } catch (err) {
        res.send(text);
      }
    } else {
      res.send(text);
    }
  } catch (error) {
    console.error('[proxy] Failed to reach Railway backend', error);
    res.status(502).json({ error: 'Failed to reach Railway backend', details: error.message });
  }
}

app.get('/api/health', proxyToRailway);

app.post('/api/balance', (req, res) => {
  try {
    const { players } = req.body;
    if (!Array.isArray(players) || players.length < 2) {
      return res.status(400).json({ error: 'players must be an array with at least two entries' });
    }
    if (players.length > 12) {
      return res.status(400).json({ error: 'Balancing is limited to 12 players at once' });
    }

    const flatPlayers = players.map((p) => (typeof p === 'string' ? p : p.riotTag)).filter(Boolean);
    const playerRows = fetchPlayers(flatPlayers);
    const best = bestBalance(playerRows);

    lastBalanceResult = {
      receivedAt: new Date().toISOString(),
      payload: {
        teamA: best.teamA,
        teamB: best.teamB,
        diff: best.diff,
        avgA: best.avgA,
        avgB: best.avgB
      }
    };

    res.json({
      teamA: best.teamA,
      teamB: best.teamB,
      diff: best.diff,
      avgA: best.avgA,
      avgB: best.avgB
    });
  } catch (error) {
    console.error('[api/balance] failed', error);
    res.status(500).json({ error: 'Failed to compute balance', details: error.message });
  }
});

app.get('/api/players', (req, res) => {
  const tagsParam = req.query.tags;
  if (!tagsParam) {
    return res.status(400).json({ error: 'tags query param required' });
  }
  const tags = String(tagsParam)
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean);
  if (!tags.length) {
    return res.status(400).json({ error: 'No valid tags provided' });
  }
  try {
    const players = fetchPlayers(tags).map((row) => ({
      riotTag: row.riot_tag,
      mmr: row.mmr,
      games: row.games,
      wins: row.wins,
      losses: row.losses,
      lastPlayed: row.last_played
    }));
    res.json({ players });
  } catch (error) {
    console.error('[api/players] failed', error);
    res.status(500).json({ error: 'Failed to fetch players', details: error.message });
  }
});

app.get('/api/rankings', (req, res) => {
  try {
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const players = getTopPlayers(limit).map((row, index) => ({
      rank: index + 1,
      riotTag: row.riot_tag,
      mmr: row.mmr,
      games: row.games,
      wins: row.wins,
      losses: row.losses,
      lastPlayed: row.last_played
    }));
    res.json({ players });
  } catch (error) {
    console.error('[api/rankings] failed', error);
    res.status(500).json({ error: 'Failed to fetch rankings', details: error.message });
  }
});

app.post('/api/matches', (req, res) => {
  try {
    const { matchId, winner, teamA, teamB, playedAt, notes } = req.body;

    const resolvedWinner = typeof winner === 'string' ? winner.trim().toUpperCase() : '';
    if (!['A', 'B'].includes(resolvedWinner)) {
      return res.status(400).json({ error: 'winner must be "A" or "B"' });
    }

    const teamAList = Array.isArray(teamA)
      ? teamA.map((p) => (typeof p === 'string' ? p : p.riotTag)).filter(Boolean)
      : [];
    const teamBList = Array.isArray(teamB)
      ? teamB.map((p) => (typeof p === 'string' ? p : p.riotTag)).filter(Boolean)
      : [];

    if (!teamAList.length || !teamBList.length) {
      return res.status(400).json({ error: 'Both teamA and teamB must include at least one player' });
    }

    const safeMatchId = matchId && typeof matchId === 'string' && matchId.trim().length
      ? matchId.trim()
      : `match-${Date.now()}`;

    const timestamp = playedAt ? new Date(playedAt).toISOString() : new Date().toISOString();

    const updatedPlayers = recordMatch({
      matchId: safeMatchId,
      playedAt: timestamp,
      winner: resolvedWinner,
      notes,
      teamA: teamAList,
      teamB: teamBList
    });

    res.json({
      matchId: safeMatchId,
      updatedPlayers
    });
  } catch (error) {
    if (error && error.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
      return res.status(409).json({ error: 'match_id already exists' });
    }
    console.error('[api/matches] failed', error);
    res.status(500).json({ error: 'Failed to record match', details: error.message });
  }
});

app.post('/api/teams', (req, res) => {
  try {
    const { name, members, seedMmr } = req.body;
    const numericSeed = seedMmr === undefined || seedMmr === null ? null : Number(seedMmr);
    const payload = registerTeam({
      name,
      members,
      seedMmr: numericSeed
    });
    res.json(payload);
  } catch (error) {
    if (error.message && error.message.includes('required')) {
      return res.status(400).json({ error: error.message });
    }
    console.error('[api/teams] failed', error);
    res.status(500).json({ error: 'Failed to register team', details: error.message });
  }
});

app.get('/api/teams', (req, res) => {
  try {
    const name = req.query.name;
    if (name) {
      const team = getTeamByName(String(name));
      if (!team) {
        return res.status(404).json({ error: 'Team not found' });
      }
      return res.json(team);
    }
    res.json({ teams: listTeams() });
  } catch (error) {
    console.error('[api/teams] list failed', error);
    res.status(500).json({ error: 'Failed to fetch teams', details: error.message });
  }
});

app.get('/api/debug/summary', (req, res) => {
  try {
    res.json(getDebugStats());
  } catch (error) {
    console.error('[api/debug/summary] failed', error);
    res.status(500).json({ error: 'Failed to fetch debug summary', details: error.message });
  }
});

app.post('/discord/webhook', (req, res) => {
  if (!WEBHOOK_SECRET) {
    console.warn('[webhook] No WEBHOOK_SECRET configured; refusing webhook');
    return res.status(500).json({ error: 'WEBHOOK_SECRET not configured' });
  }

  const providedSecret = req.headers['x-webhook-secret'];
  if (!providedSecret || providedSecret !== WEBHOOK_SECRET) {
    return res.status(403).json({ error: 'Invalid secret' });
  }

  lastBalanceResult = {
    receivedAt: new Date().toISOString(),
    payload: req.body
  };

  console.log('[webhook] Updated lastBalanceResult at', lastBalanceResult.receivedAt);
  res.json({ status: 'ok' });
});

app.get('/api/last-balance-result', (req, res) => {
  res.json(lastBalanceResult || { message: 'no data yet' });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`[web-gateway] listening on port ${PORT}`);
});


