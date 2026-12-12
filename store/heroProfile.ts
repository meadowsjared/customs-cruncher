import { sql } from './db'
import type { PlayerMatchTalents } from './playerProfile'

export interface HeroProfileTopPlayer {
  rowId: number | null
  battleTag: string
  name: string
  tag: string
  games: number
  wins: number
  winRatePct: number
  kda: number
}

export interface HeroProfileSummary {
  hero: string
  canonicalName: string
  totalMatches: number
  wins: number
  losses: number
  winRatePct: number
  overallKda: number
  avgHeroDamage: number
  avgSiegeDamage: number
  avgHealing: number
  avgDamageTaken: number
  avgXp: number
  topPlayers: HeroProfileTopPlayer[]
}

export interface HeroProfileMatch {
  replay_id: number
  date: string
  map: string
  hero: string
  player_row_id: number | null
  player_name: string
  player_tag: string
  player_battle_tag: string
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
  is_sub?: boolean
  sub_row_id?: number | null
  sub_battle_tag?: string | null
  account_owner_name?: string | null
  account_owner_tag?: string | null
  account_owner_row_id?: number | null
}

export interface HeroTalentTierItem {
  key: string
  tier: number
  level: number
  games: number
  wins: number
  pickRatePct: number
  winRatePct: number
}

export interface HeroBuildStat {
  talents: (string | null)[]
  games: number
  wins: number
  pickRatePct: number
  winRatePct: number
}

export interface HeroMapStat {
  map: string
  games: number
  wins: number
  losses: number
  winRatePct: number
  avgKda: number
}

export interface HeroMatchupStat {
  hero: string
  games: number
  wins: number
  losses: number
  winRatePct: number
}

export interface HeroDrillStats {
  matchesWithData: number
  totalDrills: number
  avgDrillsPerMatch: number
  avgUptimePerMatch: number
  avgDurationPerDrill: number
  destroyedEarlyPct: number
  winRateHighUptimePct: number | null
  winRateLowUptimePct: number | null
}

export interface HeroProfileResult {
  hero: HeroProfileSummary
  matches: HeroProfileMatch[]
  talentTiers?: HeroTalentTierItem[][]
  popularBuilds?: HeroBuildStat[]
  mapStats?: HeroMapStat[]
  synergies?: HeroMatchupStat[]
  counters?: HeroMatchupStat[]
  drillStats?: HeroDrillStats
}

interface RawDrillItem {
  duration?: number
  killedBy?: unknown | null
}

interface RawHeroMatchRow {
  replay_id: number
  date: Date | string
  map: string
  hero: string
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
  hots_battle_tag: string
  player_row_id: number | null
  talents: PlayerMatchTalents | null
  drills: RawDrillItem[] | null
  drill_uptime: number | null
  is_sub: boolean
  sub_row_id: number | null
  sub_battle_tag: string | null
  account_owner_name: string | null
  account_owner_tag: string | null
  account_owner_row_id: number | null
}

const ARAM_MAPS = ['Silver City', 'Lost Cavern', 'Braxis Outpost', 'Industrial District']

export type HeroGameModeFilter = 'standard' | 'aram' | 'quick_match'

export interface RawDrillMatchInput {
  drills: RawDrillItem[] | null
  drill_uptime: number | null
  win: boolean
}

