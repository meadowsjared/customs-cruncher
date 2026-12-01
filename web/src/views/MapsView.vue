<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { BattlegroundStat } from '../types'
import { formatDuration, getHeroImageUrl, getMapImageUrl, isAramMap } from '../utils/hots'

const router = useRouter()
const maps = ref<BattlegroundStat[]>([])
const loading = ref(true)
const error = ref<string | null>(null)
const searchQuery = ref('')
const showAram = ref(false)
const sortBy = ref<'games' | 'length_desc' | 'length_asc' | 'takedowns'>('games')

function hideBrokenImage(event: Event) {
  if (event.target instanceof HTMLElement) {
    event.target.style.display = 'none'
  }
}

function openHero(hero: string) {
  router.push(`/hero/${encodeURIComponent(hero)}`)
}

function openMatchesForMap(mapName: string) {
  router.push({ path: '/matches', query: { map: mapName } })
}

const filteredMaps = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const list = maps.value.filter((m) => {
    if (!showAram.value && isAramMap(m.map)) return false
    if (q && !m.map.toLowerCase().includes(q)) return false
    return true
  })

  return [...list].sort((a, b) => {
    if (sortBy.value === 'length_desc') return b.avgLength - a.avgLength
    if (sortBy.value === 'length_asc') return a.avgLength - b.avgLength
    if (sortBy.value === 'takedowns') return b.avgTakedowns - a.avgTakedowns
    return b.games - a.games || a.map.localeCompare(b.map)
  })
})

const totalGames = computed(() => filteredMaps.value.reduce((acc, m) => acc + m.games, 0))

