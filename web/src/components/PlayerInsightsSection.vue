<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { PlayerMapStat, PlayerRelationStat } from '../types'
import { formatDuration, getMapImageUrl } from '../utils/hots'

interface Props {
  mapStats?: PlayerMapStat[]
  teammates?: PlayerRelationStat[]
  opponents?: PlayerRelationStat[]
  teammateSort?: 'games' | 'wr'
  teammateAsc?: boolean
  opponentSort?: 'games' | 'wr'
  opponentAsc?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  mapStats: () => [],
  teammates: () => [],
  opponents: () => [],
  teammateSort: 'wr',
  teammateAsc: false,
  opponentSort: 'wr',
  opponentAsc: false,
})

const emit = defineEmits<{
  (e: 'update:relation-sort', payload: { section: 'ally' | 'opp'; sort: 'games' | 'wr'; asc: boolean }): void
}>()

type InsightSortKey = 'games' | 'wr'

const mapSort = ref<InsightSortKey>('wr')
const mapAsc = ref(false)
const allySort = computed(() => props.teammateSort)
const allyAsc = computed(() => props.teammateAsc)
const oppSort = computed(() => props.opponentSort)
const oppAsc = computed(() => props.opponentAsc)

function toggleSort(section: 'map' | 'ally' | 'opp', key: InsightSortKey) {
  if (section === 'map') {
    if (mapSort.value === key) {
      mapAsc.value = !mapAsc.value
    } else {
      mapSort.value = key
      mapAsc.value = false
    }
    return
  }

  const currentSort = section === 'ally' ? allySort.value : oppSort.value
  const currentAsc = section === 'ally' ? allyAsc.value : oppAsc.value
  const nextAsc = currentSort === key ? !currentAsc : false
  emit('update:relation-sort', { section, sort: key, asc: nextAsc })
}

function sortByKey<T extends { games: number; winRatePct: number }>(
  items: T[],
  key: InsightSortKey,
  asc: boolean
): T[] {
  const dir = asc ? 1 : -1
  return [...items].sort((a, b) => {
    const primary = key === 'wr' ? a.winRatePct - b.winRatePct : a.games - b.games
    if (primary !== 0) return primary * dir
    const secondary = key === 'wr' ? b.games - a.games : b.winRatePct - a.winRatePct
    return secondary
  })
}

const sortedMaps = computed(() => sortByKey(props.mapStats, mapSort.value, mapAsc.value))
const sortedTeammates = computed(() => sortByKey(props.teammates, allySort.value, allyAsc.value))
const sortedOpponents = computed(() => sortByKey(props.opponents, oppSort.value, oppAsc.value))

const router = useRouter()

function hideImg(event: Event) {
  if (event.target instanceof HTMLElement) {
    event.target.style.display = 'none'
  }
}

function getPlayerRoute(rel: PlayerRelationStat): string {
  if (rel.rowId) return `/player/${rel.rowId}`
  if (rel.battleTag) return `/player/${encodeURIComponent(rel.battleTag.replace('#', '-'))}`
  return '#'
}
</script>

