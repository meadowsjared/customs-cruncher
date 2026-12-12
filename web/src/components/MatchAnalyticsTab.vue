<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { getMinimapConfig, getMinimapImageUrl } from '../utils/hots'
import type {
  ReplayDetail,
  ReplayPlayer,
  ReplayXpSnapshot,
  ReplayLevelTimeEntry,
} from '../types'

interface Props {
  match: ReplayDetail
  team0Players: ReplayPlayer[]
  team1Players: ReplayPlayer[]
}

const props = defineProps<Props>()

const xpChartMode = ref<'total' | 'diff'>('total')
const hoveredXpIndex = ref<number | null>(null)
const timelineFilter = ref<'all' | 'kills' | 'levels' | 'structures' | 'mercs' | 'objectives' | 'drills'>('all')
const mapScrubTime = ref<number | null>(null)
const hoveredMapKillId = ref<string | null>(null)
const hoveredMapStructId = ref<string | null>(null)
const hoveredMapDrillId = ref<string | null>(null)

const TIMELINE_FILTERS: Array<{ id: 'all' | 'kills' | 'levels' | 'structures' | 'mercs' | 'objectives' | 'drills'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'kills', label: '💀 Kills' },
  { id: 'levels', label: '⭐ Levels' },
  { id: 'structures', label: '🏰 Structures' },
  { id: 'mercs', label: '🐺 Mercs' },
  { id: 'objectives', label: '🎯 Objectives' },
  { id: 'drills', label: '🔫 Drills' },
]

function formatClock(seconds: number | undefined | null): string {
  if (seconds == null || !Number.isFinite(seconds)) return '--:--'
  const clamped = Math.max(0, Math.round(seconds))
  const m = Math.floor(clamped / 60)
  const s = clamped % 60
  return `${m}:${s.toString().padStart(2, '0')}`
}

function formatNum(val: number | undefined | null): string {
  if (val == null || !Number.isFinite(val)) return '0'
  return Math.round(val).toLocaleString()
}

function formatPct(val: number): string {
  if (!Number.isFinite(val)) return '0%'
  return `${val.toFixed(1)}%`
}

// Normalize xp_breakdown (may be array or numeric-keyed object)
const xpSnapshots = computed<ReplayXpSnapshot[]>(() => {
  const raw = props.match.xp_breakdown
  if (!raw) return []
  const arr = Array.isArray(raw) ? raw : Object.values(raw)
  return arr
    .filter((item): item is ReplayXpSnapshot => Boolean(item && item.breakdown && typeof item.time === 'number'))
    .sort((a, b) => a.time - b.time || a.team - b.team)
})

interface XpTimeBucket {
  time: number
  team0: ReplayXpSnapshot | null
  team1: ReplayXpSnapshot | null
  total0: number
  total1: number
  diff: number
}

function snapshotTotalXp(s: ReplayXpSnapshot | null): number {
  if (!s || !s.breakdown) return 0
  return (
    (s.breakdown.HeroXP || 0) +
    (s.breakdown.MinionXP || 0) +
    (s.breakdown.CreepXP || 0) +
    (s.breakdown.StructureXP || 0) +
    (s.breakdown.TrickleXP || 0)
  )
}

const xpBuckets = computed<XpTimeBucket[]>(() => {
  const map = new Map<number, { t0: ReplayXpSnapshot | null; t1: ReplayXpSnapshot | null }>()
  for (const snap of xpSnapshots.value) {
    const key = Math.round(snap.time)
    const entry = map.get(key) || { t0: null, t1: null }
    if (snap.team === 0) entry.t0 = snap
    else if (snap.team === 1) entry.t1 = snap
    map.set(key, entry)
  }

  const times = Array.from(map.keys()).sort((a, b) => a - b)
  return times.map((t) => {
    const entry = map.get(t)
    const t0 = entry ? entry.t0 : null
    const t1 = entry ? entry.t1 : null
    const total0 = snapshotTotalXp(t0)
    const total1 = snapshotTotalXp(t1)
    return {
      time: t,
      team0: t0,
      team1: t1,
      total0,
      total1,
      diff: total0 - total1,
    }
  })
})

const latestXpTeam0 = computed(() => {
  for (let i = xpBuckets.value.length - 1; i >= 0; i--) {
    if (xpBuckets.value[i].team0) return xpBuckets.value[i].team0
  }
  return null
})

const latestXpTeam1 = computed(() => {
  for (let i = xpBuckets.value.length - 1; i >= 0; i--) {
    if (xpBuckets.value[i].team1) return xpBuckets.value[i].team1
  }
  return null
})

interface XpSourceBreakdown {
  hero: number
  minion: number
  creep: number
  structure: number
  trickle: number
  total: number
  soakPct: number
}

function buildXpSources(snap: ReplayXpSnapshot | null): XpSourceBreakdown {
  if (!snap) {
    return { hero: 0, minion: 0, creep: 0, structure: 0, trickle: 0, total: 0, soakPct: 0 }
  }
  const b = snap.breakdown
  const hero = b.HeroXP || 0
  const minion = b.MinionXP || 0
  const creep = b.CreepXP || 0
  const structure = b.StructureXP || 0
  const trickle = b.TrickleXP || 0
  const total = Math.max(1, hero + minion + creep + structure + trickle)
  const theoretical = snap.theoreticalMinionXP || 0
  const soakPct = theoretical > 0 ? Math.min(100, (minion / theoretical) * 100) : 0
  return { hero, minion, creep, structure, trickle, total, soakPct }
}

const xpSources0 = computed(() => buildXpSources(latestXpTeam0.value))
const xpSources1 = computed(() => buildXpSources(latestXpTeam1.value))

// SVG Chart Geometry
const SVG_W = 680
const SVG_H = 220
const PAD_L = 54
const PAD_R = 18
const PAD_T = 18
const PAD_B = 28
const PLOT_W = SVG_W - PAD_L - PAD_R
const PLOT_H = SVG_H - PAD_T - PAD_B

const maxTotalXp = computed(() => {
  let max = 10000
  for (const b of xpBuckets.value) {
    if (b.total0 > max) max = b.total0
    if (b.total1 > max) max = b.total1
  }
  return Math.ceil(max / 5000) * 5000
})

const maxAbsDiff = computed(() => {
  let max = 2000
  for (const b of xpBuckets.value) {
    const abs = Math.abs(b.diff)
    if (abs > max) max = abs
  }
  return Math.ceil(max / 1000) * 1000
})

function xForIndex(idx: number): number {
  const len = xpBuckets.value.length
  if (len <= 1) return PAD_L + PLOT_W / 2
  return PAD_L + (idx / (len - 1)) * PLOT_W
}

function yForTotal(val: number): number {
  const ratio = Math.max(0, Math.min(1, val / Math.max(1, maxTotalXp.value)))
  return PAD_T + (1 - ratio) * PLOT_H
}

function yForDiff(diff: number): number {
  const m = Math.max(1, maxAbsDiff.value)
  const clamped = Math.max(-m, Math.min(m, diff))
  const ratio = (clamped + m) / (2 * m)
  return PAD_T + (1 - ratio) * PLOT_H
}

const team0LinePath = computed(() => {
  const pts = xpBuckets.value
  if (pts.length === 0) return ''
  return pts.map((b, i) => `${i === 0 ? 'M' : 'L'} ${xForIndex(i).toFixed(1)} ${yForTotal(b.total0).toFixed(1)}`).join(' ')
})