onMounted(async () => {
  try {
    loading.value = true
    const res = await fetch('/api/maps')
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data: { maps: BattlegroundStat[] } = await res.json()
    maps.value = data.maps || []
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Failed to load battleground stats'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="maps-page">
    <div class="page-header card">
      <div class="header-left">
        <h1>🗺️ Battlegrounds</h1>
        <p class="header-sub">
          Win rates, side bias, objective snowballs, and top heroes across {{ filteredMaps.length }} battlegrounds
          <span v-if="totalGames > 0">({{ totalGames.toLocaleString() }} matches)</span>
        </p>
      </div>

      <div class="header-controls">
        <input
          v-model="searchQuery"
          type="text"
          class="map-search-input"
          placeholder="Filter battlegrounds..."
        />
        <select v-model="sortBy" class="map-sort-select">
          <option value="games">Most Played</option>
          <option value="length_desc">Longest Avg</option>
          <option value="length_asc">Shortest Avg</option>
          <option value="takedowns">Most Takedowns</option>
        </select>
        <label class="aram-toggle">
          <input v-model="showAram" type="checkbox" />
          <span>Include ARAM</span>
        </label>
      </div>
    </div>

    <div v-if="loading" class="state-card card">Loading battleground analytics...</div>
    <div v-else-if="error" class="state-card card error-text">{{ error }}</div>
    <div v-else-if="filteredMaps.length === 0" class="state-card card">No matching battlegrounds found.</div>

    <div v-else class="maps-grid">
      <div v-for="m in filteredMaps" :key="m.map" class="map-card card">
        <div class="map-banner">
          <img :src="getMapImageUrl(m.map)" :alt="m.map" class="map-banner-img" @error="hideBrokenImage" />
          <div class="map-banner-overlay" />
          <div class="map-banner-content">
            <div>
              <router-link :to="{ path: '/matches', query: { map: m.map } }" class="map-title-link">
                <h2 class="map-title">{{ m.map }}</h2>
              </router-link>
              <div class="map-badges">
                <span class="badge-pill">{{ m.games }} Matches</span>
                <span class="badge-pill">⏱ {{ formatDuration(m.avgLength) }} avg</span>
                <span class="badge-pill">💀 {{ m.avgTakedowns }} kills/gm</span>
                <span v-if="isAramMap(m.map)" class="badge-pill aram-pill">ARAM</span>
              </div>
            </div>
          </div>
        </div>

        <div class="map-body">
          <!-- Side Win Rate Bar -->
          <div class="side-bias-box">
            <div class="side-labels">
              <span class="blue-text">Blue {{ m.team0WinRatePct }}% ({{ m.team0Wins }}W)</span>
              <span class="side-mid">Side Win Rate</span>
              <span class="red-text">Red {{ (100 - m.team0WinRatePct).toFixed(1) }}% ({{ m.team1Wins }}W)</span>
            </div>
            <div class="side-bar-track">
              <div class="side-bar-blue" :style="{ width: `${m.team0WinRatePct}%` }" />
              <div class="side-bar-red" :style="{ width: `${Math.max(0, 100 - m.team0WinRatePct)}%` }" />
            </div>
          </div>

          <!-- Objective / Fort Snowball Rates -->
          <div v-if="m.firstObjectiveWinRatePct != null || m.firstFortWinRatePct != null" class="snowball-row">
            <div v-if="m.firstObjectiveWinRatePct != null" class="snowball-pill">
              <span class="sb-label">1st Objective Win %</span>
              <span class="sb-val">{{ m.firstObjectiveWinRatePct }}%</span>
            </div>
            <div v-if="m.firstFortWinRatePct != null" class="snowball-pill">
              <span class="sb-label">1st Fort Win %</span>
              <span class="sb-val">{{ m.firstFortWinRatePct }}%</span>
            </div>
          </div>

          <!-- Top Heroes & Highest WR Heroes -->
          <div class="heroes-strip">
            <div v-if="m.topHeroes.length > 0" class="hero-group">
              <div class="hero-group-label">Most Played</div>
              <div class="hero-chips">
                <router-link
                  v-for="h in m.topHeroes"
                  :key="`top-${m.map}-${h.hero}`"
                  :to="`/hero/${encodeURIComponent(h.hero)}`"
                  class="hero-chip"
                >
                  <img :src="getHeroImageUrl(h.hero)" :alt="h.hero" class="chip-avatar" @error="hideBrokenImage" />
                  <span class="chip-name">{{ h.hero }}</span>
                  <span class="chip-meta">{{ h.games }}g · {{ h.winRatePct }}%</span>
                </router-link>
              </div>
            </div>

            <div v-if="m.highestWinRateHeroes.length > 0" class="hero-group">
              <div class="hero-group-label">Highest Win Rate</div>
              <div class="hero-chips">
                <router-link
                  v-for="h in m.highestWinRateHeroes"
                  :key="`wr-${m.map}-${h.hero}`"
                  :to="`/hero/${encodeURIComponent(h.hero)}`"
                  class="hero-chip"
                >
                  <img :src="getHeroImageUrl(h.hero)" :alt="h.hero" class="chip-avatar" @error="hideBrokenImage" />
                  <span class="chip-name">{{ h.hero }}</span>
                  <span class="chip-meta wr-good">{{ h.winRatePct }}% ({{ h.games }}g)</span>
                </router-link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.maps-page {
  max-width: 1280px;
  margin: 0 auto;
  padding: 1.5rem 1.25rem 3rem;
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.page-header {
  padding: 1.25rem 1.5rem;
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 1rem;
}

.header-left h1 {
  margin: 0;
  font-size: 1.65rem;
  font-weight: 800;
  color: #fff;
}

.header-sub {
  margin: 0.25rem 0 0;
  font-size: 0.88rem;
  color: var(--text-dim);
}

.header-controls {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.65rem;
}

.map-search-input,
.map-sort-select {
  background: rgba(15, 23, 42, 0.75);
  border: 1px solid rgba(255, 255, 255, 0.12);
  color: #f1f5f9;
  border-radius: 8px;
  padding: 0.45rem 0.75rem;
  font-size: 0.85rem;
}

.aram-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.84rem;
  color: var(--text-muted);
  cursor: pointer;
}

.state-card {
  padding: 2.5rem;
  text-align: center;
  color: var(--text-dim);
}

.error-text {
  color: #fb7185;
}

.maps-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(380px, 1fr));
  gap: 1.25rem;
}

.map-card {
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.map-banner {
  position: relative;
  height: 118px;
  background: #0f172a;
  display: flex;
  align-items: flex-end;
  padding: 0.9rem 1.1rem;
}

.map-banner-img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0.48;
}

.map-banner-overlay {
  position: absolute;
  inset: 0;
  background: linear-gradient(180deg, rgba(15, 23, 42, 0.2) 0%, rgba(15, 23, 42, 0.94) 100%);
}

.map-banner-content {
  position: relative;
  z-index: 1;
  width: 100%;
}

.map-title {
  margin: 0 0 0.4rem;
  font-size: 1.2rem;
  font-weight: 800;
  color: #fff;
  cursor: pointer;
}

.map-title:hover {
  color: #38bdf8;
}

.map-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.badge-pill {
  font-size: 0.72rem;
  font-family: var(--font-mono);
  font-weight: 600;
  background: rgba(15, 23, 42, 0.78);
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #e2e8f0;
  padding: 0.15rem 0.5rem;
  border-radius: 999px;
}

.aram-pill {
  color: #c084fc;
  border-color: rgba(192, 132, 252, 0.4);
}

.map-body {
  padding: 1rem 1.1rem 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.side-bias-box {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.side-labels {
  display: flex;
  justify-content: space-between;
  font-size: 0.76rem;
  font-weight: 600;
}

.blue-text { color: #38bdf8; }
.red-text { color: #f87171; }
.side-mid { color: var(--text-dim); font-size: 0.72rem; }

.side-bar-track {
  display: flex;
  height: 8px;
  border-radius: 999px;
  overflow: hidden;
  gap: 2px;
}

.side-bar-blue {
  background: #38bdf8;
}

.side-bar-red {
  background: #f87171;
}

.snowball-row {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0.6rem;
}

.snowball-pill {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.4rem 0.65rem;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.035);
  border: 1px solid rgba(255, 255, 255, 0.07);
  font-size: 0.76rem;
}

.sb-label {
  color: var(--text-dim);
}

.sb-val {
  font-family: var(--font-mono);
  font-weight: 700;
  color: #fbbf24;
}

.heroes-strip {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.hero-group-label {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--text-dim);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  margin-bottom: 0.3rem;
}

.hero-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}

.map-title-link {
  text-decoration: none;
  color: inherit;
}

.hero-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.25rem 0.5rem;
  text-decoration: none;
  color: inherit;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  color: #f1f5f9;
  font-size: 0.74rem;
  cursor: pointer;
}

.hero-chip:hover {
  border-color: rgba(56, 189, 248, 0.45);
  background: rgba(56, 189, 248, 0.1);
}

.chip-avatar {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  object-fit: cover;
}

.chip-name {
  font-weight: 600;
}

.chip-meta {
  font-family: var(--font-mono);
  font-size: 0.68rem;
  color: var(--text-dim);
}

.wr-good {
  color: #34d399;
}

@media (max-width: 500px) {
  .maps-grid {
    grid-template-columns: 1fr;
  }
}
</style>
