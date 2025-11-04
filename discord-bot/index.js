/**
 * discord-bot/index.js
 *
 * Lightweight Discord bot that balances teams and publishes the result to the
 * web gateway webhook. The logic here is intentionally simple and is meant to
 * be deployed to Railway/Cloud Run later via the provided Dockerfile.
 */

require('dotenv').config();

const { Client, GatewayIntentBits, Partials, EmbedBuilder } = require('discord.js');

const TOKEN = process.env.DISCORD_BOT_TOKEN;
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET;
const WEB_GATEWAY_URL = process.env.WEB_GATEWAY_URL;
const GUILD_ID = process.env.DISCORD_GUILD_ID;

function assertEnv(value, name, { required = false } = {}) {
  if (!value && required) {
    console.error(`${name} is not set. Aborting.`);
    process.exit(1);
  }
  if (!value) {
    console.warn(`[bot] ${name} is missing.`);
  }
  return value;
}

assertEnv(TOKEN, 'DISCORD_BOT_TOKEN', { required: true });
assertEnv(WEBHOOK_SECRET, 'WEBHOOK_SECRET');
assertEnv(WEB_GATEWAY_URL, 'WEB_GATEWAY_URL');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent
  ],
  partials: [Partials.Channel]
});

const slashCommands = [
  {
    name: 'balance',
    description: '플레이어 목록을 기반으로 팀을 나눕니다.',
    options: [
      {
        name: 'players',
        description: '"닉 tier" 형태로 쉼표 또는 줄바꿈으로 구분된 플레이어 목록',
        type: 3,
        required: false
      }
    ]
  },
  {
    name: 'record',
    description: '경기 결과를 기록합니다.',
    options: [
      {
        name: 'winner',
        description: '승리한 팀을 선택하세요.',
        type: 3,
        required: true,
        choices: [
          { name: '팀 A', value: 'A' },
          { name: '팀 B', value: 'B' }
        ]
      },
      {
        name: 'team_a',
        description: '팀 A 플레이어 목록 (줄바꿈 또는 쉼표로 구분)',
        type: 3,
        required: true
      },
      {
        name: 'team_b',
        description: '팀 B 플레이어 목록 (줄바꿈 또는 쉼표로 구분)',
        type: 3,
        required: true
      },
      {
        name: 'match_id',
        description: '선택: 특정 match_id를 지정',
        type: 3,
        required: false
      },
      {
        name: 'notes',
        description: '선택: 비고/메모',
        type: 3,
        required: false
      }
    ]
  },
  {
    name: 'ranking',
    description: 'MMR 상위 플레이어 랭킹을 확인합니다.',
    options: [
      {
        name: 'limit',
        description: '표시할 플레이어 수 (기본 10, 최대 50)',
        type: 4,
        required: false,
        min_value: 1,
        max_value: 50
      }
    ]
  },
  {
    name: 'history',
    description: '최근 경기 기록을 확인합니다.',
    options: [
      {
        name: 'limit',
        description: '가져올 경기 수 (기본 5, 최대 10)',
        type: 4,
        required: false,
        min_value: 1,
        max_value: 10
      }
    ]
  },
  {
    name: 'match',
    description: '특정 match_id로 경기 정보를 확인합니다.',
    options: [
      {
        name: 'match_id',
        description: '조회할 match_id',
        type: 3,
        required: true
      }
    ]
  },
  {
    name: 'player',
    description: '플레이어 상세 정보와 최근 경기를 확인합니다.',
    options: [
      {
        name: 'tag',
        description: '닉네임#태그 형태로 입력해 주세요.',
        type: 3,
        required: true
      },
      {
        name: 'match_limit',
        description: '최근 경기를 몇 건까지 볼지 (기본 5, 최대 10)',
        type: 4,
        required: false,
        min_value: 1,
        max_value: 10
      }
    ]
  },
  {
    name: 'teamregister',
    description: '팀을 등록하고 멤버의 시드 MMR을 설정합니다.',
    options: [
      {
        name: 'name',
        description: '팀 이름',
        type: 3,
        required: true
      },
      {
        name: 'members',
        description: '팀 멤버 목록 (쉼표 또는 줄바꿈으로 구분, 최대 6명)',
        type: 3,
        required: true
      },
      {
        name: 'seed_mmr',
        description: '선택: 기본 MMR (게임 기록이 없는 멤버에게만 적용)',
        type: 10,
        required: false
      }
    ]
  },
  {
    name: 'debug',
    description: '봇과 데이터 상태를 확인합니다.'
  }
];