const team1LinePath = computed(() => {
  const pts = xpBuckets.value
  if (pts.length === 0) return ''
  return pts.map((b, i) => `${i === 0 ? 'M' : 'L'} ${xForIndex(i).toFixed(1)} ${yForTotal(b.total1).toFixed(1)}`).join(' ')
})

const diffLinePath = computed(() => {
  const pts = xpBuckets.value
  if (pts.length === 0) return ''
  return pts.map((b, i) => `${i === 0 ? 'M' : 'L'} ${xForIndex(i).toFixed(1)} ${yForDiff(b.diff).toFixed(1)}`).join(' ')
})

const diffAreaPath = computed(() => {
  const pts = xpBuckets.value
  if (pts.length < 2) return ''
  const zeroY = yForDiff(0).toFixed(1)
  const firstX = xForIndex(0).toFixed(1)
  const lastX = xForIndex(pts.length - 1).toFixed(1)
  return `${diffLinePath.value} L ${lastX} ${zeroY} L ${firstX} ${zeroY} Z`
})

const activeXpBucket = computed(() => {
  const pts = xpBuckets.value
  if (pts.length === 0) return null
  if (hoveredXpIndex.value == null) return pts[pts.length - 1]
  const idx = Math.max(0, Math.min(hoveredXpIndex.value, pts.length - 1))
  return pts[idx]
})

const activeXpX = computed(() => {
  const pts = xpBuckets.value
  if (pts.length === 0) return PAD_L
  const idx = hoveredXpIndex.value == null ? pts.length - 1 : Math.max(0, Math.min(hoveredXpIndex.value, pts.length - 1))
  return xForIndex(idx)
})

function onXpSvgPointer(event: PointerEvent) {
  const pts = xpBuckets.value
  if (pts.length === 0) return
  const target = event.currentTarget
  if (!(target instanceof SVGSVGElement)) return
  const rect = target.getBoundingClientRect()
  const mouseX = ((event.clientX - rect.left) / rect.width) * SVG_W
  const ratio = Math.max(0, Math.min(1, (mouseX - PAD_L) / PLOT_W))
  hoveredXpIndex.value = Math.round(ratio * (pts.length - 1))
}

function onXpSvgLeave() {
  hoveredXpIndex.value = null
}

// Level Advantage Timeline Breakdown
const levelAdvantageSummary = computed(() => {
  const segs = props.match.level_adv_timeline || []
  let team0Ahead = 0
  let team1Ahead = 0
  let even = 0
  for (const s of segs) {
    const len = s.length || Math.max(0, (s.end || 0) - (s.start || 0))
    if (s.levelDiff > 0) team0Ahead += len
    else if (s.levelDiff < 0) team1Ahead += len
    else even += len
  }
  const total = Math.max(1, team0Ahead + team1Ahead + even)
  return {
    hasData: segs.length > 0,
    team0Pct: (team0Ahead / total) * 100,
    evenPct: (even / total) * 100,
    team1Pct: (team1Ahead / total) * 100,
    team0Secs: team0Ahead,
    team1Secs: team1Ahead,
  }
})

// Team Milestone & Combat Comparisons
const team0Stats = computed(() => props.match.teams?.['0']?.stats)
const team1Stats = computed(() => props.match.teams?.['1']?.stats)

function getLevelTime(teamIdx: string, level: string): number | null {
  const entry = props.match.level_times?.[teamIdx]?.[level]
  return entry && typeof entry.time === 'number' ? entry.time : null
}

const team0Level10 = computed(() => team0Stats.value?.timeTo10 ?? getLevelTime('0', '10'))
const team1Level10 = computed(() => team1Stats.value?.timeTo10 ?? getLevelTime('1', '10'))
const team0Level20 = computed(() => team0Stats.value?.timeTo20 ?? getLevelTime('0', '20'))
const team1Level20 = computed(() => team1Stats.value?.timeTo20 ?? getLevelTime('1', '20'))

interface ComparisonRow {
  label: string
  v0: number
  v1: number
  display0: string
  display1: string
  lowerIsBetter?: boolean
}

const comparisonRows = computed<ComparisonRow[]>(() => {
  const t0 = team0Stats.value?.totals
  const t1 = team1Stats.value?.totals
  const sumStat = (players: ReplayPlayer[], getter: (p: ReplayPlayer) => number) =>
    players.reduce((acc, p) => acc + getter(p), 0)

  const heroDmg0 = t0?.HeroDamage ?? sumStat(props.team0Players, p => p.gameStats?.HeroDamage || 0)
  const heroDmg1 = t1?.HeroDamage ?? sumStat(props.team1Players, p => p.gameStats?.HeroDamage || 0)
  const tfDmg0 = t0?.TeamfightHeroDamage ?? sumStat(props.team0Players, p => p.gameStats?.TeamfightHeroDamage || 0)
  const tfDmg1 = t1?.TeamfightHeroDamage ?? sumStat(props.team1Players, p => p.gameStats?.TeamfightHeroDamage || 0)
  const siege0 = t0?.SiegeDamage ?? sumStat(props.team0Players, p => p.gameStats?.SiegeDamage || 0)
  const siege1 = t1?.SiegeDamage ?? sumStat(props.team1Players, p => p.gameStats?.SiegeDamage || 0)
  const heal0 = (t0?.Healing ?? sumStat(props.team0Players, p => p.gameStats?.Healing || 0)) +
    (t0?.ProtectionGivenToAllies ?? sumStat(props.team0Players, p => p.gameStats?.ProtectionGivenToAllies || 0))
  const heal1 = (t1?.Healing ?? sumStat(props.team1Players, p => p.gameStats?.Healing || 0)) +
    (t1?.ProtectionGivenToAllies ?? sumStat(props.team1Players, p => p.gameStats?.ProtectionGivenToAllies || 0))
  const taken0 = t0?.DamageTaken ?? sumStat(props.team0Players, p => p.gameStats?.DamageTaken || 0)
  const taken1 = t1?.DamageTaken ?? sumStat(props.team1Players, p => p.gameStats?.DamageTaken || 0)
  const cc0 = t0?.TimeCCdEnemyHeroes ?? sumStat(props.team0Players, p => p.gameStats?.TimeCCdEnemyHeroes || 0)
  const cc1 = t1?.TimeCCdEnemyHeroes ?? sumStat(props.team1Players, p => p.gameStats?.TimeCCdEnemyHeroes || 0)
  const dead0 = t0?.TimeSpentDead ?? sumStat(props.team0Players, p => p.gameStats?.TimeSpentDead || 0)
  const dead1 = t1?.TimeSpentDead ?? sumStat(props.team1Players, p => p.gameStats?.TimeSpentDead || 0)
  const merc0 = sumStat(props.team0Players, p => p.gameStats?.MercCampCaptures || 0)
  const merc1 = sumStat(props.team1Players, p => p.gameStats?.MercCampCaptures || 0)

  return [
    { label: 'Hero Damage', v0: heroDmg0, v1: heroDmg1, display0: formatNum(heroDmg0), display1: formatNum(heroDmg1) },
    { label: 'Teamfight Hero Damage', v0: tfDmg0, v1: tfDmg1, display0: formatNum(tfDmg0), display1: formatNum(tfDmg1) },
    { label: 'Siege Damage', v0: siege0, v1: siege1, display0: formatNum(siege0), display1: formatNum(siege1) },
    { label: 'Healing & Shields', v0: heal0, v1: heal1, display0: formatNum(heal0), display1: formatNum(heal1) },
    { label: 'Damage Taken', v0: taken0, v1: taken1, display0: formatNum(taken0), display1: formatNum(taken1) },
    { label: 'Enemy CC Time', v0: cc0, v1: cc1, display0: `${Math.round(cc0)}s`, display1: `${Math.round(cc1)}s` },
    { label: 'Mercenary Captures', v0: merc0, v1: merc1, display0: String(merc0), display1: String(merc1) },
    { label: 'Total Time Dead', v0: dead0, v1: dead1, display0: formatClock(dead0), display1: formatClock(dead1), lowerIsBetter: true },
  ]
})