export function computeHeroDrillStats(rows: RawDrillMatchInput[]): HeroDrillStats | undefined {
  const drillMatches = rows.filter(
    m => (Array.isArray(m.drills) && m.drills.length > 0) || typeof m.drill_uptime === 'number'
  )
  if (drillMatches.length === 0) return undefined

  let totalDrills = 0
  let totalUptime = 0
  let totalDurationSum = 0
  let destroyedEarly = 0
  const perMatchEntries: Array<{ uptime: number; win: boolean }> = []

  for (const m of drillMatches) {
    const drills = Array.isArray(m.drills) ? m.drills : []
    totalDrills += drills.length
    let matchUptime = typeof m.drill_uptime === 'number' ? m.drill_uptime : 0
    let sumDurations = 0
    for (const d of drills) {
      const dur = typeof d.duration === 'number' ? d.duration : 0
      sumDurations += dur
      if (d.killedBy != null) destroyedEarly++
    }
    if (typeof m.drill_uptime !== 'number') {
      matchUptime = sumDurations
    }
    totalUptime += matchUptime
    totalDurationSum += sumDurations
    perMatchEntries.push({ uptime: matchUptime, win: Boolean(m.win) })
  }

  let winRateHighUptimePct: number | null = null
  let winRateLowUptimePct: number | null = null
  if (perMatchEntries.length >= 4) {
    const sorted = [...perMatchEntries].sort((a, b) => a.uptime - b.uptime)
    const mid = Math.floor(sorted.length / 2)
    const lowSlice = sorted.slice(0, mid)
    const highSlice = sorted.slice(mid)
    const lowWins = lowSlice.filter(e => e.win).length
    const highWins = highSlice.filter(e => e.win).length
    winRateLowUptimePct = lowSlice.length > 0 ? Number(((lowWins / lowSlice.length) * 100).toFixed(1)) : null
    winRateHighUptimePct = highSlice.length > 0 ? Number(((highWins / highSlice.length) * 100).toFixed(1)) : null
  }

  return {
    matchesWithData: drillMatches.length,
    totalDrills,
    avgDrillsPerMatch: Number((totalDrills / drillMatches.length).toFixed(1)),
    avgUptimePerMatch: Number((totalUptime / drillMatches.length).toFixed(1)),
    avgDurationPerDrill: totalDrills > 0 ? Number((totalDurationSum / totalDrills).toFixed(1)) : 0,
    destroyedEarlyPct: totalDrills > 0 ? Number(((destroyedEarly / totalDrills) * 100).toFixed(1)) : 0,
    winRateHighUptimePct,
    winRateLowUptimePct,
  }
}