client.once('ready', async () => {
  console.log(`[bot] Logged in as ${client.user.tag}`);

  const guildIds = process.env.DISCORD_GUILD_IDS
    ? process.env.DISCORD_GUILD_IDS.split(',').map((id) => id.trim()).filter(Boolean)
    : (GUILD_ID ? [GUILD_ID.trim()] : []);

  if (guildIds.length === 0) {
    console.warn('[bot] DISCORD_GUILD_IDS 또는 DISCORD_GUILD_ID가 설정되지 않았습니다. 슬래시 명령이 전역 등록되며 반영까지 최대 1시간이 걸립니다.');
  }

  for (const id of guildIds) {
    try {
      const guild = await client.guilds.fetch(id);
      await guild.commands.set(slashCommands);
      console.log(`[bot] Slash commands 등록 완료 (guild: ${guild.name})`);
    } catch (error) {
      console.warn(`[bot] Slash commands 등록 실패 (guildId: ${id})`, error);
    }
  }

  try {
    await client.application.commands.set(slashCommands);
    console.log('[bot] Slash commands 전역 등록 완료 (적용까지 최대 1시간 소요)');
  } catch (error) {
    console.warn('[bot] Global slash command 등록 실패', error);
  }
});

function parsePlayerTags(text) {
  return text
    .split(/\r?\n|,/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function ensureGatewayUrl() {
  if (!WEB_GATEWAY_URL) {
    throw new Error('WEB_GATEWAY_URL is not configured');
  }
  return WEB_GATEWAY_URL.replace(/\/$/, '');
}

async function callGateway(pathname, { method = 'POST', body } = {}) {
  const base = ensureGatewayUrl();
  const url = `${base}${pathname}`;
  const options = { method, headers: {} };
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  const response = await fetch(url, options);
  if (!response.ok) {
    const text = await response.text();
    const err = new Error(`Gateway responded with ${response.status}`);
    err.status = response.status;
    err.body = text;
    throw err;
  }
  return response.json();
}

async function requestBalance(tags) {
  return callGateway('/api/balance', { body: { players: tags } });
}

async function recordMatchViaGateway(payload) {
  return callGateway('/api/matches', { body: payload });
}

async function fetchRanking(limit) {
  const query = typeof limit === 'number' && !Number.isNaN(limit)
    ? `?limit=${encodeURIComponent(limit)}`
    : '';
  return callGateway(`/api/rankings${query}`, { method: 'GET' });
}

async function registerTeamViaGateway({ name, members, seedMmr }) {
  return callGateway('/api/teams', { body: { name, members, seedMmr } });
}

async function fetchDebugSummary() {
  return callGateway('/api/debug/summary', { method: 'GET' });
}

async function fetchRecentMatches(limit) {
  const query = typeof limit === 'number' && !Number.isNaN(limit)
    ? `?limit=${Math.min(Math.max(limit, 1), 10)}`
    : '';
  return callGateway(`/api/matches${query}`, { method: 'GET' });
}

async function fetchMatchDetail(matchId) {
  const safeId = encodeURIComponent(matchId.trim());
  return callGateway(`/api/matches/${safeId}`, { method: 'GET' });
}

async function fetchPlayerStats(tags, { includeMatches = false, matchLimit } = {}) {
  const params = new URLSearchParams();
  params.set('tags', tags.join(','));
  if (includeMatches) params.set('includeMatches', '1');
  if (typeof matchLimit === 'number' && !Number.isNaN(matchLimit)) {
    params.set('matchLimit', String(matchLimit));
  }
  return callGateway(`/api/players?${params.toString()}`, { method: 'GET' });
}

function formatTeamField(title, team, avg) {
  const lines = team.map((p) => `• ${p.riotTag} — ${p.mmr.toFixed(1)}`);
  return {
    name: `${title} (평균 ${avg.toFixed(1)})`,
    value: lines.join('\n') || '데이터 없음',
    inline: true
  };
}

function buildBalanceEmbed(balance) {
  return new EmbedBuilder()
    .setColor(0x6fa8ff)
    .setTitle('❄️ 롤다방 팀 밸런스 제안')
    .setDescription(`예상 MMR 차이: ${balance.diff.toFixed(1)}`)
    .addFields(
      formatTeamField('팀 A', balance.teamA, balance.avgA),
      formatTeamField('팀 B', balance.teamB, balance.avgB)
    )
    .setTimestamp(new Date());
}

function formatKoreanDate(iso) {
  if (!iso) return '시간 정보 없음';
  try {
    return new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' });
  } catch (error) {
    return iso;
  }
}

function formatMatchSummary(match) {
  const status = match.winner === 'A' ? '팀 A 승' : '팀 B 승';
  const lines = [
    `🕒 ${formatKoreanDate(match.playedAt)}`,
    `A: ${match.teamA.join(', ')}`,
    `B: ${match.teamB.join(', ')}`
  ];
  if (match.notes) {
    lines.push(`메모: ${match.notes}`);
  }
  return {
    title: `${match.matchId} · ${status}`,
    body: lines.join('\n')
  };
}

function buildHistoryEmbed(matches, limit = matches.length) {
  const embed = new EmbedBuilder()
    .setColor(0x6fa8ff)
    .setTitle('📜 최근 경기 기록')
    .setTimestamp(new Date());

  matches
    .slice(0, Math.min(limit, 10))
    .forEach((match) => {
    const summary = formatMatchSummary(match);
    embed.addFields({ name: summary.title, value: summary.body });
    });

  return embed;
}

function buildMatchEmbed(match) {
  const summary = formatMatchSummary(match);
  return new EmbedBuilder()
    .setColor(0x6fa8ff)
    .setTitle(`📌 경기 상세: ${summary.title}`)
    .setDescription(summary.body)
    .setTimestamp(new Date(match.playedAt || Date.now()));
}

function formatPlayerMatches(matches, limit = 5) {
  if (!matches || !matches.length) {
    return '최근 경기 기록이 없습니다.';
  }
  return matches
    .slice(0, Math.min(limit, 10))
    .map((match) => {
      const summary = formatMatchSummary(match);
      return `**${summary.title}**\n${summary.body}`;
    })
    .join('\n\n');
}

client.on('messageCreate', async (message) => {
  if (message.author.bot) return;

  const content = message.content.trim();

  if (content.startsWith('!balance')) {
    const rawInput = content.replace('!balance', '').trim();
    const tags = parsePlayerTags(rawInput);

    if (tags.length < 2) {
      await message.reply('플레이어가 2명 이상이어야 팀을 나눌 수 있어요. "!balance 닉#태그, 닉#태그" 형식으로 입력해 주세요.');
      return;
    }

    try {
      const balance = await requestBalance(tags);
      const embed = buildBalanceEmbed(balance);
      await message.reply({ embeds: [embed] });
    } catch (error) {
      console.error('[bot] balance API failed', error);
      const details = error.body ? ` (서버 응답: ${error.body})` : '';
      await message.reply(`밸런스 계산에 실패했어요.${details}`);
    }
    return;
  }

  if (content.startsWith('!rank')) {
    const parts = content.split(/\s+/).slice(1);
    const limit = parts.length ? Number(parts[0]) : undefined;

    try {
      const { players } = await fetchRanking(limit);
      if (!players.length) {
        await message.reply('아직 등록된 플레이어가 없어요. 경기 기록을 먼저 추가해 주세요.');
        return;
      }

      const description = players
        .map((p) => `#${p.rank} ${p.riotTag} — ${p.mmr.toFixed(1)}점 (${p.wins}승 ${p.losses}패 / ${p.games}경기)`)
        .join('\n');

      const embed = new EmbedBuilder()
        .setColor(0x6fa8ff)
        .setTitle('🏆 롤다방 MMR 랭킹')
        .setDescription(description)
        .setTimestamp(new Date());

      await message.reply({ embeds: [embed] });
    } catch (error) {
      console.error('[bot] !rank failed', error);
      const details = error.body ? ` (서버 응답: ${error.body})` : '';
      await message.reply(`랭킹 정보를 가져오지 못했어요.${details}`);
    }
    return;
  }

  if (content.startsWith('!debug')) {
    try {
      const summary = await fetchDebugSummary();
      const last = summary.lastMatch
        ? `최근 경기: ${summary.lastMatch.match_id} (${summary.lastMatch.winner}팀, ${summary.lastMatch.played_at})`
        : '최근 경기 없음';
      await message.reply(`플레이어 ${summary.players}명, 경기 ${summary.matches}건\n${last}`);
    } catch (error) {
      console.error('[bot] !debug failed', error);
      await message.reply('디버그 정보를 가져오지 못했어요.');
    }
    return;
  }

  if (content.startsWith('!history')) {
    const parts = content.split(/\s+/).slice(1);
    const limit = parts.length ? Number(parts[0]) : undefined;
    try {
      const { matches } = await fetchRecentMatches(limit);
      if (!matches.length) {
        await message.reply('등록된 경기 기록이 아직 없습니다. `/record` 명령으로 첫 경기를 기록해 보세요.');
        return;
      }
      const embed = buildHistoryEmbed(matches, limit || matches.length);
      await message.reply({ embeds: [embed] });
    } catch (error) {
      console.error('[bot] !history failed', error);
      const details = error.body ? ` (서버 응답: ${error.body})` : '';
      await message.reply(`경기 기록을 불러오지 못했어요.${details}`);
    }
    return;
  }

  if (content.startsWith('!match')) {
    const matchId = content.split(/\s+/)[1];
    if (!matchId) {
      await message.reply('사용법: `!match match-id`');
      return;
    }
    try {
      const match = await fetchMatchDetail(matchId);
      const embed = buildMatchEmbed(match);
      await message.reply({ embeds: [embed] });
    } catch (error) {
      console.error('[bot] !match failed', error);
      if (error.status === 404) {
        await message.reply('해당 match_id를 찾을 수 없어요. 입력한 값을 다시 확인해 주세요.');
        return;
      }
      const details = error.body ? ` (서버 응답: ${error.body})` : '';
      await message.reply(`경기 정보를 불러오지 못했어요.${details}`);
    }
    return;
  }

  if (content.startsWith('!player')) {
    const raw = content.replace('!player', '').trim();
    if (!raw) {
      await message.reply('사용법: `!player 닉네임#태그 [최근경기수]`');
      return;
    }
    const tokens = raw.split(/\s+/);
    let matchLimit = undefined;
    const maybeLimit = Number(tokens[tokens.length - 1]);
    if (tokens.length > 1 && !Number.isNaN(maybeLimit)) {
      matchLimit = maybeLimit;
      tokens.pop();
    }
    const tag = tokens.join(' ').trim();
    if (!tag.includes('#')) {
      await message.reply('`닉네임#태그` 형식으로 입력해 주세요. 예: `!player 홍길동#KR1 5`');
      return;
    }
    try {
      const { players } = await fetchPlayerStats([tag], { includeMatches: true, matchLimit });
      if (!players.length) {
        await message.reply('해당 플레이어를 찾을 수 없어요. 먼저 경기를 기록해 주세요.');
        return;
      }
      const player = players[0];
      const embed = new EmbedBuilder()
        .setColor(0x6fa8ff)
        .setTitle(`👤 ${player.riotTag}`)
        .setDescription(`MMR ${player.mmr.toFixed(1)}점 · ${player.wins}승 ${player.losses}패 (${player.games}경기)`)
        .addFields({
          name: '최근 경기',
          value: formatPlayerMatches(player.matches, matchLimit || 5)
        })
        .setTimestamp(new Date());

      await message.reply({ embeds: [embed] });
    } catch (error) {
      console.error('[bot] !player failed', error);
      const details = error.body ? ` (서버 응답: ${error.body})` : '';
      await message.reply(`플레이어 정보를 불러오지 못했어요.${details}`);
    }
    return;
  }

  if (content.startsWith('!team')) {
    const [, namePart, membersPart, seedPart] = content.match(/^!team\s+([^|]+)\|([^|]+)(?:\|(.*))?$/i) || [];
    if (!namePart || !membersPart) {
      await message.reply('사용법: `!team 팀이름 | 닉#태그, 닉#태그 | 시드=1300` (시드는 선택)');
      return;
    }

    const name = namePart.trim();
    const members = parsePlayerTags(membersPart);
    if (!members.length || members.length > 6) {
      await message.reply('팀 멤버는 1명 이상 6명 이하로 입력해 주세요.');
      return;
    }

    const seedMatch = seedPart ? seedPart.match(/([0-9]{3,4})/) : null;
    const seedMmr = seedMatch ? Number(seedMatch[1]) : undefined;

    try {
      const result = await registerTeamViaGateway({ name, members, seedMmr });
      const seeded = seedMmr ? `\n시드 MMR: ${seedMmr}` : '';
      await message.reply(`팀 등록 완료: ${result.name}\n${result.members.map((m) => `• ${m}`).join('\n')}${seeded}`);
    } catch (error) {
      console.error('[bot] !team failed', error);
      const details = error.body ? ` (서버 응답: ${error.body})` : '';
      await message.reply(`팀 등록에 실패했어요.${details}`);
    }
  }
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  if (interaction.commandName === 'balance') {
    const rawInput = interaction.options.getString('players') || '';
    const tags = parsePlayerTags(rawInput);

    if (tags.length < 2) {
      await interaction.reply({
        content: '플레이어가 2명 이상이어야 팀을 나눌 수 있어요. 옵션 `players`에 플레이어 목록을 입력해 주세요.',
        ephemeral: true
      });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      const balance = await requestBalance(tags);
      const embed = buildBalanceEmbed(balance);
      await interaction.followUp({ embeds: [embed], ephemeral: true });
    } catch (error) {
      console.error('[bot] /balance failed', error);
      const details = error.body ? `\n서버 응답: ${error.body}` : '';
      await interaction.followUp({
        content: `밸런스 계산에 실패했어요.${details}`,
        ephemeral: true
      });
    }
    return;
  }

  if (interaction.commandName === 'record') {
    const winner = interaction.options.getString('winner');
    const teamARaw = interaction.options.getString('team_a');
    const teamBRaw = interaction.options.getString('team_b');
    const matchId = interaction.options.getString('match_id') || undefined;
    const notes = interaction.options.getString('notes') || undefined;

    const teamA = parsePlayerTags(teamARaw || '');
    const teamB = parsePlayerTags(teamBRaw || '');

    if (!teamA.length || !teamB.length) {
      await interaction.reply({ content: '팀 A와 팀 B 모두 최소 1명의 플레이어가 필요해요.', ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      const result = await recordMatchViaGateway({
        matchId,
        winner,
        teamA,
        teamB,
        notes,
        playedAt: new Date().toISOString()
      });

      const summary = result.updatedPlayers
        .map((p) => `• ${p.riotTag}: ${p.previousMmr.toFixed(1)} → ${p.mmr.toFixed(1)} (${p.delta >= 0 ? '+' : ''}${p.delta.toFixed(1)})`)
        .join('\n');

      await interaction.followUp({
        content: `경기 \`${result.matchId}\` 기록 완료!\n${summary}`,
        ephemeral: true
      });
    } catch (error) {
      console.error('[bot] /record failed', error);
      const details = error.body ? `\n서버 응답: ${error.body}` : '';
      const message = error.status === 409
        ? '이미 존재하는 match_id 입니다. 다른 match_id를 지정해 주세요.'
        : `경기 기록에 실패했어요.${details}`;
      await interaction.followUp({ content: message, ephemeral: true });
    }
    return;
  }

  if (interaction.commandName === 'ranking') {
    const limit = interaction.options.getInteger('limit') || undefined;
    await interaction.deferReply({ ephemeral: true });
    try {
      const { players } = await fetchRanking(limit);
      if (!players.length) {
        await interaction.followUp({ content: '아직 경기 데이터가 없어 랭킹을 계산할 수 없어요.', ephemeral: true });
        return;
      }
      const lines = players
        .map((p) => `#${p.rank} ${p.riotTag} — ${p.mmr.toFixed(1)}점 (${p.wins}승 ${p.losses}패 / ${p.games}경기)`)
        .join('\n');
      await interaction.followUp({
        embeds: [
          new EmbedBuilder()
            .setColor(0x6fa8ff)
            .setTitle('🏆 롤다방 MMR 랭킹')
            .setDescription(lines)
            .setTimestamp(new Date())
        ],
        ephemeral: true
      });
    } catch (error) {
      console.error('[bot] /ranking failed', error);
      const details = error.body ? `\n서버 응답: ${error.body}` : '';
      await interaction.followUp({ content: `랭킹 정보를 가져오지 못했어요.${details}`, ephemeral: true });
    }
    return;
  }

  if (interaction.commandName === 'history') {
    const limit = interaction.options.getInteger('limit') || undefined;
    await interaction.deferReply({ ephemeral: false });
    try {
      const { matches } = await fetchRecentMatches(limit);
      if (!matches.length) {
        await interaction.editReply('등록된 경기 기록이 아직 없습니다. `/record` 명령으로 첫 경기를 기록해 보세요.');
        return;
      }
      const embed = buildHistoryEmbed(matches, limit || matches.length);
      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      console.error('[bot] /history failed', error);
      const details = error.body ? `\n서버 응답: ${error.body}` : '';
      await interaction.editReply({ content: `경기 기록을 불러오지 못했어요.${details}` });
    }
    return;
  }

  if (interaction.commandName === 'match') {
    const matchId = interaction.options.getString('match_id');
    await interaction.deferReply({ ephemeral: false });
    try {
      const match = await fetchMatchDetail(matchId);
      const embed = buildMatchEmbed(match);
      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      console.error('[bot] /match failed', error);
      if (error.status === 404) {
        await interaction.editReply({ content: '해당 match_id를 찾을 수 없어요. 입력한 값을 다시 확인해 주세요.' });
        return;
      }
      const details = error.body ? `\n서버 응답: ${error.body}` : '';
      await interaction.editReply({ content: `경기 정보를 불러오지 못했어요.${details}` });
    }
    return;
  }

  if (interaction.commandName === 'player') {
    const tag = interaction.options.getString('tag');
    const matchLimit = interaction.options.getInteger('match_limit') || undefined;
    await interaction.deferReply({ ephemeral: true });
    try {
      const { players } = await fetchPlayerStats([tag], { includeMatches: true, matchLimit });
      if (!players.length) {
        await interaction.editReply({ content: '해당 플레이어를 찾을 수 없어요. 먼저 경기를 기록해 주세요.' });
        return;
      }
      const player = players[0];
      const embed = new EmbedBuilder()
        .setColor(0x6fa8ff)
        .setTitle(`👤 ${player.riotTag}`)
        .setDescription(`MMR ${player.mmr.toFixed(1)}점 · ${player.wins}승 ${player.losses}패 (${player.games}경기)`)
        .addFields({
          name: '최근 경기',
          value: formatPlayerMatches(player.matches, matchLimit || 5)
        })
        .setTimestamp(new Date());
      await interaction.editReply({ embeds: [embed] });
    } catch (error) {
      console.error('[bot] /player failed', error);
      const details = error.body ? `\n서버 응답: ${error.body}` : '';
      await interaction.editReply({ content: `플레이어 정보를 불러오지 못했어요.${details}` });
    }
    return;
  }

  if (interaction.commandName === 'teamregister') {
    const name = interaction.options.getString('name');
    const membersRaw = interaction.options.getString('members');
    const seedMmr = interaction.options.getNumber('seed_mmr') ?? undefined;
    const members = parsePlayerTags(membersRaw || '');

    if (!members.length) {
      await interaction.reply({ content: '팀 멤버를 한 명 이상 입력해 주세요.', ephemeral: true });
      return;
    }
    if (members.length > 6) {
      await interaction.reply({ content: '한 팀에는 최대 6명까지 등록할 수 있어요.', ephemeral: true });
      return;
    }

    await interaction.deferReply({ ephemeral: true });

    try {
      const result = await registerTeamViaGateway({ name, members, seedMmr });
      const footerText = seedMmr != null
        ? `등록 인원 ${result.members.length}명 · 시드 ${seedMmr}`
        : `등록 인원 ${result.members.length}명`;
      await interaction.followUp({
        embeds: [
          new EmbedBuilder()
            .setColor(0x6fa8ff)
            .setTitle(`✅ 팀 등록 완료: ${result.name}`)
            .setDescription(result.members.map((m) => `• ${m}`).join('\n'))
            .setFooter({ text: footerText })
        ],
        ephemeral: true
      });
    } catch (error) {
      console.error('[bot] /teamregister failed', error);
      const details = error.body ? `\n서버 응답: ${error.body}` : '';
      await interaction.followUp({ content: `팀 등록에 실패했습니다.${details}`, ephemeral: true });
    }
    return;
  }

  if (interaction.commandName === 'debug') {
    await interaction.deferReply({ ephemeral: true });
    try {
      const data = await fetchDebugSummary();
      const lines = [
        `플레이어 수: ${data.players}`,
        `경기 수: ${data.matches}`
      ];
      if (data.lastMatch) {
        lines.push(`최근 경기: ${data.lastMatch.match_id} (${data.lastMatch.winner}팀, ${data.lastMatch.played_at})`);
      }
      await interaction.followUp({ content: lines.join('\n'), ephemeral: true });
    } catch (error) {
      console.error('[bot] /debug failed', error);
      await interaction.followUp({ content: '디버그 정보를 가져오지 못했어요.', ephemeral: true });
    }
  }
});

client.login(TOKEN);