function barSharePct(val: number, other: number): number {
  const total = val + other
  if (total <= 0) return 50
  return Math.max(4, Math.min(96, (val / total) * 100))
}

// Chronological Match Event Timeline
interface TimelineEvent {
  id: string
  time: number
  category: 'kills' | 'levels' | 'structures' | 'mercs' | 'objectives' | 'drills'
  team: number // 0 = blue, 1 = red, -1 = neutral
  icon: string
  title: string
  detail: string
}

const playerByToon = computed(() => {
  const map = new Map<string, ReplayPlayer>()
  for (const p of [...props.team0Players, ...props.team1Players]) {
    if (p.ToonHandle) map.set(p.ToonHandle, p)
  }
  return map
})

function formatMercType(rawType: string): string {
  return rawType
    .replace(/Laner|Defender/g, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
}

const allTimelineEvents = computed<TimelineEvent[]>(() => {
  const events: TimelineEvent[] = []

  // 1. Kills
  const takedowns = props.match.takedowns || []
  takedowns.forEach((td, idx) => {
    const victimPlayer = playerByToon.value.get(td.victim?.player)
    const killerPlayer = td.killer?.player ? playerByToon.value.get(td.killer.player) : undefined
    const killerTeam = killerPlayer ? killerPlayer.team : victimPlayer ? (victimPlayer.team === 0 ? 1 : 0) : -1
    const killerLabel = killerPlayer
      ? `${killerPlayer.name} (${td.killer?.hero || killerPlayer.hero})`
      : td.killer?.hero || 'Tower / Minion'
    const victimLabel = victimPlayer
      ? `${victimPlayer.name} (${td.victim?.hero || victimPlayer.hero})`
      : td.victim?.hero || 'Unknown'
    const assistCount = Math.max(0, (td.killers?.length || 1) - 1)
    events.push({
      id: `kill-${idx}`,
      time: td.time,
      category: 'kills',
      team: killerTeam,
      icon: '💀',
      title: `${killerLabel} eliminated ${victimLabel}`,
      detail: assistCount > 0 ? `${assistCount} assist${assistCount > 1 ? 's' : ''}` : 'Solo kill',
    })
  })

  // 2. Milestone Levels (4, 7, 10, 13, 16, 20)
  const milestoneLevels = ['4', '7', '10', '13', '16', '20']
  for (const teamKey of ['0', '1']) {
    const teamNum = teamKey === '0' ? 0 : 1
    const teamLabel = teamNum === 0 ? 'Blue Team' : 'Red Team'
    const timesObj: Record<string, ReplayLevelTimeEntry> | undefined = props.match.level_times?.[teamKey]
    if (!timesObj) continue
    for (const lvl of milestoneLevels) {
      const entry = timesObj[lvl]
      if (entry && typeof entry.time === 'number' && entry.time > 0) {
        const isTalentTier = lvl === '10' || lvl === '20'
        events.push({
          id: `lvl-${teamKey}-${lvl}`,
          time: entry.time,
          category: 'levels',
          team: teamNum,
          icon: isTalentTier ? '⭐' : '⬆️',
          title: `${teamLabel} reached Level ${lvl}`,
          detail: lvl === '10' ? 'Heroic Ability unlocked' : lvl === '20' ? 'Storm Talent unlocked' : 'Talent Tier unlocked',
        })
      }
    }
  }

  // 3. Structures destroyed
  const structures = props.match.structures || {}
  Object.entries(structures).forEach(([key, st]) => {
    if (st && typeof st.destroyed === 'number' && st.destroyed > 0) {
      // st.team is the owning team, so the destroyer is the opposite team
      const destroyerTeam = st.team === 0 ? 1 : 0
      const ownerLabel = st.team === 0 ? 'Blue' : 'Red'
      const isMajor = /Fort|Keep|Core/i.test(st.name)
      events.push({
        id: `struct-${key}`,
        time: st.destroyed,
        category: 'structures',
        team: destroyerTeam,
        icon: isMajor ? '🏰' : '🧱',
        title: `${ownerLabel} ${st.name} destroyed`,
        detail: destroyerTeam === 0 ? 'Destroyed by Blue Team' : 'Destroyed by Red Team',
      })
    }
  })

  // 4. Mercenary captures
  const mercUnits = props.match.mercs?.units || {}
  const seenMercBuckets = new Set<string>()
  Object.entries(mercUnits).forEach(([key, unit]) => {
    if (unit && typeof unit.time === 'number' && unit.time > 0) {
      const label = formatMercType(unit.type || 'Mercenary')
      // Group units spawned from the same camp within 2s
      const bucketKey = `${unit.team}-${label}-${Math.round(unit.time / 2)}`
      if (seenMercBuckets.has(bucketKey)) return
      seenMercBuckets.add(bucketKey)
      events.push({
        id: `merc-${key}`,
        time: unit.time,
        category: 'mercs',
        team: unit.team,
        icon: '🐺',
        title: `${unit.team === 0 ? 'Blue Team' : 'Red Team'} spawned ${label}`,
        detail: unit.duration ? `Active for ${Math.round(unit.duration)}s` : 'Mercenary camp push',
      })
    }
  })

  // 5. Objectives
  const objData = props.match.objective || {}
  for (const teamKey of ['0', '1']) {
    const teamNum = teamKey === '0' ? 0 : 1
    const teamEvents = objData[teamKey]?.events || []
    teamEvents.forEach((ev, idx) => {
      if (typeof ev.time === 'number' && ev.time > 0) {
        const p = ev.player ? playerByToon.value.get(ev.player) : undefined
        events.push({
          id: `obj-${teamKey}-${idx}`,
          time: ev.time,
          category: 'objectives',
          team: teamNum,
          icon: '🎯',
          title: `${teamNum === 0 ? 'Blue Team' : 'Red Team'} Objective Event`,
          detail: p ? `${p.name} (${p.hero})` : 'Map objective progress',
        })
      }
    })
  }

  // 6. Tychus Drakken Laser Drills
  for (const p of [...props.team0Players, ...props.team1Players]) {
    const drills = p.drills || []
    drills.forEach((d, idx) => {
      if (typeof d.born !== 'number') return
      const dur = typeof d.duration === 'number' ? `${d.duration.toFixed(1)}s` : '—'
      let outcome = 'Expired / end of match'
      if (d.killedBy) {
        if (d.killedBy.player) {
          const killer = playerByToon.value.get(d.killedBy.player)
          outcome = killer
            ? `Destroyed by ${killer.name} (${killer.hero})`
            : `Destroyed by ${d.killedBy.hero || 'Enemy'}`
        } else {
          outcome = 'Destroyed by minions/structures'
        }
      }
      events.push({
        id: `drill-${p.ToonHandle}-${idx}`,
        time: d.born,
        category: 'drills',
        team: p.team === 0 ? 0 : 1,
        icon: '🔫',
        title: `${p.name} (${p.hero}) deployed Drakken Laser Drill`,
        detail: `Uptime ${dur} • ${outcome}`,
      })
    })
  }

  return events.sort((a, b) => a.time - b.time)
})

const hasDrillEvents = computed(() =>
  [...props.team0Players, ...props.team1Players].some(p => (p.drills?.length || 0) > 0)
)

const visibleTimelineFilters = computed(() =>
  hasDrillEvents.value ? TIMELINE_FILTERS : TIMELINE_FILTERS.filter(f => f.id !== 'drills')
)

const filteredTimelineEvents = computed(() => {
  if (timelineFilter.value === 'all') return allTimelineEvents.value
  return allTimelineEvents.value.filter(e => e.category === timelineFilter.value)
})

// Kill / Death & Structure Map Overlay
const effectiveScrubTime = computed(() => {
  if (mapScrubTime.value != null) return mapScrubTime.value
  return props.match.length || 0
})

interface MapStructureDot {
  id: string
  x: number
  y: number
  team: number
  name: string
  isMajor: boolean
  destroyedAt: number | null
}

interface MapKillDot {
  id: string
  x: number
  y: number
  time: number
  killerTeam: number
  label: string
}

interface MapDrillDot {
  id: string
  x: number
  y: number
  born: number
  died: number | null
  duration: number
  team: number
  label: string
}

const mapOverlayData = computed(() => {
  const rawStructs = props.match.structures || {}
  const structs: MapStructureDot[] = []
  for (const [key, st] of Object.entries(rawStructs)) {
    if (!st || typeof st.x !== 'number' || typeof st.y !== 'number') continue
    const isMajor = /Core|Keep|Fort/i.test(st.name) && !/Tower|Well/i.test(st.name)
    structs.push({
      id: key,
      x: st.x,
      y: st.y,
      team: st.team,
      name: st.name,
      isMajor,
      destroyedAt: typeof st.destroyed === 'number' ? st.destroyed : null,
    })
  }

  const kills: MapKillDot[] = []
  const tds = props.match.takedowns || []
  tds.forEach((td, idx) => {
    if (typeof td.x !== 'number' || typeof td.y !== 'number') return
    const victimPlayer = playerByToon.value.get(td.victim?.player)
    const killerPlayer = td.killer?.player ? playerByToon.value.get(td.killer.player) : undefined
    const killerTeam = killerPlayer ? killerPlayer.team : victimPlayer ? (victimPlayer.team === 0 ? 1 : 0) : -1
    const killerName = killerPlayer ? killerPlayer.name : td.killer?.hero || 'Tower/Minion'
    const victimName = victimPlayer ? `${victimPlayer.name} (${td.victim?.hero || victimPlayer.hero})` : td.victim?.hero || 'Hero'
    kills.push({
      id: `mk-${idx}`,
      x: td.x / 4096,
      y: td.y / 4096,
      time: td.time,
      killerTeam,
      label: `${formatClock(td.time)} • ${killerName} → ${victimName}`,
    })
  })

  const drills: MapDrillDot[] = []
  for (const p of [...props.team0Players, ...props.team1Players]) {
    ;(p.drills || []).forEach((d, idx) => {
      if (typeof d.x !== 'number' || typeof d.y !== 'number' || typeof d.born !== 'number') return
      const dur = typeof d.duration === 'number' ? d.duration : 0
      let killerText = 'Expired'
      if (d.killedBy) {
        if (d.killedBy.player) {
          const killer = playerByToon.value.get(d.killedBy.player)
          killerText = `Killed by ${killer ? `${killer.name} (${killer.hero})` : d.killedBy.hero || 'Enemy'}`
        } else {
          killerText = 'Killed by non-hero'
        }
      }
      drills.push({
        id: `drill-${p.ToonHandle}-${idx}`,
        x: d.x,
        y: d.y,
        born: d.born,
        died: typeof d.died === 'number' ? d.died : null,
        duration: dur,
        team: p.team === 0 ? 0 : 1,
        label: `${formatClock(d.born)} • ${p.name} Drill (${dur.toFixed(1)}s, ${killerText})`,
      })
    })
  }

  const imgSize = minimapImgSize.value
  const cfg = getMinimapConfig(props.match.map)
  if (cfg && imgSize) {
    const boxX = 8
    const boxY = 8
    const boxW = 464
    const boxH = 264
    const scale = Math.min(boxW / imgSize.w, boxH / imgSize.h)
    const drawW = imgSize.w * scale
    const drawH = imgSize.h * scale
    const drawX = boxX + (boxW - drawW) / 2
    const drawY = boxY + (boxH - drawH) / 2
    return {
      hasData: structs.length > 0 || kills.length > 0 || drills.length > 0,
      structs,
      kills,
      drills,
      minX: cfg.minX,
      maxX: cfg.maxX,
      minY: cfg.minY,
      maxY: cfg.maxY,
      drawX,
      drawY,
      drawW,
      drawH,
    }
  }

  const allPts = [
    ...structs.map(s => ({ x: s.x, y: s.y })),
    ...kills.map(k => ({ x: k.x, y: k.y })),
    ...drills.map(d => ({ x: d.x, y: d.y })),
  ]
  if (allPts.length === 0) {
    return {
      hasData: false,
      structs: [],
      kills: [],
      drills: [],
      minX: 0,
      maxX: 256,
      minY: 0,
      maxY: 256,
      drawX: 16,
      drawY: 16,
      drawW: 448,
      drawH: 248,
    }
  }

  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const p of allPts) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.y < minY) minY = p.y
    if (p.y > maxY) maxY = p.y
  }
  const pad = 12
  return {
    hasData: structs.length > 0 || kills.length > 0 || drills.length > 0,
    structs,
    kills,
    drills,
    minX: minX - pad,
    maxX: maxX + pad,
    minY: minY - pad,
    maxY: maxY + pad,
    drawX: 16,
    drawY: 16,
    drawW: 448,
    drawH: 248,
  }
})

