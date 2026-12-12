export interface ReplaySummary {
  id: number
  date: string
  map: string
  length: number
  winner: number
  team0_takedowns: number
  team1_takedowns: number
  team0_players: string[]
  team1_players: string[]
  heroes: string[]
  guild_id?: string | null
  mode?: number
  subs?: Record<string, string>
}

export interface ServerInfo {
  id: string
  name: string
  icon?: string | null
}

export interface ReplaysApiResponse {
  replays: ReplaySummary[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
  }
}

export interface PlayerGameStats {
  KDA?: number
  SoloKill?: number
  Assists?: number
  Deaths?: number
  Takedowns?: number
  HeroDamage?: number
  SiegeDamage?: number
  Healing?: number
  SelfHealing?: number
  DamageTaken?: number
  DamageSoaked?: number
  ExperienceContribution?: number
  DPM?: number
  HPM?: number
  XPM?: number
  Level?: number
  Tier1Talent?: number
  Tier2Talent?: number
  Tier3Talent?: number
  Tier4Talent?: number
  Tier5Talent?: number
  Tier6Talent?: number
  Tier7Talent?: number
  awards?: string[]
  PhysicalDamage?: number
  SpellDamage?: number
  TeamfightHeroDamage?: number
  TeamfightDamageTaken?: number
  TeamfightHealingDone?: number
  TeamfightEscapesPerformed?: number
  HighestKillStreak?: number
  Multikill?: number
  OutnumberedDeaths?: number
  VengeancesPerformed?: number
  EscapesPerformed?: number
  RegenGlobes?: number
  MinionKills?: number
  StructureDamage?: number
  MinionDamage?: number
  CreepDamage?: number
  SummonDamage?: number
  MercCampCaptures?: number
  WatchTowerCaptures?: number
  TimeSpentDead?: number
  TimeSilencingEnemyHeroes?: number
  TimeRootingEnemyHeroes?: number
  TimeStunningEnemyHeroes?: number
  TimeCCdEnemyHeroes?: number
  ClutchHealsPerformed?: number
  ProtectionGivenToAllies?: number
  TownKills?: number
  bsteps?: number
  sprays?: number
  taunts?: number
  dances?: number
}

export interface ReplayPlayerTalents {
  Tier1Choice?: string
  Tier2Choice?: string
  Tier3Choice?: string
  Tier4Choice?: string
  Tier5Choice?: string
  Tier6Choice?: string
  Tier7Choice?: string
}

export interface ReplayPlayerDrillKiller {
  player: string | null
  hero: string | null
  killerPlayerId?: number
}

export interface ReplayPlayerDrill {
  born: number
  bornLoop?: number
  died?: number
  diedLoop?: number
  duration?: number
  x: number
  y: number
  killedBy?: ReplayPlayerDrillKiller | null
}

export interface ReplayPlayer {
  ToonHandle: string
  name: string
  tag: number | string
  hero: string
  skin?: string
  team: number
  win: boolean
  rowId?: number | null
  originalRowId?: number | null
  mmr?: number | null
  aramMmr?: number | null
  isSub?: boolean
  subBattleTag?: string | null
  account_owner_name?: string | null
  account_owner_row_id?: number | null
  account_owner_tag?: string | null
  aramBaseMmr?: number | null
  aramGames?: number | null
  aramWinRate?: number | null
  baseMmr?: number | null
  gameStats?: PlayerGameStats
  talents?: ReplayPlayerTalents
  bsteps?: unknown[]
  sprays?: unknown[]
  taunts?: unknown[]
  dances?: unknown[]
  drills?: ReplayPlayerDrill[]
  drillUptime?: number
}

export interface TeamStats {
  ids: string[]
  names: string[]
  tags: (number | string)[]
  heroes: string[]
  level: number
  takedowns: number
  stats?: {
    KDA?: number
    PPK?: number
    aces?: number
    wipes?: number
    totals?: {
      HeroDamage?: number
      SiegeDamage?: number
      Healing?: number
      SelfHealing?: number
      DamageTaken?: number
      MinionDamage?: number
      CreepDamage?: number
      TimeSpentDead?: number
      avgTimeSpentDead?: number
      timeDeadPct?: number
      TimeCCdEnemyHeroes?: number
      TimeStunningEnemyHeroes?: number
      TimeRootingEnemyHeroes?: number
      TimeSilencingEnemyHeroes?: number
      TeamfightHeroDamage?: number
      TeamfightDamageTaken?: number
      TeamfightHealingDone?: number
      ProtectionGivenToAllies?: number
    }
    timeTo10?: number
    timeTo20?: number
  }
}

export interface ReplayBanItem {
  hero: string
  order: number
  absolute?: number
}

export interface ReplayPicks {
  0?: (string | null)[]
  1?: (string | null)[]
  first?: number
  [key: string]: (string | null)[] | number | undefined
}

export interface ReplayTakedownParticipant {
  player: string
  hero: string
  killedBy?: ReplayTakedownParticipant
}

