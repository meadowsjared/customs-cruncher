import { sql } from './db'
import { computeHeroDrillStats, type HeroDrillStats, type RawDrillMatchInput } from './heroProfile'

export interface PlayerSearchItem {
  rowId: number
  battleTag: string
  isPrimary: boolean
}

export interface PlayerProfileTopHero {
  hero: string
  games: number
  wins: number
  winRatePct: number
}

export interface PlayerProfileSummary {
  rowId: number
  battleTag: string
  name: string
  tag: string
  allTags: string[]
  mmr?: number | null
  aramMmr?: number | null
  aramBaseMmr?: number | null
  aramGames?: number | null
  aramWinRate?: number | null
  baseMmr?: number | null
  adjustment?: number | null
  role?: string | null
  totalMatches: number
  wins: number
  losses: number
  winRatePct: number
  overallKda: number
  totalKills: number
  totalAssists: number
  totalDeaths: number
  avgHeroDamage: number
  avgSiegeDamage: number
  avgHealing: number
  avgDamageTaken: number
  avgXp: number
  topHeroes: PlayerProfileTopHero[]
  highestWinRateHeroes: PlayerProfileTopHero[]
}

export interface PlayerMatchTalents {
  Tier1Choice?: string
  Tier2Choice?: string
  Tier3Choice?: string
  Tier4Choice?: string
  Tier5Choice?: string
  Tier6Choice?: string
  Tier7Choice?: string
}

export interface PlayerProfileMatch {
  replay_id: number
  date: string
  map: string
  hero: string
  battle_tag?: string
  account_owner_name?: string | null
  account_owner_tag?: string | null
  account_owner_row_id?: number | null
  guild_id?: string | null
  win: boolean
  kda: number
  solo_kills: number
  assists: number
  deaths: number
  hero_damage: number
  siege_damage: number
  healing: number
  self_healing: number
  damage_taken: number
  xp_contribution: number
  length: number
  talents: PlayerMatchTalents | null
  mmr_delta?: number | null
  is_rated?: boolean | null
}

export interface PlayerHeroSpecificStats {
  hero: string
  total: number
  wins: number
  losses: number
  winRatePct: number
  kda: number
  totalKills: number
  totalAssists: number
  totalDeaths: number
  avgHeroDamage: number
  avgSiegeDamage: number
  avgHealing: number
  avgDamageTaken: number
  drillStats?: HeroDrillStats
}

export interface PlayerPaginationInfo {
  page: number
  limit: number
  total: number
  totalPages: number
}

export interface PlayerProfileOptions {
  page?: number
  limit?: number
  outcome?: 'all' | 'win' | 'loss'
  heroSearch?: string
  scopeLimit?: number
  accounts?: string[]
  guildId?: string
  mode?: 'standard' | 'aram' | 'quick_match'
  teammateSort?: 'games' | 'wr'
  teammateAsc?: boolean
  opponentSort?: 'games' | 'wr'
  opponentAsc?: boolean
}

export interface PlayerMmrHistoryPoint {
  replayId: number
  date: string
  mmr: number
  preMmr: number
  delta: number
  isRated: boolean
  hero?: string
  win?: boolean
  map?: string
}

export interface PlayerAccountOption {
  tag: string
  games: number
}

export interface PlayerMapStat {
  map: string
  games: number
  wins: number
  losses: number
  winRatePct: number
  avgKda: number
  avgLength: number
}

export interface PlayerRelationStat {
  name: string
  battleTag: string
  rowId: number | null
  games: number
  wins: number
  losses: number
  winRatePct: number
}

export interface PlayerPerformancePoint {
  replayId: number
  date: string
  hero: string
  map: string
  win: boolean
  kda: number
  deaths: number
  dpm: number
}

export interface PlayerProfileResult {
  player: PlayerProfileSummary
  matches: PlayerProfileMatch[]
  pagination: PlayerPaginationInfo
  heroStats?: PlayerHeroSpecificStats | null
  availableAccounts?: PlayerAccountOption[]
  mmrHistory?: PlayerMmrHistoryPoint[]
  aramMmrHistory?: PlayerMmrHistoryPoint[]
  mapStats?: PlayerMapStat[]
  teammates?: PlayerRelationStat[]
  opponents?: PlayerRelationStat[]
  performanceHistory?: PlayerPerformancePoint[]
}

interface HotsAccountLookupRow {
  id: number
  discord_id: string | null
  hots_battle_tag: string
}

interface ReplayStatsMatchRow {
  replay_id: number
  date: Date
  map: string
  hero: string
  hots_battle_tag: string
  account_owner_name: string | null
  account_owner_tag: string | null
  account_owner_row_id: number | null
  guild_id: string | null
  win: boolean
  kda: number
  solo_kills: number
  assists: number
  deaths: number
  hero_damage: number
  siege_damage: number
  healing: number
  self_healing: number
  damage_taken: number
  xp_contribution: number
  length: number
  talents: PlayerMatchTalents | null
  mmr_delta: number | null
  is_rated: boolean | null
}

export async function searchPlayers(query: string, limit = 12): Promise<PlayerSearchItem[]> {
  const trimmed = query.trim()
  if (!trimmed) return []

  const searchPattern = `%${trimmed.toLowerCase()}%`
  return await sql<PlayerSearchItem[]>`
    SELECT id as "rowId", hots_battle_tag as "battleTag", is_primary as "isPrimary"
    FROM hots_accounts
    WHERE LOWER(hots_battle_tag) LIKE ${searchPattern}
    ORDER BY is_primary DESC, id ASC
    LIMIT ${limit}
  `
}