function mapToSvgX(x: number): number {
  const { minX, maxX, drawX, drawW } = mapOverlayData.value
  const span = Math.max(1, maxX - minX)
  return drawX + ((x - minX) / span) * drawW
}

function mapToSvgY(y: number): number {
  const { minY, maxY, drawY, drawH } = mapOverlayData.value
  const span = Math.max(1, maxY - minY)
  // Flip Y because HotS map coordinates increase upwards
  return drawY + (1 - (y - minY) / span) * drawH
}

const visibleMapKills = computed(() =>
  mapOverlayData.value.kills.filter(k => k.time <= effectiveScrubTime.value)
)

const visibleMapDrills = computed(() =>
  mapOverlayData.value.drills.filter(d => d.born <= effectiveScrubTime.value)
)

const activeHoveredKill = computed(() =>
  hoveredMapKillId.value
    ? visibleMapKills.value.find(k => k.id === hoveredMapKillId.value) || null
    : null
)

const activeHoveredDrill = computed(() =>
  hoveredMapDrillId.value
    ? visibleMapDrills.value.find(d => d.id === hoveredMapDrillId.value) || null
    : null
)

const activeHoveredStructLabel = computed(() => {
  if (!hoveredMapStructId.value) return null
  const st = mapOverlayData.value.structs.find(s => s.id === hoveredMapStructId.value)
  if (!st) return null
  const teamLabel = st.team === 0 ? 'Blue' : 'Red'
  const status = st.destroyedAt != null ? `Destroyed ${formatClock(st.destroyedAt)}` : 'Standing'
  return `${teamLabel} ${st.name} • ${status}`
})