export interface ReplayTakedown {
  loop: number
  time: number
  x?: number
  y?: number
  killer?: ReplayTakedownParticipant
  killers: ReplayTakedownParticipant[]
  victim: ReplayTakedownParticipant
}

export interface PlayerCombatBadge {
  id: string
  label: string
  type: 'first-blood' | 'double-kill' | 'triple-kill' | 'quad-kill' | 'quintuple-kill'
  tooltip: string
}

export interface ReplayXpSnapshot {
  loop: number
  team: number
  time: number
  teamLevel: number
  theoreticalMinionXP?: number
  breakdown: {
    HeroXP: number
    CreepXP: number
    MinionXP: number
    TrickleXP: number
    StructureXP: number
    GameTime?: number
    PreviousGameTime?: number
  }
}

export interface ReplayLevelTimeEntry {
  loop: number
  team: string | number
  time: number
  level: number
}

export interface ReplayLevelAdvSegment {
  start: number
  end: number
  length: number
  levelDiff: number
}

export interface ReplayStructureEntry {
  x?: number
  y?: number
  tag?: number
  name: string
  team: number
  type: string
  destroyed?: number
  destroyedLoop?: number
}

export interface ReplayMercUnit {
  loop: number
  team: number
  time: number
  type: string
  duration?: number
}

export interface ReplayObjectiveEvent {
  x?: number
  y?: number
  team: number
  time: number
  player?: string
  success?: boolean
}

export interface ReplayDetail {
  id: number
  date: string
  map: string
  length: number
  winner: number
  guild_id?: string | null
  team0_takedowns: number
  team1_takedowns: number
  team0_players?: string
  team1_players?: string
  first_pick_win?: boolean
  first_objective?: number | null
  first_objective_win?: boolean
  first_fort?: number | null
  first_keep?: number | null
  first_fort_win?: boolean
  first_keep_win?: boolean
  version?: {
    m_major?: number
    m_minor?: number
    m_revision?: number
    m_build?: number
    m_baseBuild?: number
  } | null
  teams: Record<string, TeamStats>
  players: Record<string, ReplayPlayer>
  player_ids?: string[]
  heroes?: string[]
  bans?: Record<string, ReplayBanItem[]>
  picks?: ReplayPicks
  takedowns?: ReplayTakedown[]
  xp_breakdown?: ReplayXpSnapshot[] | Record<string, ReplayXpSnapshot>
  level_times?: Record<string, Record<string, ReplayLevelTimeEntry>>
  level_adv_timeline?: ReplayLevelAdvSegment[]
  mercs?: { units?: Record<string, ReplayMercUnit> }
  structures?: Record<string, ReplayStructureEntry>
  objective?: Record<string, { count?: number; events?: ReplayObjectiveEvent[] }>
}

export interface LeaderboardPlayer {
  player_identity?: string
  toon_handle: string
  player_name: string
  hots_battle_tag?: string
  all_battle_tags?: string[]
  all_row_ids?: number[]
  row_id?: number | null
  games_played: number
  wins: number
  losses: number
  win_rate_pct: number
  total_takedowns?: number
  total_solo_kills?: number
  total_assists?: number
  total_deaths?: number
  overall_kda: number
  avg_takedowns: number
  avg_deaths: number
  avg_assists: number
  avg_hero_damage: number
  avg_siege_damage: number
  avg_healing: number
  avg_damage_taken: number
  avg_damage_soaked?: number
  avg_xp_contribution: number
  avg_dpm?: number
  avg_hpm?: number
  avg_xpm?: number
  avg_kill_participation_pct?: number
  avg_time_spent_dead?: number
  total_bsteps: number
  total_bstep_deaths?: number
  total_bstep_td?: number
  total_sprays: number
  total_spray_deaths?: number
  total_spray_td?: number
  total_taunts: number
  total_taunt_deaths?: number
  total_taunt_td?: number
  total_dances: number
  total_dance_deaths?: number
  total_dance_td?: number
  total_voice_lines?: number
  recent_10_win_rate_pct?: number
  recent_10_avg_dpm?: number
  mmr?: number | null
  aram_mmr?: number | null
  aram_games?: number | null
  aram_win_rate?: number | null
  base_mmr?: number | null
  adjustment?: number | null
  role?: string | null
  mmr_rank?: number | null
}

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
  talents: ReplayPlayerTalents | null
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

export interface PlayerProfileData {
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
  talents: ReplayPlayerTalents | null
  mmr_delta?: number | null
  is_rated?: boolean | null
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

export interface HeroProfileData {
  hero: HeroProfileSummary
  matches: HeroProfileMatch[]
  talentTiers?: HeroTalentTierItem[][]
  popularBuilds?: HeroBuildStat[]
  mapStats?: HeroMapStat[]
  synergies?: HeroMatchupStat[]
  counters?: HeroMatchupStat[]
  drillStats?: HeroDrillStats
}