export async function getPlayerProfile(
  identifier: string,
  heroFilter?: string,
  options?: PlayerProfileOptions
): Promise<PlayerProfileResult | null> {
  const decoded = decodeURIComponent(identifier).trim()
  if (!decoded) return null

  const rowId = parseInt(decoded, 10)
  let primaryAccount: HotsAccountLookupRow | undefined

  if (!isNaN(rowId) && String(rowId) === decoded) {
    // Numeric rowId lookup (e.g. /player/332)
    const rows = await sql<HotsAccountLookupRow[]>`
      SELECT id, discord_id, hots_battle_tag
      FROM hots_accounts
      WHERE id = ${rowId}
      LIMIT 1
    `
    primaryAccount = rows[0]
  } else if (decoded.startsWith('1-Hero-') || decoded.startsWith('2-Hero-') || decoded.startsWith('98-Hero-')) {
    // ToonHandle lookup (e.g. 1-Hero-1-4851729)
    const statsRow = await sql<{ hots_battle_tag: string }[]>`
      SELECT hots_battle_tag
      FROM mv_replay_player_stats
      WHERE toon_handle = ${decoded}
      LIMIT 1
    `
    if (statsRow.length > 0) {
      const rows = await sql<HotsAccountLookupRow[]>`
        SELECT id, discord_id, hots_battle_tag
        FROM hots_accounts
        WHERE LOWER(hots_battle_tag) = LOWER(${statsRow[0].hots_battle_tag})
          AND owner_discord_id IS NULL
        LIMIT 1
      `
      primaryAccount = rows[0]
      if (!primaryAccount) {
        primaryAccount = { id: 0, discord_id: null, hots_battle_tag: statsRow[0].hots_battle_tag }
      }
    }
  } else {
    // BattleTag lookup (e.g. Bandayd-1631 or Bandayd#1631 or Bandayd)
    const normalized = decoded.replace(/-/g, '#')
    if (normalized.includes('#')) {
      const rows = await sql<HotsAccountLookupRow[]>`
        SELECT id, discord_id, hots_battle_tag
        FROM hots_accounts
        WHERE LOWER(hots_battle_tag) = LOWER(${normalized})
          AND owner_discord_id IS NULL
        LIMIT 1
      `
      primaryAccount = rows[0]
    } else {
      const rows = await sql<HotsAccountLookupRow[]>`
        SELECT id, discord_id, hots_battle_tag
        FROM hots_accounts
        WHERE LOWER(hots_battle_tag) LIKE LOWER(${normalized + '#%'})
          AND owner_discord_id IS NULL
        ORDER BY is_primary DESC, id ASC
        LIMIT 1
      `
      primaryAccount = rows[0]
    }
  }

  // Fallback: Check mv_replay_player_stats if not in hots_accounts
  if (!primaryAccount) {
    const fallback = decoded.replace(/-/g, '#')
    const statsRow = await sql<{ hots_battle_tag: string }[]>`
      SELECT hots_battle_tag
      FROM mv_replay_player_stats
      WHERE LOWER(hots_battle_tag) = LOWER(${fallback})
         OR LOWER(hots_battle_tag) LIKE LOWER(${fallback + '#%'})
      LIMIT 1
    `
    if (statsRow.length > 0) {
      primaryAccount = { id: 0, discord_id: null, hots_battle_tag: statsRow[0].hots_battle_tag }
    }
  }

  if (!primaryAccount) return null

  // Collect owned accounts for the player without exposing their discord_id
  let allTags = [primaryAccount.hots_battle_tag]
  if (primaryAccount.discord_id) {
    const linked = await sql<{ hots_battle_tag: string }[]>`
      SELECT hots_battle_tag
      FROM hots_accounts
      WHERE discord_id = ${primaryAccount.discord_id}
        AND owner_discord_id IS NULL
    `
    if (linked.length > 0) {
      allTags = Array.from(new Set(linked.map(r => r.hots_battle_tag)))
    }
  }

  const ownedTagList = allTags.map(t => t.toLowerCase())
  const requestedAccounts = Array.from(
    new Set((options?.accounts ?? []).map(a => a.trim().toLowerCase()).filter(Boolean))
  )
  const MODE_ARAM_MAPS = ['Silver City', 'Lost Cavern', 'Braxis Outpost', 'Industrial District']
  const guildId = options?.guildId?.trim() || null
  const mode = options?.mode
  const discordId = primaryAccount.discord_id

  const buildOwnershipCondition = (includeAccountFilter: boolean) => sql`
    (
      ${discordId ? sql`sub.substitute_discord_id = ${discordId} OR ` : sql``}
      (
        LOWER(s.hots_battle_tag) IN ${sql(ownedTagList)}
        AND sub.substitute_discord_id IS NULL
      )
    )
    ${includeAccountFilter && requestedAccounts.length > 0 ? sql`AND LOWER(s.hots_battle_tag) IN ${sql(requestedAccounts)}` : sql``}
    ${guildId === 'unassigned' ? sql`AND r.guild_id IS NULL` : guildId ? sql`AND r.guild_id = ${guildId}` : sql``}
    ${
      mode === 'aram'
        ? sql`AND (s.mode IN (50031, 50101) OR s.map = ANY(${MODE_ARAM_MAPS}))`
        : mode === 'standard'
          ? sql`AND s.mode = -1 AND NOT (s.map = ANY(${MODE_ARAM_MAPS}))`
          : mode === 'quick_match'
            ? sql`AND s.mode = 50021 AND r.guild_id IS NOT NULL`
            : sql``
    }
  `

  const page = Math.max(1, options?.page ?? 1)
  const limit = Math.max(1, Math.min(100, options?.limit ?? 15))
  const offset = (page - 1) * limit
  const scopeLimit = options?.scopeLimit && options.scopeLimit > 0 ? options.scopeLimit : null
  const outcome = options?.outcome === 'win' || options?.outcome === 'loss' ? options.outcome : null
  const normHero = (heroFilter || '').trim() ? (heroFilter || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '') : null
  const heroSearchClean = (options?.heroSearch || '').trim() ? (options?.heroSearch || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '') : null

  // 1. Unified aggregate stats scoped to the requested match sample & filters
  const summaryAggRow = await sql<Array<{
    total_matches: string
    wins: string | null
    total_kills: string | null
    total_assists: string | null
    total_deaths: string | null
    avg_kda: number | null
    avg_hero_damage: number | null
    avg_siege_damage: number | null
    avg_healing: number | null
    avg_damage_taken: number | null
    avg_xp: number | null
  }>>`
    WITH scoped_matches AS (
      SELECT s.*
      FROM mv_replay_player_stats s
      JOIN replays r ON r.id = s.replay_id
      LEFT JOIN LATERAL (
        SELECT a.substitute_discord_id
        FROM account_substitutions a
        WHERE a.replay_id = s.replay_id
          AND LOWER(a.hots_battle_tag) = LOWER(s.hots_battle_tag)
        ORDER BY a.id DESC
        LIMIT 1
      ) sub ON TRUE
      WHERE (s.mode = -1 OR r.guild_id IS NOT NULL)
        AND ${buildOwnershipCondition(true)}
      ORDER BY s.date DESC
      LIMIT ${scopeLimit}
    ),
    filtered_matches AS (
      SELECT *
      FROM scoped_matches
      WHERE 1=1
        ${normHero ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') = ${normHero}` : sql``}
        ${heroSearchClean ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') LIKE ${'%' + heroSearchClean + '%'}` : sql``}
        ${outcome === 'win' ? sql`AND win = true` : outcome === 'loss' ? sql`AND win = false` : sql``}
    )
    SELECT
      COUNT(*) as total_matches,
      SUM(CASE WHEN win THEN 1 ELSE 0 END) as wins,
      SUM(solo_kills) as total_kills,
      SUM(assists) as total_assists,
      SUM(deaths) as total_deaths,
      AVG(kda) as avg_kda,
      AVG(hero_damage) as avg_hero_damage,
      AVG(siege_damage) as avg_siege_damage,
      AVG(COALESCE(healing, 0) + COALESCE(self_healing, 0)) as avg_healing,
      AVG(damage_taken) as avg_damage_taken,
      AVG(xp_contribution) as avg_xp
    FROM filtered_matches
  `

  const totalMatches = Number(summaryAggRow[0]?.total_matches) || 0
  const wins = Number(summaryAggRow[0]?.wins) || 0
  const totalKills = Number(summaryAggRow[0]?.total_kills) || 0
  const totalAssists = Number(summaryAggRow[0]?.total_assists) || 0
  const totalDeaths = Number(summaryAggRow[0]?.total_deaths) || 0
  const losses = totalMatches - wins
  const winRatePct = totalMatches > 0 ? Number(((wins / totalMatches) * 100).toFixed(1)) : 0
  const overallKda = totalMatches > 0 ? Number((Number(summaryAggRow[0]?.avg_kda) || 0).toFixed(2)) : 0
  const avgHeroDamage = totalMatches > 0 ? Math.round(Number(summaryAggRow[0]?.avg_hero_damage) || 0) : 0
  const avgSiegeDamage = totalMatches > 0 ? Math.round(Number(summaryAggRow[0]?.avg_siege_damage) || 0) : 0
  const avgHealing = totalMatches > 0 ? Math.round(Number(summaryAggRow[0]?.avg_healing) || 0) : 0
  const avgDamageTaken = totalMatches > 0 ? Math.round(Number(summaryAggRow[0]?.avg_damage_taken) || 0) : 0
  const avgXp = totalMatches > 0 ? Math.round(Number(summaryAggRow[0]?.avg_xp) || 0) : 0

  // 2. Hero breakdown within active filters.
  // When scopeLimit (Last X Matches) is active, evaluate across all matching games
  // and require at least scopeLimit games for Most Played / Highest Winrate strips.
  const allHeroStatsRows = await sql<Array<{
    hero: string
    games: string
    wins: string
  }>>`
    WITH filtered_matches AS (
      SELECT s.*
      FROM mv_replay_player_stats s
      JOIN replays r ON r.id = s.replay_id
      LEFT JOIN LATERAL (
        SELECT a.substitute_discord_id
        FROM account_substitutions a
        WHERE a.replay_id = s.replay_id
          AND LOWER(a.hots_battle_tag) = LOWER(s.hots_battle_tag)
        ORDER BY a.id DESC
        LIMIT 1
      ) sub ON TRUE
      WHERE (s.mode = -1 OR r.guild_id IS NOT NULL)
        AND ${buildOwnershipCondition(true)}
        ${normHero ? sql`AND REGEXP_REPLACE(LOWER(s.hero), '[^a-z0-9]', '', 'g') = ${normHero}` : sql``}
        ${heroSearchClean ? sql`AND REGEXP_REPLACE(LOWER(s.hero), '[^a-z0-9]', '', 'g') LIKE ${'%' + heroSearchClean + '%'}` : sql``}
        ${outcome === 'win' ? sql`AND s.win = true` : outcome === 'loss' ? sql`AND s.win = false` : sql``}
    )
    SELECT
      hero,
      COUNT(*) as games,
      SUM(CASE WHEN win THEN 1 ELSE 0 END) as wins
    FROM filtered_matches
    GROUP BY hero
    ORDER BY COUNT(*) DESC, SUM(CASE WHEN win THEN 1 ELSE 0 END) DESC
  `

  const allHeroStats: PlayerProfileTopHero[] = allHeroStatsRows.map(r => {
    const g = Number(r.games) || 0
    const w = Number(r.wins) || 0
    return {
      hero: r.hero,
      games: g,
      wins: w,
      winRatePct: g > 0 ? Number(((w / g) * 100).toFixed(1)) : 0,
    }
  })

  const eligibleHeroes = scopeLimit ? allHeroStats.filter(h => h.games >= scopeLimit) : allHeroStats
  const topHeroes = eligibleHeroes.slice(0, 5)

  let eligibleForWinrate = eligibleHeroes
  if (!scopeLimit) {
    eligibleForWinrate = allHeroStats.filter(h => h.games >= 3)
    if (eligibleForWinrate.length < 3) {
      eligibleForWinrate = allHeroStats.filter(h => h.games >= 2)
    }
    if (eligibleForWinrate.length < 3) {
      eligibleForWinrate = allHeroStats
    }
  }

  const highestWinRateHeroes = [...eligibleForWinrate]
    .sort((a, b) => b.winRatePct - a.winRatePct || b.games - a.games)
    .slice(0, 5)

  // Map Win-Rate Breakdown + Teammates / Rivals + Performance Trend within active scope & filters
  const [mapStatsRows, relationRows, perfRows] = await Promise.all([
    sql<Array<{
      map: string
      games: number
      wins: number
      avg_kda: number
      avg_length: number
    }>>`
      WITH scoped_matches AS (
        SELECT s.*
        FROM mv_replay_player_stats s
        JOIN replays r ON r.id = s.replay_id
        LEFT JOIN LATERAL (
          SELECT a.substitute_discord_id
          FROM account_substitutions a
          WHERE a.replay_id = s.replay_id
            AND LOWER(a.hots_battle_tag) = LOWER(s.hots_battle_tag)
          ORDER BY a.id DESC
          LIMIT 1
        ) sub ON TRUE
        WHERE (s.mode = -1 OR r.guild_id IS NOT NULL)
          AND ${buildOwnershipCondition(true)}
        ORDER BY s.date DESC
        LIMIT ${scopeLimit}
      ),
      filtered_matches AS (
        SELECT *
        FROM scoped_matches
        WHERE 1=1
          ${normHero ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') = ${normHero}` : sql``}
          ${heroSearchClean ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') LIKE ${'%' + heroSearchClean + '%'}` : sql``}
          ${outcome === 'win' ? sql`AND win = true` : outcome === 'loss' ? sql`AND win = false` : sql``}
      )
      SELECT
        map,
        COUNT(*)::int AS games,
        SUM(CASE WHEN win THEN 1 ELSE 0 END)::int AS wins,
        ROUND(AVG(kda)::numeric, 2)::double precision AS avg_kda,
        ROUND(AVG(length)::numeric, 0)::int AS avg_length
      FROM filtered_matches
      GROUP BY map
      ORDER BY COUNT(*) DESC, SUM(CASE WHEN win THEN 1 ELSE 0 END) DESC
    `,
    sql<Array<{
      is_teammate: boolean
      name: string
      battle_tag: string
      row_id: number | null
      games: number
      wins: number
    }>>`
      WITH scoped_matches AS (
        SELECT s.*
        FROM mv_replay_player_stats s
        JOIN replays r ON r.id = s.replay_id
        LEFT JOIN LATERAL (
          SELECT a.substitute_discord_id
          FROM account_substitutions a
          WHERE a.replay_id = s.replay_id
            AND LOWER(a.hots_battle_tag) = LOWER(s.hots_battle_tag)
          ORDER BY a.id DESC
          LIMIT 1
        ) sub ON TRUE
        WHERE (s.mode = -1 OR r.guild_id IS NOT NULL)
          AND ${buildOwnershipCondition(true)}
        ORDER BY s.date DESC
        LIMIT ${scopeLimit}
      ),
      filtered_matches AS (
        SELECT *
        FROM scoped_matches
        WHERE 1=1
          ${normHero ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') = ${normHero}` : sql``}
          ${heroSearchClean ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') LIKE ${'%' + heroSearchClean + '%'}` : sql``}
          ${outcome === 'win' ? sql`AND win = true` : outcome === 'loss' ? sql`AND win = false` : sql``}
      )
      SELECT
        (other.win = f.win) AS is_teammate,
        COALESCE(
          MAX(CASE WHEN ha.is_primary THEN split_part(ha.hots_battle_tag, '#', 1) END),
          MAX(split_part(ha.hots_battle_tag, '#', 1)),
          MAX(other.player_name)
        ) AS name,
        COALESCE(
          MAX(CASE WHEN ha.is_primary THEN ha.hots_battle_tag END),
          MAX(ha.hots_battle_tag),
          MAX(other.hots_battle_tag)
        ) AS battle_tag,
        COALESCE(
          MAX(CASE WHEN ha.is_primary THEN ha.id END),
          MIN(ha.id)
        )::int AS row_id,
        COUNT(DISTINCT f.replay_id)::int AS games,
        SUM(CASE WHEN f.win THEN 1 ELSE 0 END)::int AS wins
      FROM filtered_matches f
      JOIN mv_replay_player_stats other
        ON other.replay_id = f.replay_id
       AND LOWER(other.hots_battle_tag) <> LOWER(f.hots_battle_tag)
      LEFT JOIN hots_accounts ha
        ON LOWER(ha.hots_battle_tag) = LOWER(other.hots_battle_tag)
       AND ha.owner_discord_id IS NULL
      WHERE COALESCE(ha.discord_id, 'toon_' || other.toon_handle) <> COALESCE(${primaryAccount.discord_id ?? null}, 'toon_' || f.toon_handle)
      GROUP BY
        (other.win = f.win),
        COALESCE('discord_' || ha.discord_id, 'toon_' || other.toon_handle)
      HAVING COUNT(DISTINCT f.replay_id) >= 2
      ORDER BY COUNT(DISTINCT f.replay_id) DESC, SUM(CASE WHEN f.win THEN 1 ELSE 0 END) DESC
    `,
    sql<Array<{
      replay_id: number
      date: Date | string
      hero: string
      map: string
      win: boolean
      kda: number
      deaths: number
      dpm: number
    }>>`
      WITH scoped_matches AS (
        SELECT s.*
        FROM mv_replay_player_stats s
        JOIN replays r ON r.id = s.replay_id
        LEFT JOIN LATERAL (
          SELECT a.substitute_discord_id
          FROM account_substitutions a
          WHERE a.replay_id = s.replay_id
            AND LOWER(a.hots_battle_tag) = LOWER(s.hots_battle_tag)
          ORDER BY a.id DESC
          LIMIT 1
        ) sub ON TRUE
        WHERE (s.mode = -1 OR r.guild_id IS NOT NULL)
          AND ${buildOwnershipCondition(true)}
        ORDER BY s.date DESC
        LIMIT ${scopeLimit}
      ),
      filtered_matches AS (
        SELECT *
        FROM scoped_matches
        WHERE 1=1
          ${normHero ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') = ${normHero}` : sql``}
          ${heroSearchClean ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') LIKE ${'%' + heroSearchClean + '%'}` : sql``}
          ${outcome === 'win' ? sql`AND win = true` : outcome === 'loss' ? sql`AND win = false` : sql``}
      )
      SELECT replay_id, date, hero, map, win, kda, deaths, dpm
      FROM filtered_matches
      ORDER BY date ASC
    `,
  ])

  const mapStats: PlayerMapStat[] = mapStatsRows.map((r) => {
    const g = Number(r.games) || 0
    const w = Number(r.wins) || 0
    return {
      map: r.map,
      games: g,
      wins: w,
      losses: g - w,
      winRatePct: g > 0 ? Number(((w / g) * 100).toFixed(1)) : 0,
      avgKda: Number(r.avg_kda) || 0,
      avgLength: Number(r.avg_length) || 0,
    }
  })

  const allAllies: PlayerRelationStat[] = []
  const allOpponents: PlayerRelationStat[] = []
  for (const r of relationRows) {
    const g = Number(r.games) || 0
    const w = Number(r.wins) || 0
    const item: PlayerRelationStat = {
      name: r.name,
      battleTag: r.battle_tag,
      rowId: r.row_id != null ? Number(r.row_id) : null,
      games: g,
      wins: w,
      losses: g - w,
      winRatePct: g > 0 ? Number(((w / g) * 100).toFixed(1)) : 0,
    }
    if (r.is_teammate) {
      allAllies.push(item)
    } else {
      allOpponents.push(item)
    }
  }

  function sortRelations(
    list: PlayerRelationStat[],
    sortKey: 'games' | 'wr',
    asc: boolean
  ): PlayerRelationStat[] {
    const dir = asc ? 1 : -1
    let pool = list
    if (sortKey === 'wr') {
      const min3 = list.filter(i => i.games >= 3)
      if (min3.length >= 3) pool = min3
    }
    return [...pool]
      .sort((a, b) => {
        const primary = sortKey === 'wr' ? a.winRatePct - b.winRatePct : a.games - b.games
        if (primary !== 0) return primary * dir
        return sortKey === 'wr' ? b.games - a.games : b.winRatePct - a.winRatePct
      })
      .slice(0, 15)
  }

  const performanceHistory: PlayerPerformancePoint[] = perfRows.map(r => ({
    replayId: Number(r.replay_id),
    date: r.date instanceof Date ? r.date.toISOString() : String(r.date),
    hero: r.hero,
    map: r.map,
    win: Boolean(r.win),
    kda: Number(r.kda) || 0,
    deaths: Number(r.deaths) || 0,
    dpm: Number(r.dpm) || 0,
  }))

  const teammates = sortRelations(allAllies, options?.teammateSort ?? 'wr', options?.teammateAsc ?? false)
  const opponents = sortRelations(allOpponents, options?.opponentSort ?? 'wr', options?.opponentAsc ?? false)

  const availableAccounts = await sql<PlayerAccountOption[]>`
    WITH scoped_matches AS (
      SELECT s.*
      FROM mv_replay_player_stats s
      JOIN replays r ON r.id = s.replay_id
      LEFT JOIN LATERAL (
        SELECT a.substitute_discord_id
        FROM account_substitutions a
        WHERE a.replay_id = s.replay_id
          AND LOWER(a.hots_battle_tag) = LOWER(s.hots_battle_tag)
        ORDER BY a.id DESC
        LIMIT 1
      ) sub ON TRUE
      WHERE (s.mode = -1 OR r.guild_id IS NOT NULL)
        AND ${buildOwnershipCondition(false)}
      ORDER BY s.date DESC
      LIMIT ${scopeLimit}
    )
    SELECT
      hots_battle_tag AS tag,
      COUNT(*)::int AS games
    FROM scoped_matches
    WHERE 1=1
      ${normHero ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') = ${normHero}` : sql``}
    GROUP BY hots_battle_tag
    ORDER BY COUNT(*) DESC, hots_battle_tag ASC
  `

  // 3. Paginated match list (talents fetched only for requested page rows)
  const matches = await sql<ReplayStatsMatchRow[]>`
    WITH scoped_matches AS (
      SELECT s.*, sub.substitute_discord_id, sub.original_discord_id
      FROM mv_replay_player_stats s
      JOIN replays r ON r.id = s.replay_id
      LEFT JOIN LATERAL (
        SELECT a.substitute_discord_id, a.original_discord_id
        FROM account_substitutions a
        WHERE a.replay_id = s.replay_id
          AND LOWER(a.hots_battle_tag) = LOWER(s.hots_battle_tag)
        ORDER BY a.id DESC
        LIMIT 1
      ) sub ON TRUE
      WHERE (s.mode = -1 OR r.guild_id IS NOT NULL)
        AND ${buildOwnershipCondition(true)}
      ORDER BY s.date DESC
      LIMIT ${scopeLimit}
    ),
    filtered_matches AS (
      SELECT *
      FROM scoped_matches
      WHERE 1=1
        ${normHero ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') = ${normHero}` : sql``}
        ${heroSearchClean ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') LIKE ${'%' + heroSearchClean + '%'}` : sql``}
        ${outcome === 'win' ? sql`AND win = true` : outcome === 'loss' ? sql`AND win = false` : sql``}
    )
    SELECT
      f.replay_id, f.date, f.map, f.hero, f.win,
      f.hots_battle_tag,
      CASE
        WHEN f.substitute_discord_id IS NOT NULL
          AND f.original_discord_id IS NOT NULL
          AND f.original_discord_id <> f.substitute_discord_id
        THEN split_part(owner_ha.hots_battle_tag, '#', 1)
        ELSE NULL
      END AS account_owner_name,
      CASE
        WHEN f.substitute_discord_id IS NOT NULL
          AND f.original_discord_id IS NOT NULL
          AND f.original_discord_id <> f.substitute_discord_id
        THEN owner_ha.hots_battle_tag
        ELSE NULL
      END AS account_owner_tag,
      CASE
        WHEN f.substitute_discord_id IS NOT NULL
          AND f.original_discord_id IS NOT NULL
          AND f.original_discord_id <> f.substitute_discord_id
        THEN owner_ha.id
        ELSE NULL
      END AS account_owner_row_id,
      r.guild_id,
      f.kda, f.solo_kills, f.assists, f.deaths, f.hero_damage, f.siege_damage,
      f.healing, f.self_healing, f.damage_taken, f.xp_contribution,
      f.length,
      r.players->f.toon_handle->'talents' as talents,
      rpe.mmr_delta,
      rpe.is_rated
    FROM filtered_matches f
    JOIN replays r ON f.replay_id = r.id
    LEFT JOIN LATERAL (
      SELECT ha.id, ha.hots_battle_tag
      FROM hots_accounts ha
      WHERE ha.discord_id = f.original_discord_id
        AND ha.owner_discord_id IS NULL
      ORDER BY ha.is_primary DESC, ha.id ASC
      LIMIT 1
    ) owner_ha ON f.substitute_discord_id IS NOT NULL AND f.original_discord_id <> f.substitute_discord_id
    LEFT JOIN replay_player_elo rpe ON rpe.replay_id = f.replay_id AND rpe.battle_tag_lower = LOWER(f.hots_battle_tag)
    ORDER BY f.date DESC
    LIMIT ${limit} OFFSET ${offset}
  `

  let heroStats: PlayerHeroSpecificStats | null = null
  if (normHero) {
    const drillRows = await sql<RawDrillMatchInput[]>`
      WITH scoped_matches AS (
        SELECT s.replay_id, s.toon_handle, s.hero, s.win, s.date
        FROM mv_replay_player_stats s
        JOIN replays r ON r.id = s.replay_id
        LEFT JOIN LATERAL (
          SELECT a.substitute_discord_id, a.original_discord_id
          FROM account_substitutions a
          WHERE a.replay_id = s.replay_id
            AND LOWER(a.hots_battle_tag) = LOWER(s.hots_battle_tag)
          ORDER BY a.id DESC
          LIMIT 1
        ) sub ON TRUE
        WHERE (s.mode = -1 OR r.guild_id IS NOT NULL)
          AND ${buildOwnershipCondition(true)}
        ORDER BY s.date DESC
        LIMIT ${scopeLimit}
      ),
      filtered_matches AS (
        SELECT *
        FROM scoped_matches
        WHERE REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') = ${normHero}
          ${heroSearchClean ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') LIKE ${'%' + heroSearchClean + '%'}` : sql``}
          ${outcome === 'win' ? sql`AND win = true` : outcome === 'loss' ? sql`AND win = false` : sql``}
      )
      SELECT
        f.win,
        r.players->f.toon_handle->'drills' as drills,
        (r.players->f.toon_handle->>'drillUptime')::float as drill_uptime
      FROM filtered_matches f
      JOIN replays r ON f.replay_id = r.id
      WHERE r.players->f.toon_handle->'drills' IS NOT NULL
         OR r.players->f.toon_handle ? 'drillUptime'
    `
    const drillStats = computeHeroDrillStats(drillRows)

    heroStats = {
      hero: matches[0]?.hero || heroFilter || '',
      total: totalMatches,
      wins,
      losses,
      winRatePct,
      kda: overallKda,
      totalKills,
      totalAssists,
      totalDeaths,
      avgHeroDamage,
      avgSiegeDamage,
      avgHealing,
      avgDamageTaken,
      drillStats,
    }
  }

  const pagination: PlayerPaginationInfo = {
    page,
    limit,
    total: totalMatches,
    totalPages: Math.max(1, Math.ceil(totalMatches / limit)),
  }

  const formattedMatches: PlayerProfileMatch[] = []

  for (const m of matches) {
    formattedMatches.push({
      replay_id: m.replay_id,
      date: m.date instanceof Date ? m.date.toISOString() : String(m.date),
      map: m.map,
      hero: m.hero,
      battle_tag: m.hots_battle_tag,
      account_owner_name: m.account_owner_name ?? null,
      account_owner_tag: m.account_owner_tag ?? null,
      account_owner_row_id: m.account_owner_row_id != null ? Number(m.account_owner_row_id) : null,
      guild_id: m.guild_id ?? null,
      win: Boolean(m.win),
      kda: Number(m.kda) || 0,
      solo_kills: Number(m.solo_kills) || 0,
      assists: Number(m.assists) || 0,
      deaths: Number(m.deaths) || 0,
      hero_damage: Number(m.hero_damage) || 0,
      siege_damage: Number(m.siege_damage) || 0,
      healing: Number(m.healing) || 0,
      self_healing: Number(m.self_healing) || 0,
      damage_taken: Number(m.damage_taken) || 0,
      xp_contribution: Number(m.xp_contribution) || 0,
      length: Number(m.length) || 0,
      talents: m.talents,
      mmr_delta: m.mmr_delta != null ? Number(m.mmr_delta) : null,
      is_rated: m.is_rated != null ? Boolean(m.is_rated) : null,
    })
  }

  type PlayerMmrLookupRow = {
    mmr: number | null
    aram_mmr: number | null
    aram_games: number | null
    aram_win_rate: number | null
    base_mmr: number | null
    adjustment: number | null
    role: string | null
  }

  interface MmrHistoryRow {
    replay_id: number
    date: Date | string
    base_mmr: number
    pre_mmr: number
    post_mmr: number
    mmr_delta: number
    is_rated: boolean
    hero: string | null
    win: boolean | null
    map: string | null
    mode: number | null
  }

  const mmrHistoryQuery = sql<MmrHistoryRow[]>`
    WITH player_matches AS (
      SELECT
        rpe.replay_id,
        r.date,
        rpe.base_mmr,
        rpe.pre_mmr,
        rpe.post_mmr,
        rpe.mmr_delta,
        rpe.is_rated,
        s.hero,
        s.win,
        COALESCE(s.map, r.map) AS map,
        r.mode,
        ROW_NUMBER() OVER (PARTITION BY rpe.replay_id ORDER BY rpe.is_rated DESC) as rn
      FROM replay_player_elo rpe
      JOIN replays r ON r.id = rpe.replay_id
      LEFT JOIN mv_replay_player_stats s ON s.replay_id = rpe.replay_id AND LOWER(s.hots_battle_tag) = rpe.battle_tag_lower
      WHERE rpe.battle_tag_lower = ANY(${ownedTagList})
        ${discordId ? sql`OR EXISTS (
          SELECT 1 FROM account_substitutions a
          WHERE a.replay_id = rpe.replay_id
            AND LOWER(a.hots_battle_tag) = rpe.battle_tag_lower
            AND a.substitute_discord_id = ${discordId}
        )` : sql``}
    )
    SELECT
      replay_id,
      date,
      base_mmr,
      pre_mmr,
      post_mmr,
      mmr_delta,
      is_rated,
      hero,
      win,
      map,
      mode
    FROM player_matches
    WHERE rn = 1
    ORDER BY date ASC, replay_id ASC;
  `

  let mmrInfo: PlayerMmrLookupRow | undefined
  let mmrHistoryRows: MmrHistoryRow[] = []

  if (primaryAccount.discord_id) {
    const [mmrRows, historyRows] = await Promise.all([
      sql<PlayerMmrLookupRow[]>`
        SELECT mmr, aram_mmr, aram_games, aram_win_rate, base_mmr, adjustment, role
        FROM v_player_mmr
        WHERE discord_id = ${primaryAccount.discord_id}
        LIMIT 1
      `,
      mmrHistoryQuery,
      sql<Array<{
      replay_id: number
      date: Date | string
      hero: string
      map: string
      win: boolean
      kda: number
      deaths: number
      dpm: number
    }>>`
      WITH scoped_matches AS (
        SELECT s.*
        FROM mv_replay_player_stats s
        JOIN replays r ON r.id = s.replay_id
        LEFT JOIN LATERAL (
          SELECT a.substitute_discord_id
          FROM account_substitutions a
          WHERE a.replay_id = s.replay_id
            AND LOWER(a.hots_battle_tag) = LOWER(s.hots_battle_tag)
          ORDER BY a.id DESC
          LIMIT 1
        ) sub ON TRUE
        WHERE (s.mode = -1 OR r.guild_id IS NOT NULL)
          AND ${buildOwnershipCondition(true)}
        ORDER BY s.date DESC
        LIMIT ${scopeLimit}
      ),
      filtered_matches AS (
        SELECT *
        FROM scoped_matches
        WHERE 1=1
          ${normHero ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') = ${normHero}` : sql``}
          ${heroSearchClean ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') LIKE ${'%' + heroSearchClean + '%'}` : sql``}
          ${outcome === 'win' ? sql`AND win = true` : outcome === 'loss' ? sql`AND win = false` : sql``}
      )
      SELECT replay_id, date, hero, map, win, kda, deaths, dpm
      FROM filtered_matches
      ORDER BY date ASC
    `,
  ])
    mmrInfo = mmrRows[0]
    mmrHistoryRows = historyRows
  } else if (primaryAccount.id) {
    const [mmrRows, historyRows] = await Promise.all([
      sql<PlayerMmrLookupRow[]>`
        SELECT mmr, aram_mmr, aram_games, aram_win_rate, base_mmr, adjustment, role
        FROM v_player_mmr
        WHERE hots_account_id = ${primaryAccount.id} OR LOWER(player) = LOWER(${primaryAccount.hots_battle_tag})
        LIMIT 1
      `,
      mmrHistoryQuery,
      sql<Array<{
      replay_id: number
      date: Date | string
      hero: string
      map: string
      win: boolean
      kda: number
      deaths: number
      dpm: number
    }>>`
      WITH scoped_matches AS (
        SELECT s.*
        FROM mv_replay_player_stats s
        JOIN replays r ON r.id = s.replay_id
        LEFT JOIN LATERAL (
          SELECT a.substitute_discord_id
          FROM account_substitutions a
          WHERE a.replay_id = s.replay_id
            AND LOWER(a.hots_battle_tag) = LOWER(s.hots_battle_tag)
          ORDER BY a.id DESC
          LIMIT 1
        ) sub ON TRUE
        WHERE (s.mode = -1 OR r.guild_id IS NOT NULL)
          AND ${buildOwnershipCondition(true)}
        ORDER BY s.date DESC
        LIMIT ${scopeLimit}
      ),
      filtered_matches AS (
        SELECT *
        FROM scoped_matches
        WHERE 1=1
          ${normHero ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') = ${normHero}` : sql``}
          ${heroSearchClean ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') LIKE ${'%' + heroSearchClean + '%'}` : sql``}
          ${outcome === 'win' ? sql`AND win = true` : outcome === 'loss' ? sql`AND win = false` : sql``}
      )
      SELECT replay_id, date, hero, map, win, kda, deaths, dpm
      FROM filtered_matches
      ORDER BY date ASC
    `,
  ])
    mmrInfo = mmrRows[0]
    mmrHistoryRows = historyRows
  } else {
    const [mmrRows, historyRows] = await Promise.all([
      sql<PlayerMmrLookupRow[]>`
        SELECT mmr, aram_mmr, aram_games, aram_win_rate, base_mmr, adjustment, role
        FROM v_player_mmr
        WHERE LOWER(player) = LOWER(${primaryAccount.hots_battle_tag})
        LIMIT 1
      `,
      mmrHistoryQuery,
      sql<Array<{
      replay_id: number
      date: Date | string
      hero: string
      map: string
      win: boolean
      kda: number
      deaths: number
      dpm: number
    }>>`
      WITH scoped_matches AS (
        SELECT s.*
        FROM mv_replay_player_stats s
        JOIN replays r ON r.id = s.replay_id
        LEFT JOIN LATERAL (
          SELECT a.substitute_discord_id
          FROM account_substitutions a
          WHERE a.replay_id = s.replay_id
            AND LOWER(a.hots_battle_tag) = LOWER(s.hots_battle_tag)
          ORDER BY a.id DESC
          LIMIT 1
        ) sub ON TRUE
        WHERE (s.mode = -1 OR r.guild_id IS NOT NULL)
          AND ${buildOwnershipCondition(true)}
        ORDER BY s.date DESC
        LIMIT ${scopeLimit}
      ),
      filtered_matches AS (
        SELECT *
        FROM scoped_matches
        WHERE 1=1
          ${normHero ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') = ${normHero}` : sql``}
          ${heroSearchClean ? sql`AND REGEXP_REPLACE(LOWER(hero), '[^a-z0-9]', '', 'g') LIKE ${'%' + heroSearchClean + '%'}` : sql``}
          ${outcome === 'win' ? sql`AND win = true` : outcome === 'loss' ? sql`AND win = false` : sql``}
      )
      SELECT replay_id, date, hero, map, win, kda, deaths, dpm
      FROM filtered_matches
      ORDER BY date ASC
    `,
  ])
    mmrInfo = mmrRows[0]
    mmrHistoryRows = historyRows
  }

  const ARAM_MAPS = ['Silver City', 'Lost Cavern', 'Braxis Outpost', 'Industrial District']
  const isAramHistoryRow = (r: MmrHistoryRow) =>
    r.mode === 50031 || r.mode === 50101 || (r.map != null && ARAM_MAPS.includes(r.map))

  const mmrAdjustment = mmrInfo?.adjustment != null ? Number(mmrInfo.adjustment) : 0
  const standardRows = mmrHistoryRows.filter(r => !isAramHistoryRow(r))
  const aramRows = mmrHistoryRows.filter(isAramHistoryRow)

  const mmrHistory: PlayerMmrHistoryPoint[] = standardRows.map(r => ({
    replayId: Number(r.replay_id),
    date: r.date instanceof Date ? r.date.toISOString() : String(r.date),
    mmr: Number(r.post_mmr) + mmrAdjustment,
    preMmr: Number(r.pre_mmr) + mmrAdjustment,
    delta: Number(r.mmr_delta),
    isRated: Boolean(r.is_rated),
    hero: r.hero || undefined,
    win: r.win != null ? Boolean(r.win) : undefined,
    map: r.map || undefined,
  }))

  const aramMmrHistory: PlayerMmrHistoryPoint[] = aramRows.map(r => ({
    replayId: Number(r.replay_id),
    date: r.date instanceof Date ? r.date.toISOString() : String(r.date),
    mmr: Number(r.post_mmr),
    preMmr: Number(r.pre_mmr),
    delta: Number(r.mmr_delta),
    isRated: Boolean(r.is_rated),
    hero: r.hero || undefined,
    win: r.win != null ? Boolean(r.win) : undefined,
    map: r.map || undefined,
  }))

  const aramBaseMmr = aramRows.length > 0 && aramRows[0]?.base_mmr ? Number(aramRows[0].base_mmr) : null

  const [name, tag] = primaryAccount.hots_battle_tag.split('#')

  return {
    player: {
      rowId: primaryAccount.id,
      battleTag: primaryAccount.hots_battle_tag,
      name: name || primaryAccount.hots_battle_tag,
      tag: tag || '',
      allTags,
      mmr: mmrInfo?.mmr != null ? Number(mmrInfo.mmr) : null,
      aramMmr: mmrInfo?.aram_mmr != null ? Number(mmrInfo.aram_mmr) : null,
      aramBaseMmr,
      aramGames: mmrInfo?.aram_games != null ? Number(mmrInfo.aram_games) : null,
      aramWinRate: mmrInfo?.aram_win_rate != null ? Number(mmrInfo.aram_win_rate) : null,
      baseMmr: mmrInfo?.base_mmr != null ? Number(mmrInfo.base_mmr) : null,
      adjustment: mmrInfo?.adjustment != null ? Number(mmrInfo.adjustment) : null,
      role: mmrInfo?.role || null,
      totalMatches,
      wins,
      losses,
      winRatePct,
      overallKda,
      totalKills,
      totalAssists,
      totalDeaths,
      avgHeroDamage,
      avgSiegeDamage,
      avgHealing,
      avgDamageTaken,
      avgXp,
      topHeroes,
      highestWinRateHeroes,
    },
    matches: formattedMatches,
    pagination,
    heroStats,
    availableAccounts,
    mmrHistory,
    aramMmrHistory,
    mapStats,
    teammates,
    opponents,
    performanceHistory,
  }
}