const minimapImageUrl = computed(() => getMinimapImageUrl(props.match.map))
const minimapImgSize = ref<{ w: number; h: number } | null>(null)

watch(
  minimapImageUrl,
  (url) => {
    minimapImgSize.value = null
    if (!url || typeof Image === 'undefined') return
    const img = new Image()
    img.onload = () => {
      if (minimapImageUrl.value === url && img.naturalWidth > 0 && img.naturalHeight > 0) {
        minimapImgSize.value = { w: img.naturalWidth, h: img.naturalHeight }
      }
    }
    img.src = url
  },
  { immediate: true },
)

function onMapScrubInput(event: Event) {
  if (event.target instanceof HTMLInputElement) {
    mapScrubTime.value = Number(event.target.value)
  }
}
</script>

<template>
  <div class="analytics-tab">
    <!-- 1. TEAM MILESTONES & LEVEL ADVANTAGE -->
    <div class="card analytics-card">
      <div class="card-section-header">
        <div>
          <h3 class="section-title">⚖️ Team Comparison & Benchmarks</h3>
          <p class="section-sub">Level milestones, macro objectives, and combined team performance</p>
        </div>
        <div class="milestone-badges-row">
          <span v-if="team0Level10 != null || team1Level10 != null" class="milestone-chip">
            <span class="chip-label">Lvl 10:</span>
            <span class="blue-text">{{ formatClock(team0Level10) }}</span>
            <span class="vs-sep">vs</span>
            <span class="red-text">{{ formatClock(team1Level10) }}</span>
          </span>
          <span v-if="team0Level20 != null || team1Level20 != null" class="milestone-chip">
            <span class="chip-label">Lvl 20:</span>
            <span class="blue-text">{{ formatClock(team0Level20) }}</span>
            <span class="vs-sep">vs</span>
            <span class="red-text">{{ formatClock(team1Level20) }}</span>
          </span>
        </div>
      </div>

      <!-- Level Advantage Bar -->
      <div v-if="levelAdvantageSummary.hasData" class="level-adv-box">
        <div class="adv-header">
          <span class="blue-text">Blue Ahead: {{ formatPct(levelAdvantageSummary.team0Pct) }} ({{ formatClock(levelAdvantageSummary.team0Secs) }})</span>
          <span class="adv-even-label">Even: {{ formatPct(levelAdvantageSummary.evenPct) }}</span>
          <span class="red-text">Red Ahead: {{ formatPct(levelAdvantageSummary.team1Pct) }} ({{ formatClock(levelAdvantageSummary.team1Secs) }})</span>
        </div>
        <div class="adv-bar-track">
          <div class="adv-bar-blue" :style="{ width: `${levelAdvantageSummary.team0Pct}%` }" />
          <div class="adv-bar-even" :style="{ width: `${levelAdvantageSummary.evenPct}%` }" />
          <div class="adv-bar-red" :style="{ width: `${levelAdvantageSummary.team1Pct}%` }" />
        </div>
      </div>

      <!-- Side-by-Side Comparison Bars -->
      <div class="comparison-grid">
        <div v-for="row in comparisonRows" :key="row.label" class="comp-row">
          <div class="comp-val left" :class="{ winner: row.lowerIsBetter ? row.v0 < row.v1 : row.v0 > row.v1 }">
            {{ row.display0 }}
          </div>
          <div class="comp-center">
            <div class="comp-label">{{ row.label }}</div>
            <div class="comp-bar-track">
              <div class="comp-bar-blue" :style="{ width: `${barSharePct(row.v0, row.v1)}%` }" />
              <div class="comp-bar-red" :style="{ width: `${barSharePct(row.v1, row.v0)}%` }" />
            </div>
          </div>
          <div class="comp-val right" :class="{ winner: row.lowerIsBetter ? row.v1 < row.v0 : row.v1 > row.v0 }">
            {{ row.display1 }}
          </div>
        </div>
      </div>
    </div>

    <!-- 2. XP PROGRESSION CHART & SOURCE BREAKDOWN -->
    <div v-if="xpBuckets.length > 0" class="card analytics-card">
      <div class="card-section-header">
        <div>
          <h3 class="section-title">📈 Team XP Progression</h3>
          <p class="section-sub">Experience earned over time and soak efficiency breakdown</p>
        </div>
        <div class="chart-mode-toggle">
          <button
            class="mode-btn"
            :class="{ active: xpChartMode === 'total' }"
            @click="xpChartMode = 'total'"
          >
            Total XP
          </button>
          <button
            class="mode-btn"
            :class="{ active: xpChartMode === 'diff' }"
            @click="xpChartMode = 'diff'"
          >
            XP Lead / Diff
          </button>
        </div>
      </div>

      <!-- Interactive SVG Chart -->
      <div class="xp-chart-wrap">
        <svg
          class="xp-svg"
          :viewBox="`0 0 ${SVG_W} ${SVG_H}`"
          preserveAspectRatio="none"
          @pointerdown="onXpSvgPointer"
          @pointermove="onXpSvgPointer"
          @pointerleave="onXpSvgLeave"
        >
          <!-- Horizontal Grid Lines -->
          <line :x1="PAD_L" :x2="SVG_W - PAD_R" :y1="PAD_T" :y2="PAD_T" class="xp-grid" />
          <line :x1="PAD_L" :x2="SVG_W - PAD_R" :y1="PAD_T + PLOT_H / 2" :y2="PAD_T + PLOT_H / 2" class="xp-grid" />
          <line :x1="PAD_L" :x2="SVG_W - PAD_R" :y1="PAD_T + PLOT_H" :y2="PAD_T + PLOT_H" class="xp-grid" />

          <!-- Y Axis Labels -->
          <template v-if="xpChartMode === 'total'">
            <text :x="PAD_L - 6" :y="PAD_T + 4" class="xp-axis-lbl" text-anchor="end">{{ Math.round(maxTotalXp / 1000) }}k</text>
            <text :x="PAD_L - 6" :y="PAD_T + PLOT_H / 2 + 4" class="xp-axis-lbl" text-anchor="end">{{ Math.round(maxTotalXp / 2000) }}k</text>
            <text :x="PAD_L - 6" :y="PAD_T + PLOT_H + 4" class="xp-axis-lbl" text-anchor="end">0</text>
            <path :d="team0LinePath" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linejoin="round" />
            <path :d="team1LinePath" fill="none" stroke="#f87171" stroke-width="2.5" stroke-linejoin="round" />
          </template>
          <template v-else>
            <text :x="PAD_L - 6" :y="PAD_T + 4" class="xp-axis-lbl" text-anchor="end">+{{ Math.round(maxAbsDiff / 1000) }}k</text>
            <text :x="PAD_L - 6" :y="PAD_T + PLOT_H / 2 + 4" class="xp-axis-lbl" text-anchor="end">0</text>
            <text :x="PAD_L - 6" :y="PAD_T + PLOT_H + 4" class="xp-axis-lbl" text-anchor="end">-{{ Math.round(maxAbsDiff / 1000) }}k</text>
            <path :d="diffAreaPath" fill="rgba(56, 189, 248, 0.16)" />
            <path :d="diffLinePath" fill="none" stroke="#fbbf24" stroke-width="2.5" stroke-linejoin="round" />
          </template>

          <!-- X Axis Time Labels -->
          <text :x="PAD_L" :y="SVG_H - 6" class="xp-axis-lbl" text-anchor="start">
            {{ formatClock(xpBuckets[0]?.time) }}
          </text>
          <text :x="PAD_L + PLOT_W / 2" :y="SVG_H - 6" class="xp-axis-lbl" text-anchor="middle">
            {{ formatClock(xpBuckets[Math.floor(xpBuckets.length / 2)]?.time) }}
          </text>
          <text :x="SVG_W - PAD_R" :y="SVG_H - 6" class="xp-axis-lbl" text-anchor="end">
            {{ formatClock(xpBuckets[xpBuckets.length - 1]?.time) }}
          </text>

          <!-- Crosshair -->
          <line
            v-if="activeXpBucket"
            :x1="activeXpX"
            :x2="activeXpX"
            :y1="PAD_T"
            :y2="PAD_T + PLOT_H"
            class="xp-crosshair"
          />
        </svg>

        <!-- Active Snapshot Readout -->
        <div v-if="activeXpBucket" class="xp-readout-bar">
          <span class="readout-time">⏱ {{ formatClock(activeXpBucket.time) }}</span>
          <span class="blue-text">
            Blue (Lvl {{ activeXpBucket.team0?.teamLevel ?? '-' }}):
            <strong>{{ formatNum(activeXpBucket.total0) }} XP</strong>
          </span>
          <span class="red-text">
            Red (Lvl {{ activeXpBucket.team1?.teamLevel ?? '-' }}):
            <strong>{{ formatNum(activeXpBucket.total1) }} XP</strong>
          </span>
          <span class="readout-diff" :class="activeXpBucket.diff >= 0 ? 'blue-text' : 'red-text'">
            Diff: {{ activeXpBucket.diff >= 0 ? '+' : '' }}{{ formatNum(activeXpBucket.diff) }}
          </span>
        </div>
      </div>

      <!-- XP Sources Stacked Breakdown -->
      <div class="xp-sources-grid">
        <div class="xp-source-card">
          <div class="source-head">
            <span class="blue-text">Blue Team XP Sources</span>
            <span class="soak-pill">Minion Soak: {{ formatPct(xpSources0.soakPct) }}</span>
          </div>
          <div class="source-bar">
            <div class="seg-minion" :style="{ width: `${(xpSources0.minion / xpSources0.total) * 100}%` }" :title="`Minions: ${formatNum(xpSources0.minion)}`" />
            <div class="seg-hero" :style="{ width: `${(xpSources0.hero / xpSources0.total) * 100}%` }" :title="`Heroes: ${formatNum(xpSources0.hero)}`" />
            <div class="seg-struct" :style="{ width: `${(xpSources0.structure / xpSources0.total) * 100}%` }" :title="`Structures: ${formatNum(xpSources0.structure)}`" />
            <div class="seg-creep" :style="{ width: `${(xpSources0.creep / xpSources0.total) * 100}%` }" :title="`Mercs: ${formatNum(xpSources0.creep)}`" />
            <div class="seg-trickle" :style="{ width: `${(xpSources0.trickle / xpSources0.total) * 100}%` }" :title="`Trickle: ${formatNum(xpSources0.trickle)}`" />
          </div>
          <div class="source-legend">
            <span><i class="dot seg-minion" />Minions {{ formatNum(xpSources0.minion) }}</span>
            <span><i class="dot seg-hero" />Kills {{ formatNum(xpSources0.hero) }}</span>
            <span><i class="dot seg-struct" />Structures {{ formatNum(xpSources0.structure) }}</span>
            <span><i class="dot seg-creep" />Mercs {{ formatNum(xpSources0.creep) }}</span>
            <span><i class="dot seg-trickle" />Passive {{ formatNum(xpSources0.trickle) }}</span>
          </div>
        </div>

        <div class="xp-source-card">
          <div class="source-head">
            <span class="red-text">Red Team XP Sources</span>
            <span class="soak-pill">Minion Soak: {{ formatPct(xpSources1.soakPct) }}</span>
          </div>
          <div class="source-bar">
            <div class="seg-minion" :style="{ width: `${(xpSources1.minion / xpSources1.total) * 100}%` }" :title="`Minions: ${formatNum(xpSources1.minion)}`" />
            <div class="seg-hero" :style="{ width: `${(xpSources1.hero / xpSources1.total) * 100}%` }" :title="`Heroes: ${formatNum(xpSources1.hero)}`" />
            <div class="seg-struct" :style="{ width: `${(xpSources1.structure / xpSources1.total) * 100}%` }" :title="`Structures: ${formatNum(xpSources1.structure)}`" />
            <div class="seg-creep" :style="{ width: `${(xpSources1.creep / xpSources1.total) * 100}%` }" :title="`Mercs: ${formatNum(xpSources1.creep)}`" />
            <div class="seg-trickle" :style="{ width: `${(xpSources1.trickle / xpSources1.total) * 100}%` }" :title="`Trickle: ${formatNum(xpSources1.trickle)}`" />
          </div>
          <div class="source-legend">
            <span><i class="dot seg-minion" />Minions {{ formatNum(xpSources1.minion) }}</span>
            <span><i class="dot seg-hero" />Kills {{ formatNum(xpSources1.hero) }}</span>
            <span><i class="dot seg-struct" />Structures {{ formatNum(xpSources1.structure) }}</span>
            <span><i class="dot seg-creep" />Mercs {{ formatNum(xpSources1.creep) }}</span>
            <span><i class="dot seg-trickle" />Passive {{ formatNum(xpSources1.trickle) }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- 2.5. KILL / DEATH & STRUCTURE MAP OVERLAY -->
    <div v-if="mapOverlayData.hasData" id="map" class="card analytics-card">
      <div class="card-section-header">
        <div>
          <h3 class="section-title">
            🗺️ Kill &amp; Structure Map Overlay
            <a
              href="#map"
              class="section-anchor"
              title="Link to Kill & Structure Map Overlay"
            >#</a>
          </h3>
          <p class="section-sub">
            {{ visibleMapKills.length }} / {{ mapOverlayData.kills.length }} takedowns<template v-if="mapOverlayData.drills.length > 0">, {{ visibleMapDrills.length }} / {{ mapOverlayData.drills.length }} drills</template> up to
            <strong>{{ formatClock(effectiveScrubTime) }}</strong>
          </p>
        </div>
        <div class="map-scrub-controls">
          <input
            type="range"
            min="0"
            :max="Math.max(1, Math.round(match.length || 1))"
            :value="Math.round(effectiveScrubTime)"
            class="map-scrub-slider"
            @input="onMapScrubInput"
          />
          <button
            v-if="mapScrubTime != null"
            type="button"
            class="filter-pill"
            @click="mapScrubTime = null"
          >
            Full Match
          </button>
        </div>
      </div>

      <div class="map-overlay-stage">
        <svg class="map-overlay-svg" viewBox="0 0 480 280">
          <!-- Battleground Background & Minimap Image -->
          <rect x="8" y="8" width="464" height="264" rx="10" fill="rgba(15, 23, 42, 0.85)" stroke="rgba(255,255,255,0.08)" />
          <image
            v-if="minimapImageUrl"
            :href="minimapImageUrl"
            x="8"
            y="8"
            width="464"
            height="264"
            preserveAspectRatio="xMidYMid meet"
            opacity="0.52"
          />

          <!-- Structures -->
          <g v-for="st in mapOverlayData.structs" :key="st.id">
            <rect
              v-if="st.isMajor"
              :x="mapToSvgX(st.x) - 5"
              :y="mapToSvgY(st.y) - 5"
              width="10"
              height="10"
              rx="2"
              :class="[
                st.team === 0 ? 'struct-blue' : 'struct-red',
                st.destroyedAt != null && st.destroyedAt <= effectiveScrubTime ? 'struct-destroyed' : '',
                hoveredMapStructId === st.id ? 'struct-hovered' : ''
              ]"
              @mouseenter="hoveredMapStructId = st.id"
              @mouseleave="hoveredMapStructId = null"
            >
              <title>{{ st.team === 0 ? 'Blue' : 'Red' }} {{ st.name }}{{ st.destroyedAt ? ` (Destroyed ${formatClock(st.destroyedAt)})` : '' }}</title>
            </rect>
            <circle
              v-else
              :cx="mapToSvgX(st.x)"
              :cy="mapToSvgY(st.y)"
              :r="hoveredMapStructId === st.id ? 4 : 2.4"
              :class="[
                st.team === 0 ? 'struct-blue-sm' : 'struct-red-sm',
                st.destroyedAt != null && st.destroyedAt <= effectiveScrubTime ? 'struct-destroyed' : ''
              ]"
              @mouseenter="hoveredMapStructId = st.id"
              @mouseleave="hoveredMapStructId = null"
            >
              <title>{{ st.team === 0 ? 'Blue' : 'Red' }} {{ st.name }}{{ st.destroyedAt ? ` (Destroyed ${formatClock(st.destroyedAt)})` : '' }}</title>
            </circle>
          </g>

          <!-- Takedowns -->
          <g v-for="k in visibleMapKills" :key="k.id">
            <circle
              :cx="mapToSvgX(k.x)"
              :cy="mapToSvgY(k.y)"
              :r="hoveredMapKillId === k.id ? 7.5 : 5"
              :class="k.killerTeam === 0 ? 'kill-dot-blue' : k.killerTeam === 1 ? 'kill-dot-red' : 'kill-dot-neutral'"
              @mouseenter="hoveredMapKillId = k.id"
              @mouseleave="hoveredMapKillId = null"
            >
              <title>{{ k.label }}</title>
            </circle>
          </g>

          <!-- Tychus Laser Drills -->
          <g v-for="d in visibleMapDrills" :key="d.id">
            <polygon
              :points="`${mapToSvgX(d.x)},${mapToSvgY(d.y) - (hoveredMapDrillId === d.id ? 7.5 : 5.5)} ${mapToSvgX(d.x) + (hoveredMapDrillId === d.id ? 7.5 : 5.5)},${mapToSvgY(d.y)} ${mapToSvgX(d.x)},${mapToSvgY(d.y) + (hoveredMapDrillId === d.id ? 7.5 : 5.5)} ${mapToSvgX(d.x) - (hoveredMapDrillId === d.id ? 7.5 : 5.5)},${mapToSvgY(d.y)}`"
              :class="[
                d.team === 0 ? 'drill-dot-blue' : 'drill-dot-red',
                d.died != null && effectiveScrubTime > d.died ? 'drill-expired' : 'drill-active'
              ]"
              @mouseenter="hoveredMapDrillId = d.id"
              @mouseleave="hoveredMapDrillId = null"
            >
              <title>{{ d.label }}</title>
            </polygon>
          </g>
        </svg>

        <div class="map-overlay-footer">
          <div class="map-legend">
            <span><i class="dot kill-blue-bg" />Blue Kill</span>
            <span><i class="dot kill-red-bg" />Red Kill</span>
            <span><i class="sq struct-blue-bg" />Blue Fort/Keep</span>
            <span><i class="sq struct-red-bg" />Red Fort/Keep</span>
            <span><i class="sq struct-dead-bg" />Destroyed</span>
            <span v-if="mapOverlayData.drills.length > 0"><i class="diamond drill-bg" />Laser Drill</span>
          </div>
          <div class="hovered-kill-readout">
            {{ activeHoveredKill ? activeHoveredKill.label : activeHoveredDrill ? activeHoveredDrill.label : activeHoveredStructLabel || 'Hover any kill, drill, or structure marker to inspect details' }}
          </div>
        </div>
      </div>
    </div>

    <!-- 3. CHRONOLOGICAL MATCH TIMELINE -->
    <div class="card analytics-card">
      <div class="card-section-header">
        <div>
          <h3 class="section-title">⏱️ Chronological Match Timeline</h3>
          <p class="section-sub">{{ filteredTimelineEvents.length }} events recorded across the match</p>
        </div>
        <div class="timeline-filters">
          <button
            v-for="f in visibleTimelineFilters"
            :key="f.id"
            class="filter-pill"
            :class="{ active: timelineFilter === f.id }"
            @click="timelineFilter = f.id"
          >
            {{ f.label }}
          </button>
        </div>
      </div>

      <div v-if="filteredTimelineEvents.length === 0" class="empty-timeline">
        No timeline events recorded for this filter.
      </div>

      <div v-else class="timeline-feed">
        <div
          v-for="ev in filteredTimelineEvents"
          :key="ev.id"
          class="timeline-item"
          :class="ev.team === 0 ? 'team-blue' : ev.team === 1 ? 'team-red' : 'team-neutral'"
        >
          <span class="tl-time">{{ formatClock(ev.time) }}</span>
          <span class="tl-icon">{{ ev.icon }}</span>
          <div class="tl-body">
            <div class="tl-title">{{ ev.title }}</div>
            <div class="tl-detail">{{ ev.detail }}</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.analytics-tab {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}

