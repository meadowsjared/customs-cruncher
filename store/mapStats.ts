import { sql } from './db'

export interface MapHeroStat {
  hero: string
  games: number
  wins: number
  winRatePct: number
}

export interface BattlegroundStat {
  map: string
  games: number
  avgLength: number
  team0Wins: number
  team1Wins: number
  team0WinRatePct: number
  firstObjectiveGames: number
  firstObjectiveWinRatePct: number | null
  firstFortGames: number
  firstFortWinRatePct: number | null
  avgTakedowns: number
  topHeroes: MapHeroStat[]
  highestWinRateHeroes: MapHeroStat[]
}

export async function getBattlegroundStats(): Promise<BattlegroundStat[]> {
  const [mapRows, heroRows] = await Promise.all([
    sql<Array<{
      map: string
      games: number
      avg_length: number
      team0_wins: number
      team1_wins: number
      first_obj_games: number
      first_obj_wins: number
      first_fort_games: number
      first_fort_wins: number
      avg_takedowns: number
    }>>`
      SELECT
        r.map,
        COUNT(*)::int AS games,
        ROUND(AVG(r.length)::numeric, 0)::int AS avg_length,
        COUNT(*) FILTER (WHERE r.winner = 0)::int AS team0_wins,
        COUNT(*) FILTER (WHERE r.winner = 1)::int AS team1_wins,
        COUNT(*) FILTER (WHERE r.first_objective IS NOT NULL)::int AS first_obj_games,
        COUNT(*) FILTER (WHERE r.first_objective IS NOT NULL AND r.first_objective_win = true)::int AS first_obj_wins,
        COUNT(*) FILTER (WHERE r.first_fort IS NOT NULL)::int AS first_fort_games,
        COUNT(*) FILTER (WHERE r.first_fort IS NOT NULL AND r.first_fort_win = true)::int AS first_fort_wins,
        ROUND(AVG(COALESCE(r.team0_takedowns, 0) + COALESCE(r.team1_takedowns, 0))::numeric, 1)::double precision AS avg_takedowns
      FROM replays r
      WHERE (r.mode = -1 OR r.guild_id IS NOT NULL)
        AND r.map IS NOT NULL
        AND r.map <> ''
      GROUP BY r.map
      ORDER BY COUNT(*) DESC, r.map ASC
    `,
    sql<Array<{
      map: string
      hero: string
      games: number
      wins: number
    }>>`
      SELECT
        s.map,
        s.hero,
        COUNT(*)::int AS games,
        SUM(CASE WHEN s.win THEN 1 ELSE 0 END)::int AS wins
      FROM mv_replay_player_stats s
      JOIN replays r ON r.id = s.replay_id
      WHERE (s.mode = -1 OR r.guild_id IS NOT NULL)
        AND s.map IS NOT NULL
        AND s.map <> ''
        AND s.hero IS NOT NULL
      GROUP BY s.map, s.hero
      ORDER BY s.map ASC, COUNT(*) DESC, SUM(CASE WHEN s.win THEN 1 ELSE 0 END) DESC
    `,
  ])

  const heroesByMap = new Map<string, MapHeroStat[]>()
  for (const hr of heroRows) {
    const g = Number(hr.games) || 0
    const w = Number(hr.wins) || 0
    const item: MapHeroStat = {
      hero: hr.hero,
      games: g,
      wins: w,
      winRatePct: g > 0 ? Number(((w / g) * 100).toFixed(1)) : 0,
    }
    const list = heroesByMap.get(hr.map) || []
    list.push(item)
    heroesByMap.set(hr.map, list)
  }

  return mapRows.map((r) => {
    const games = Number(r.games) || 0
    const team0Wins = Number(r.team0_wins) || 0
    const team1Wins = Number(r.team1_wins) || 0
    const firstObjGames = Number(r.first_obj_games) || 0
    const firstObjWins = Number(r.first_obj_wins) || 0
    const firstFortGames = Number(r.first_fort_games) || 0
    const firstFortWins = Number(r.first_fort_wins) || 0

    const allMapHeroes = heroesByMap.get(r.map) || []
    const topHeroes = allMapHeroes.slice(0, 4)
    const eligibleWr = allMapHeroes.filter((h) => h.games >= 3)
    const highestWinRateHeroes = [...(eligibleWr.length >= 3 ? eligibleWr : allMapHeroes)]
      .sort((a, b) => b.winRatePct - a.winRatePct || b.games - a.games)
      .slice(0, 3)

    return {
      map: r.map,
      games,
      avgLength: Number(r.avg_length) || 0,
      team0Wins,
      team1Wins,
      team0WinRatePct: games > 0 ? Number(((team0Wins / games) * 100).toFixed(1)) : 50,
      firstObjectiveGames: firstObjGames,
      firstObjectiveWinRatePct: firstObjGames > 0 ? Number(((firstObjWins / firstObjGames) * 100).toFixed(1)) : null,
      firstFortGames,
      firstFortWinRatePct: firstFortGames > 0 ? Number(((firstFortWins / firstFortGames) * 100).toFixed(1)) : null,
      avgTakedowns: Number(r.avg_takedowns) || 0,
      topHeroes,
      highestWinRateHeroes,
    }
  })
}
