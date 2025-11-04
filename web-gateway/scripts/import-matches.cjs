#!/usr/bin/env node
/*
 * scripts/import-matches.cjs
 *
 * Helper CLI for importing historical match results into the local SQLite DB.
 *
 * Usage examples:
 *   node scripts/import-matches.cjs --input ../data/historical.txt
 *   node scripts/import-matches.cjs --input matches.json --format json --dry-run
 *   node scripts/import-matches.cjs --input matches.txt --out normalised.json
 *
 * The script understands two input formats:
 *   1. `text`  – raw text blocks that follow the pattern `[1팀] ... [2팀] ... 1팀 승리`
 *   2. `json`  – array/object describing matches. See `normaliseMatchesToMap()`.
 *
 * It outputs a JSON object keyed by matchId and, unless `--dry-run` is passed,
 * upserts the data into SQLite using the same helpers as the web API.
 */

const fs = require('fs');
const path = require('path');

const argv = require('yargs/yargs')(process.argv.slice(2))
  .usage('$0 [options]')
  .option('input', {
    alias: 'i',
    description: 'Path to the input file (text or JSON)',
    type: 'string',
    demandOption: true
  })
  .option('format', {
    alias: 'f',
    description: 'Input format: text | json',
    type: 'string',
    default: 'text'
  })
  .option('out', {
    alias: 'o',
    description: 'If set, write the normalised JSON to this file',
    type: 'string'
  })
  .option('dry-run', {
    description: 'Do not import into the database; just parse and report',
    type: 'boolean',
    default: false
  })
  .option('prefix', {
    description: 'Prefix used when generating match IDs (default: historical)',
    type: 'string',
    default: 'historical'
  })
  .option('notes', {
    description: 'Optional notes string applied to every imported match',
    type: 'string'
  })
  .help('h')
  .alias('h', 'help')
  .argv;

const ROOT = path.resolve(__dirname, '..');
const db = require(path.join(ROOT, 'db'));

function cleanPlayerTag(tag) {
  if (!tag) return null;
  let cleaned = String(tag).trim();
  cleaned = cleaned.replace(/\s*#\s*/g, '#');
  cleaned = cleaned.replace(/\u200b/g, '');
  cleaned = cleaned.replace(/\s{2,}/g, ' ');
  return cleaned || null;
}

function extractPlayers(chunk) {
  const tokens = String(chunk)
    .replace(/\s+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const players = [];
  let buffer = [];
  let sawHash = false;

  function flush() {
    if (!buffer.length) return;
    const raw = buffer.join(' ');
    const cleaned = cleanPlayerTag(raw);
    if (cleaned) {
      players.push(cleaned);
    }
    buffer = [];
    sawHash = false;
  }

  tokens.forEach((token, idx) => {
    buffer.push(token);
    if (token.includes('#')) {
      sawHash = true;
    }

    const next = tokens[idx + 1];
    const nextHasHash = next ? next.includes('#') : false;
    if (sawHash && (!next || nextHasHash)) {
      flush();
    }
  });

  flush();

  return players;
}

function parseText(raw, { prefix, notes }) {
  const matches = [];
  const pattern = /\[1팀\]([^\[]+)\[2팀\]([^\[]+?)([12]팀\s*승리)/g;
  let index = 0;
  let match;
  while ((match = pattern.exec(raw)) !== null) {
    const [, teamAText, teamBText, winnerText] = match;
    const teamA = extractPlayers(teamAText);
    const teamB = extractPlayers(teamBText);
    if (!teamA.length || !teamB.length) {
      console.warn(`[skip] Unable to parse players for match index ${index}`);
      continue;
    }
    const winner = winnerText.includes('1팀') ? 'A' : 'B';
    index += 1;
    matches.push({
      matchId: `${prefix}-${index.toString().padStart(3, '0')}`,
      winner,
      teamA,
      teamB,
      notes: notes || 'imported from historical log',
      playedAt: new Date().toISOString()
    });
  }
  return matches;
}

function normaliseMatchesToMap(matches) {
  const map = {};
  matches.forEach((entry, idx) => {
    if (!entry) return;
    const safeId = entry.matchId || `historical-${(idx + 1).toString().padStart(3, '0')}`;
    map[safeId] = {
      matchId: safeId,
      winner: entry.winner,
      teamA: Array.from(new Set(entry.teamA || [])).map(cleanPlayerTag).filter(Boolean),
      teamB: Array.from(new Set(entry.teamB || [])).map(cleanPlayerTag).filter(Boolean),
      notes: entry.notes || null,
      playedAt: entry.playedAt || new Date().toISOString()
    };
  });
  return map;
}

function readInput() {
  const absPath = path.resolve(argv.input);
  const raw = fs.readFileSync(absPath, 'utf8');
  if (argv.format === 'json') {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return normaliseMatchesToMap(parsed);
    }
    if (parsed && typeof parsed === 'object') {
      return normaliseMatchesToMap(Object.values(parsed));
    }
    throw new Error('Unsupported JSON structure. Expected array or object.');
  }
  const matches = parseText(raw, { prefix: argv.prefix, notes: argv.notes });
  return normaliseMatchesToMap(matches);
}

function importMatches(map) {
  const results = {
    imported: 0,
    skipped: 0,
    errors: []
  };

  Object.values(map).forEach((match) => {
    try {
      db.recordMatch({
        matchId: match.matchId,
        playedAt: match.playedAt,
        winner: match.winner,
        notes: match.notes,
        teamA: match.teamA,
        teamB: match.teamB
      });
      results.imported += 1;
    } catch (error) {
      if (error && error.code === 'SQLITE_CONSTRAINT_PRIMARYKEY') {
        results.skipped += 1;
        results.errors.push({ matchId: match.matchId, reason: 'duplicate match_id' });
        return;
      }
      results.errors.push({ matchId: match.matchId, reason: error.message });
    }
  });

  return results;
}

function main() {
  const map = readInput();

  if (argv.out) {
    const outPath = path.resolve(argv.out);
    fs.writeFileSync(outPath, JSON.stringify(map, null, 2), 'utf8');
    console.log(`[write] Normalised matches saved to ${outPath}`);
  }

  if (argv['dry-run']) {
    console.log(`[dry-run] Parsed ${Object.keys(map).length} matches.`);
    return;
  }

  const result = importMatches(map);
  console.log(`[import] completed. inserted=${result.imported} skipped=${result.skipped}`);
  if (result.errors.length) {
    console.log('[import] errors:', result.errors);
  }
}

main();