.analytics-card {
  padding: 1.4rem 1.6rem;
}

.card-section-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 1rem;
  margin-bottom: 1.15rem;
}

.section-title {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 700;
  color: #fff;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
}

.section-anchor {
  color: var(--text-muted);
  text-decoration: none;
  font-weight: 600;
  opacity: 0.45;
  transition: opacity 0.15s ease, color 0.15s ease;
}

.section-anchor:hover {
  opacity: 1;
  color: #38bdf8;
}

.section-sub {
  margin: 0.2rem 0 0;
  font-size: 0.82rem;
  color: var(--text-dim);
}

.blue-text {
  color: #38bdf8;
}

.red-text {
  color: #f87171;
}

.milestone-badges-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

.milestone-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.3rem 0.7rem;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.1);
  font-size: 0.8rem;
  font-family: var(--font-mono);
  font-weight: 600;
}

.chip-label {
  color: var(--text-muted);
}

.vs-sep {
  color: var(--text-dim);
  font-size: 0.72rem;
}

/* Level Advantage Bar */
.level-adv-box {
  margin-bottom: 1.25rem;
}

.adv-header {
  display: flex;
  justify-content: space-between;
  font-size: 0.78rem;
  font-weight: 600;
  margin-bottom: 0.4rem;
}

.adv-even-label {
  color: var(--text-dim);
}