<template>
  <div v-if="mapStats.length > 0 || teammates.length > 0 || opponents.length > 0" class="insights-grid">
    <!-- Map Win Rates -->
    <div v-if="sortedMaps.length > 0" class="card insight-card">
      <div class="insight-head">
        <span class="insight-title">🗺️ Battleground Win Rates</span>
        <div class="sort-pills">
          <button
            type="button"
            class="sort-pill"
            :class="{ active: mapSort === 'games' }"
            @click="toggleSort('map', 'games')"
          >
            Games {{ mapSort === 'games' ? (mapAsc ? '▲' : '▼') : '' }}
          </button>
          <button
            type="button"
            class="sort-pill"
            :class="{ active: mapSort === 'wr' }"
            @click="toggleSort('map', 'wr')"
          >
            Win % {{ mapSort === 'wr' ? (mapAsc ? '▲' : '▼') : '' }}
          </button>
        </div>
      </div>
      <div class="insight-list">
        <div v-for="m in sortedMaps" :key="m.map" class="map-row">
          <img :src="getMapImageUrl(m.map)" :alt="m.map" class="map-thumb" @error="hideImg" />
          <div class="map-info">
            <div class="map-name-row">
              <span class="row-name">{{ m.map }}</span>
              <span class="row-wr" :class="m.winRatePct >= 50 ? 'wr-good' : 'wr-bad'">
                {{ m.winRatePct }}%
              </span>
            </div>
            <div class="map-meta-row">
              <span>{{ m.games }}g ({{ m.wins }}W-{{ m.losses }}L)</span>
              <span>•</span>
              <span>{{ m.avgKda.toFixed(1) }} KDA</span>
              <span>•</span>
              <span>{{ formatDuration(m.avgLength) }}</span>
            </div>
            <div class="mini-bar-track">
              <div class="mini-bar-fill" :class="m.winRatePct >= 50 ? 'fill-good' : 'fill-bad'" :style="{ width: `${m.winRatePct}%` }" />
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Top Teammates -->
    <div v-if="sortedTeammates.length > 0" class="card insight-card">
      <div class="insight-head">
        <span class="insight-title">
          {{ allySort === 'games' ? '🤝 Teammates you have the most fun with' : '🤝 Top Teammates' }}
        </span>
        <div class="sort-pills">
          <button
            type="button"
            class="sort-pill"
            :class="{ active: allySort === 'games' }"
            @click="toggleSort('ally', 'games')"
          >
            Games {{ allySort === 'games' ? (allyAsc ? '▲' : '▼') : '' }}
          </button>
          <button
            type="button"
            class="sort-pill"
            :class="{ active: allySort === 'wr' }"
            @click="toggleSort('ally', 'wr')"
          >
            Win % {{ allySort === 'wr' ? (allyAsc ? '▲' : '▼') : '' }}
          </button>
        </div>
      </div>
      <div class="insight-list">
        <router-link
          v-for="t in sortedTeammates"
          :key="`ally-${t.battleTag}`"
          :to="getPlayerRoute(t)"
          class="relation-row"
        >
          <div class="rel-left">
            <span class="row-name">{{ t.name }}</span>
            <span class="rel-games">{{ t.games }}g ({{ t.wins }}W-{{ t.losses }}L)</span>
          </div>
          <span class="row-wr" :class="t.winRatePct >= 50 ? 'wr-good' : 'wr-bad'">
            {{ t.winRatePct }}%
          </span>
        </router-link>
      </div>
    </div>

    <!-- Top Rivals / Opponents -->
    <div v-if="sortedOpponents.length > 0" class="card insight-card">
      <div class="insight-head">
        <span class="insight-title">⚔️ Top Rivals</span>
        <div class="sort-pills">
          <button
            type="button"
            class="sort-pill"
            :class="{ active: oppSort === 'games' }"
            @click="toggleSort('opp', 'games')"
          >
            Games {{ oppSort === 'games' ? (oppAsc ? '▲' : '▼') : '' }}
          </button>
          <button
            type="button"
            class="sort-pill"
            :class="{ active: oppSort === 'wr' }"
            @click="toggleSort('opp', 'wr')"
          >
            Win % {{ oppSort === 'wr' ? (oppAsc ? '▲' : '▼') : '' }}
          </button>
        </div>
      </div>
      <div class="insight-list">
        <router-link
          v-for="o in sortedOpponents"
          :key="`opp-${o.battleTag}`"
          :to="getPlayerRoute(o)"
          class="relation-row"
        >
          <div class="rel-left">
            <span class="row-name">{{ o.name }}</span>
            <span class="rel-games">{{ o.games }}g ({{ o.wins }}W-{{ o.losses }}L)</span>
          </div>
          <span class="row-wr" :class="o.winRatePct >= 50 ? 'wr-good' : 'wr-bad'">
            {{ o.winRatePct }}%
          </span>
        </router-link>
      </div>
    </div>
  </div>
</template>

<style scoped>
.insights-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
  gap: 1.25rem;
  margin-bottom: 1.5rem;
}

.insight-card {
  padding: 1.15rem 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.insight-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  padding-bottom: 0.6rem;
}

.sort-pills {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 7px;
  padding: 2px;
  flex-shrink: 0;
}

.sort-pill {
  border: none;
  background: transparent;
  color: var(--text-dim);
  font-size: 0.7rem;
  font-weight: 600;
  padding: 0.22rem 0.48rem;
  border-radius: 5px;
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.14s ease;
}

.sort-pill:hover {
  color: #e2e8f0;
}

.sort-pill.active {
  background: rgba(56, 189, 248, 0.2);
  color: #38bdf8;
}

.insight-title {
  font-size: 0.96rem;
  font-weight: 700;
  color: #fff;
  line-height: 1.25;
  text-wrap: balance;
}

.insight-sub {
  font-size: 0.74rem;
  color: var(--text-dim);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  font-weight: 600;
}

.insight-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  max-height: 310px;
  overflow-y: auto;
  padding-right: 0.25rem;
}

.map-row {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.45rem 0.55rem;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.025);
}

.map-thumb {
  width: 38px;
  height: 38px;
  border-radius: 6px;
  object-fit: cover;
  flex-shrink: 0;
  border: 1px solid rgba(255, 255, 255, 0.12);
}

.map-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.22rem;
}

.map-name-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.4rem;
}

.row-name {
  font-size: 0.86rem;
  font-weight: 600;
  color: #f1f5f9;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.map-meta-row {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.72rem;
  color: var(--text-dim);
  font-family: var(--font-mono);
}

.mini-bar-track {
  height: 4px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  overflow: hidden;
}

.mini-bar-fill {
  height: 100%;
  border-radius: 999px;
}

.fill-good {
  background: #34d399;
}

.fill-bad {
  background: #fb7185;
}

.relation-row {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  text-decoration: none;
  color: inherit;
  gap: 0.6rem;
  padding: 0.5rem 0.65rem;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.06);
  background: rgba(255, 255, 255, 0.025);
  cursor: pointer;
  text-align: left;
  transition: all 0.14s ease;
}

.relation-row:hover {
  background: rgba(56, 189, 248, 0.09);
  border-color: rgba(56, 189, 248, 0.35);
}

.rel-left {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.rel-games {
  font-size: 0.72rem;
  color: var(--text-dim);
  font-family: var(--font-mono);
}

.row-wr {
  font-family: var(--font-mono);
  font-size: 0.84rem;
  font-weight: 700;
  flex-shrink: 0;
}

.wr-good {
  color: #34d399;
}

.wr-bad {
  color: #fb7185;
}
</style>