export async function getHeroProfile(
  heroQuery: string,
  options?: { mode?: HeroGameModeFilter }
): Promise<HeroProfileResult | null> {
  const trimmed = heroQuery.trim()
  if (!trimmed) return null

  const normalized = trimmed.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (!normalized) return null

  const mode = options?.mode
  const modeCondition =
    mode === 'aram'
      ? sql`AND (s.mode IN (50031, 50101) OR s.map = ANY(${ARAM_MAPS})) AND (s.mode = -1 OR r.guild_id IS NOT NULL)`
      : mode === 'standard'
        ? sql`AND s.mode = -1 AND NOT (s.map = ANY(${ARAM_MAPS}))`
        : mode === 'quick_match'
          ? sql`AND s.mode = 50021 AND r.guild_id IS NOT NULL`
          : sql`AND (s.mode = -1 OR r.guild_id IS NOT NULL)`

  const matches = await sql<RawHeroMatchRow[]>`
    SELECT s.replay_id, s.date, s.map, s.hero, s.win,
           s.kda, s.solo_kills, s.assists, s.deaths, s.hero_damage, s.siege_damage,
           s.healing, s.self_healing, s.damage_taken, s.xp_contribution,
           s.length, s.hots_battle_tag,
           ha.id as player_row_id,
           r.players->s.toon_handle->'talents' as talents,
           r.players->s.toon_handle->'drills' as drills,
           (r.players->s.toon_handle->>'drillUptime')::float as drill_uptime,
           (sub.substitute_discord_id IS NOT NULL) as is_sub,
           sub_ha.id as sub_row_id,
           sub_ha.hots_battle_tag as sub_battle_tag,
           CASE
             WHEN sub.substitute_discord_id IS NOT NULL
               AND sub.original_discord_id IS NOT NULL
               AND sub.original_discord_id <> sub.substitute_discord_id
             THEN split_part(owner_ha.hots_battle_tag, '#', 1)
             ELSE NULL
           END as account_owner_name,
           CASE
             WHEN sub.substitute_discord_id IS NOT NULL
               AND sub.original_discord_id IS NOT NULL
               AND sub.original_discord_id <> sub.substitute_discord_id
             THEN owner_ha.hots_battle_tag
             ELSE NULL
           END as account_owner_tag,
           CASE
             WHEN sub.substitute_discord_id IS NOT NULL
               AND sub.original_discord_id IS NOT NULL
               AND sub.original_discord_id <> sub.substitute_discord_id
             THEN owner_ha.id
             ELSE NULL
           END as account_owner_row_id
    FROM mv_replay_player_stats s
    JOIN replays r ON s.replay_id = r.id
    LEFT JOIN hots_accounts ha ON LOWER(ha.hots_battle_tag) = LOWER(s.hots_battle_tag)
    LEFT JOIN LATERAL (
      SELECT a.substitute_discord_id, a.original_discord_id
      FROM account_substitutions a
      WHERE a.replay_id = s.replay_id
        AND LOWER(a.hots_battle_tag) = LOWER(s.hots_battle_tag)
      ORDER BY a.id DESC
      LIMIT 1
    ) sub ON TRUE
    LEFT JOIN LATERAL (
      SELECT ha_sub.id, ha_sub.hots_battle_tag
      FROM hots_accounts ha_sub
      WHERE ha_sub.discord_id = sub.substitute_discord_id
        AND ha_sub.owner_discord_id IS NULL
      ORDER BY ha_sub.is_primary DESC, ha_sub.id ASC
      LIMIT 1
    ) sub_ha ON sub.substitute_discord_id IS NOT NULL
    LEFT JOIN LATERAL (
      SELECT ha_own.id, ha_own.hots_battle_tag
      FROM hots_accounts ha_own
      WHERE ha_own.discord_id = sub.original_discord_id
        AND ha_own.owner_discord_id IS NULL
      ORDER BY ha_own.is_primary DESC, ha_own.id ASC
      LIMIT 1
    ) owner_ha ON sub.substitute_discord_id IS NOT NULL
      AND sub.original_discord_id IS NOT NULL
      AND sub.original_discord_id <> sub.substitute_discord_id
    WHERE REGEXP_REPLACE(LOWER(s.hero), '[^a-z0-9]', '', 'g') = ${normalized}
      ${modeCondition}
    ORDER BY s.date DESC
    LIMIT 200
  `

  if (!matches || matches.length === 0) {
    if (mode) {
      return {
        hero: {
          hero: trimmed,
          canonicalName: trimmed,
          totalMatches: 0,
          wins: 0,
          losses: 0,
          winRatePct: 0,
          overallKda: 0,
          avgHeroDamage: 0,
          avgSiegeDamage: 0,
          avgHealing: 0,
          avgDamageTaken: 0,
          avgXp: 0,
          topPlayers: [],
        },
        matches: [],
      }
    }
    return null
  }

  const canonicalName = matches[0].hero
  const totalMatches = matches.length
  const wins = matches.filter(m => m.win).length
  const losses = totalMatches - wins
  const winRatePct = totalMatches > 0 ? Number(((wins / totalMatches) * 100).toFixed(1)) : 0

  let sumKda = 0
  let sumHeroDmg = 0
  let sumSiegeDmg = 0
  let sumHealing = 0
  let sumDmgTaken = 0
  let sumXp = 0

  const TIER_LEVELS = [1, 4, 7, 10, 13, 16, 20]
  const tierMaps: Array<Map<string, { games: number; wins: number }>> = TIER_LEVELS.map(() => new Map())
  const buildMap = new Map<string, { talents: (string | null)[]; games: number; wins: number }>()
  const heroMapStats = new Map<string, { games: number; wins: number; kdaSum: number }>()

  const playerStatsMap = new Map<
    string,
    {
      rowId: number | null
      battleTag: string
      name: string
      tag: string
      games: number
      wins: number
      kdaSum: number
    }
  >()

  const formattedMatches: HeroProfileMatch[] = []

  for (const m of matches) {
    sumKda += Number(m.kda) || 0
    sumHeroDmg += Number(m.hero_damage) || 0
    sumSiegeDmg += Number(m.siege_damage) || 0
    sumHealing += (Number(m.healing) || 0) + (Number(m.self_healing) || 0)
    sumDmgTaken += Number(m.damage_taken) || 0
    sumXp += Number(m.xp_contribution) || 0

    const btag = m.hots_battle_tag || 'Unknown'
    const [pName, pTag] = btag.split('#')
    const playerEntry = playerStatsMap.get(btag) || {
      rowId: m.player_row_id,
      battleTag: btag,
      name: pName || btag,
      tag: pTag || '',
      games: 0,
      wins: 0,
      kdaSum: 0,
    }
    playerEntry.games++
    if (m.win) playerEntry.wins++
    playerEntry.kdaSum += Number(m.kda) || 0
    if (!playerEntry.rowId && m.player_row_id) {
      playerEntry.rowId = m.player_row_id
    }
    playerStatsMap.set(btag, playerEntry)

    // Map splits
    const mEntry = heroMapStats.get(m.map) || { games: 0, wins: 0, kdaSum: 0 }
    mEntry.games++
    if (m.win) mEntry.wins++
    mEntry.kdaSum += Number(m.kda) || 0
    heroMapStats.set(m.map, mEntry)

    // Talent tier & build aggregation
    if (m.talents) {
      const choices: Array<string | undefined> = [
        m.talents.Tier1Choice,
        m.talents.Tier2Choice,
        m.talents.Tier3Choice,
        m.talents.Tier4Choice,
        m.talents.Tier5Choice,
        m.talents.Tier6Choice,
        m.talents.Tier7Choice,
      ]
      let chosenCount = 0
      choices.forEach((key, idx) => {
        if (!key) return
        chosenCount++
        const tEntry = tierMaps[idx].get(key) || { games: 0, wins: 0 }
        tEntry.games++
        if (m.win) tEntry.wins++
        tierMaps[idx].set(key, tEntry)
      })
      if (chosenCount >= 5) {
        const normChoices = choices.map(c => c || null)
        const sig = normChoices.map(c => c || '-').join('|')
        const bEntry = buildMap.get(sig) || { talents: normChoices, games: 0, wins: 0 }
        bEntry.games++
        if (m.win) bEntry.wins++
        buildMap.set(sig, bEntry)
      }
    }

    formattedMatches.push({
      replay_id: m.replay_id,
      date: m.date instanceof Date ? m.date.toISOString() : String(m.date),
      map: m.map,
      hero: m.hero,
      player_row_id: m.player_row_id,
      player_name: pName || btag,
      player_tag: pTag || '',
      player_battle_tag: btag,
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
      is_sub: Boolean(m.is_sub),
      sub_row_id: m.sub_row_id != null ? Number(m.sub_row_id) : null,
      sub_battle_tag: m.sub_battle_tag ?? null,
      account_owner_name: m.account_owner_name ?? null,
      account_owner_tag: m.account_owner_tag ?? null,
      account_owner_row_id: m.account_owner_row_id != null ? Number(m.account_owner_row_id) : null,
    })
  }

  const topPlayers: HeroProfileTopPlayer[] = Array.from(playerStatsMap.values())
    .map(p => ({
      rowId: p.rowId,
      battleTag: p.battleTag,
      name: p.name,
      tag: p.tag,
      games: p.games,
      wins: p.wins,
      winRatePct: p.games > 0 ? Number(((p.wins / p.games) * 100).toFixed(1)) : 0,
      kda: p.games > 0 ? Number((p.kdaSum / p.games).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.games - a.games || b.winRatePct - a.winRatePct)
    .slice(0, 8)

  const overallKda = totalMatches > 0 ? Number((sumKda / totalMatches).toFixed(2)) : 0
  const avgHeroDamage = totalMatches > 0 ? Math.round(sumHeroDmg / totalMatches) : 0
  const avgSiegeDamage = totalMatches > 0 ? Math.round(sumSiegeDmg / totalMatches) : 0
  const avgHealing = totalMatches > 0 ? Math.round(sumHealing / totalMatches) : 0
  const avgDamageTaken = totalMatches > 0 ? Math.round(sumDmgTaken / totalMatches) : 0
  const avgXp = totalMatches > 0 ? Math.round(sumXp / totalMatches) : 0

  const talentTiers: HeroTalentTierItem[][] = tierMaps.map((tMap, idx) => {
    const tierTotal = Array.from(tMap.values()).reduce((acc, v) => acc + v.games, 0)
    return Array.from(tMap.entries())
      .map(([key, v]) => ({
        key,
        tier: idx + 1,
        level: TIER_LEVELS[idx],
        games: v.games,
        wins: v.wins,
        pickRatePct: tierTotal > 0 ? Number(((v.games / tierTotal) * 100).toFixed(1)) : 0,
        winRatePct: v.games > 0 ? Number(((v.wins / v.games) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.games - a.games || b.winRatePct - a.winRatePct)
  })

  const buildTotal = Array.from(buildMap.values()).reduce((acc, v) => acc + v.games, 0)
  const popularBuilds: HeroBuildStat[] = Array.from(buildMap.values())
    .map(b => ({
      talents: b.talents,
      games: b.games,
      wins: b.wins,
      pickRatePct: buildTotal > 0 ? Number(((b.games / buildTotal) * 100).toFixed(1)) : 0,
      winRatePct: b.games > 0 ? Number(((b.wins / b.games) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.games - a.games || b.winRatePct - a.winRatePct)
    .slice(0, 6)

  const mapStats: HeroMapStat[] = Array.from(heroMapStats.entries())
    .map(([map, v]) => ({
      map,
      games: v.games,
      wins: v.wins,
      losses: v.games - v.wins,
      winRatePct: v.games > 0 ? Number(((v.wins / v.games) * 100).toFixed(1)) : 0,
      avgKda: v.games > 0 ? Number((v.kdaSum / v.games).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.winRatePct - a.winRatePct || b.games - a.games)

  const matchupRows = await sql<Array<{
    is_ally: boolean
    other_hero: string
    games: number
    wins: number
  }>>`
    SELECT
      (other.win = s.win) AS is_ally,
      other.hero AS other_hero,
      COUNT(DISTINCT s.replay_id)::int AS games,
      SUM(CASE WHEN s.win THEN 1 ELSE 0 END)::int AS wins
    FROM mv_replay_player_stats s
    JOIN replays r ON r.id = s.replay_id
    JOIN mv_replay_player_stats other
      ON other.replay_id = s.replay_id
     AND other.toon_handle <> s.toon_handle
    WHERE REGEXP_REPLACE(LOWER(s.hero), '[^a-z0-9]', '', 'g') = ${normalized}
      ${modeCondition}
      AND other.hero IS NOT NULL
    GROUP BY (other.win = s.win), other.hero
    HAVING COUNT(DISTINCT s.replay_id) >= 2
  `

  const rawAllies: HeroMatchupStat[] = []
  const rawOpps: HeroMatchupStat[] = []
  for (const mr of matchupRows) {
    const g = Number(mr.games) || 0
    const w = Number(mr.wins) || 0
    const stat: HeroMatchupStat = {
      hero: mr.other_hero,
      games: g,
      wins: w,
      losses: g - w,
      winRatePct: g > 0 ? Number(((w / g) * 100).toFixed(1)) : 0,
    }
    if (mr.is_ally) rawAllies.push(stat)
    else rawOpps.push(stat)
  }

  const min3Allies = rawAllies.filter(a => a.games >= 3)
  const synergies = [...(min3Allies.length >= 5 ? min3Allies : rawAllies)]
    .sort((a, b) => b.winRatePct - a.winRatePct || b.games - a.games)
    .slice(0, 10)

  const min3Opps = rawOpps.filter(o => o.games >= 3)
  const counters = [...(min3Opps.length >= 5 ? min3Opps : rawOpps)]
    .sort((a, b) => a.winRatePct - b.winRatePct || b.games - a.games)
    .slice(0, 10)

  const drillStats = computeHeroDrillStats(matches)

  return {
    hero: {
      hero: canonicalName,
      canonicalName,
      totalMatches,
      wins,
      losses,
      winRatePct,
      overallKda,
      avgHeroDamage,
      avgSiegeDamage,
      avgHealing,
      avgDamageTaken,
      avgXp,
      topPlayers,
    },
    matches: formattedMatches,
    talentTiers,
    popularBuilds,
    mapStats,
    synergies,
    counters,
    drillStats,
  }
}