.adv-bar-track {
  display: flex;
  height: 10px;
  border-radius: 999px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.06);
}

.adv-bar-blue {
  background: #38bdf8;
}

.adv-bar-even {
  background: rgba(148, 163, 184, 0.3);
}

.adv-bar-red {
  background: #f87171;
}

/* Comparison Grid */
.comparison-grid {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.comp-row {
  display: grid;
  grid-template-columns: 95px 1fr 95px;
  align-items: center;
  gap: 0.9rem;
}

.comp-val {
  font-family: var(--font-mono);
  font-size: 0.88rem;
  font-weight: 600;
  color: var(--text-muted);
}

.comp-val.left {
  text-align: right;
}

.comp-val.right {
  text-align: left;
}

.comp-val.winner {
  color: #fff;
  font-weight: 800;
}

.comp-center {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.comp-label {
  text-align: center;
  font-size: 0.75rem;
  color: var(--text-dim);
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.comp-bar-track {
  display: flex;
  height: 8px;
  border-radius: 999px;
  overflow: hidden;
  gap: 2px;
}

.comp-bar-blue {
  background: linear-gradient(90deg, rgba(56, 189, 248, 0.45), #38bdf8);
  border-radius: 999px 0 0 999px;
}

.comp-bar-red {
  background: linear-gradient(90deg, #f87171, rgba(248, 113, 113, 0.45));
  border-radius: 0 999px 999px 0;
}

/* XP Chart */
.chart-mode-toggle {
  display: inline-flex;
  background: rgba(0, 0, 0, 0.35);
  border: 1px solid rgba(255, 255, 255, 0.1);
  border-radius: 8px;
  padding: 3px;
}

.mode-btn {
  border: none;
  background: transparent;
  color: var(--text-muted);
  font-size: 0.78rem;
  font-weight: 600;
  padding: 0.35rem 0.75rem;
  border-radius: 6px;
  cursor: pointer;
}

.mode-btn.active {
  background: rgba(56, 189, 248, 0.2);
  color: #38bdf8;
}

.xp-chart-wrap {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.xp-svg {
  width: 100%;
  height: 220px;
  touch-action: none;
}

.xp-grid {
  stroke: rgba(255, 255, 255, 0.08);
  stroke-dasharray: 3 4;
}

.xp-axis-lbl {
  fill: #64748b;
  font-size: 10px;
  font-family: var(--font-mono);
}

.xp-crosshair {
  stroke: rgba(255, 255, 255, 0.35);
  stroke-width: 1.2;
  stroke-dasharray: 2 2;
}

.xp-readout-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem;
  padding: 0.6rem 0.9rem;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.35);
  border: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 0.84rem;
}

.readout-time {
  font-family: var(--font-mono);
  font-weight: 700;
  color: #fff;
}

.readout-diff {
  margin-left: auto;
  font-family: var(--font-mono);
  font-weight: 700;
}

/* XP Sources */
.xp-sources-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 1rem;
  margin-top: 1.15rem;
}

.xp-source-card {
  background: rgba(0, 0, 0, 0.28);
  border: 1px solid rgba(255, 255, 255, 0.07);
  border-radius: 10px;
  padding: 0.85rem 1rem;
}

.source-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 0.84rem;
  font-weight: 700;
  margin-bottom: 0.55rem;
}

.soak-pill {
  font-size: 0.74rem;
  font-family: var(--font-mono);
  color: #cbd5e1;
  background: rgba(255, 255, 255, 0.06);
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
}

.source-bar {
  display: flex;
  height: 10px;
  border-radius: 999px;
  overflow: hidden;
  margin-bottom: 0.6rem;
}

.seg-minion { background: #38bdf8; }
.seg-hero { background: #f43f5e; }
.seg-struct { background: #f59e0b; }
.seg-creep { background: #10b981; }
.seg-trickle { background: #64748b; }

.source-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 0.85rem;
  font-size: 0.74rem;
  color: var(--text-muted);
}

.source-legend span {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
}

/* Timeline */
.timeline-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.filter-pill {
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.04);
  color: var(--text-muted);
  font-size: 0.76rem;
  font-weight: 600;
  padding: 0.3rem 0.65rem;
  border-radius: 999px;
  cursor: pointer;
}

.filter-pill.active {
  background: rgba(56, 189, 248, 0.18);
  border-color: rgba(56, 189, 248, 0.45);
  color: #38bdf8;
}

.empty-timeline {
  text-align: center;
  padding: 2rem;
  color: var(--text-dim);
  font-size: 0.88rem;
}

.timeline-feed {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  max-height: 460px;
  overflow-y: auto;
  padding-right: 0.35rem;
}

.timeline-item {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.55rem 0.85rem;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.03);
  border-left: 3px solid #64748b;
}

.timeline-item.team-blue {
  border-left-color: #38bdf8;
}

.timeline-item.team-red {
  border-left-color: #f87171;
}

.tl-time {
  font-family: var(--font-mono);
  font-size: 0.8rem;
  font-weight: 700;
  color: #cbd5e1;
  min-width: 44px;
}

.tl-icon {
  font-size: 1rem;
}

.tl-body {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.tl-title {
  font-size: 0.86rem;
  font-weight: 600;
  color: #fff;
}

.tl-detail {
  font-size: 0.74rem;
  color: var(--text-dim);
}

/* Kill & Structure Map Overlay */
.map-scrub-controls {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.map-scrub-slider {
  width: 180px;
  accent-color: #38bdf8;
}

.map-overlay-stage {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.map-overlay-svg {
  width: 100%;
  max-height: 300px;
  background: rgba(2, 6, 23, 0.55);
  border-radius: 10px;
}

.struct-blue {
  fill: rgba(56, 189, 248, 0.35);
  stroke: #38bdf8;
  stroke-width: 1.4;
  cursor: pointer;
}

.struct-red {
  fill: rgba(248, 113, 113, 0.35);
  stroke: #f87171;
  stroke-width: 1.4;
  cursor: pointer;
}

.struct-blue-sm {
  fill: rgba(56, 189, 248, 0.45);
  cursor: pointer;
}

.struct-red-sm {
  fill: rgba(248, 113, 113, 0.45);
  cursor: pointer;
}

.struct-hovered {
  stroke-width: 2.2;
}

.struct-destroyed {
  opacity: 0.22;
  stroke-dasharray: 2 2;
}

.kill-dot-blue {
  fill: rgba(56, 189, 248, 0.85);
  stroke: #0f172a;
  stroke-width: 1.3;
  cursor: pointer;
}

.kill-dot-red {
  fill: rgba(248, 113, 113, 0.85);
  stroke: #0f172a;
  stroke-width: 1.3;
  cursor: pointer;
}

.kill-dot-neutral {
  fill: rgba(148, 163, 184, 0.85);
  stroke: #0f172a;
  stroke-width: 1.3;
  cursor: pointer;
}

.map-overlay-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.6rem;
  font-size: 0.76rem;
}

.map-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  color: var(--text-muted);
}

.map-legend span {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
}

.sq {
  width: 9px;
  height: 9px;
  border-radius: 2px;
  display: inline-block;
}

.kill-blue-bg { background: #38bdf8; }
.kill-red-bg { background: #f87171; }
.struct-blue-bg { border: 1.5px solid #38bdf8; background: rgba(56, 189, 248, 0.3); }
.struct-red-bg { border: 1.5px solid #f87171; background: rgba(248, 113, 113, 0.3); }
.struct-dead-bg { border: 1.5px dashed #94a3b8; opacity: 0.4; }

.diamond {
  width: 8px;
  height: 8px;
  display: inline-block;
  transform: rotate(45deg);
}

.drill-bg {
  background: #f59e0b;
  border: 1px solid #fef3c7;
}

.drill-dot-blue {
  fill: rgba(245, 158, 11, 0.9);
  stroke: #38bdf8;
  stroke-width: 1.6;
  cursor: pointer;
}

.drill-dot-red {
  fill: rgba(245, 158, 11, 0.9);
  stroke: #f87171;
  stroke-width: 1.6;
  cursor: pointer;
}

.drill-dot-blue.drill-expired,
.drill-dot-red.drill-expired {
  opacity: 0.55;
}

.hovered-kill-readout {
  font-family: var(--font-mono);
  color: #e2e8f0;
}
</style>
