<script setup lang="ts">
import { useRouter } from 'vue-router'
import type { HeroBuildStat, HeroMapStat, HeroMatchupStat, HeroTalentTierItem } from '../types'
import { formatTalentName, getHeroImageUrl, getMapImageUrl, getTalentImageUrl, getTalentInfo } from '../utils/hots'

interface Props {
  heroName: string
  talentTiers?: HeroTalentTierItem[][]
  popularBuilds?: HeroBuildStat[]
  mapStats?: HeroMapStat[]
  synergies?: HeroMatchupStat[]
  counters?: HeroMatchupStat[]
}

withDefaults(defineProps<Props>(), {
  talentTiers: () => [],
  popularBuilds: () => [],
  mapStats: () => [],
  synergies: () => [],
  counters: () => [],
})

const emit = defineEmits<{
  (e: 'hover-talent', event: MouseEvent, key: string | undefined, tierIdx: number): void
  (e: 'move-talent', event: MouseEvent): void
  (e: 'leave-talent'): void
}>()

const router = useRouter()

function hideImg(event: Event) {
  if (event.target instanceof HTMLElement) {
    event.target.style.display = 'none'
  }
}

function openHero(hero: string) {
  router.push(`/hero/${encodeURIComponent(hero)}`)
}
</script>

<template>
  <div class="hero-analytics-wrap">
    <!-- 1. Talent Pick & Win Rates by Tier -->
    <div v-if="talentTiers.some(t => t.length > 0)" class="card analytics-section">
      <div class="section-head">
        <h3>🌳 Talent Pick &amp; Win Rates</h3>
        <span class="head-sub">Per-tier popularity &amp; win rate</span>
      </div>

      <div class="tiers-grid">
        <div v-for="(tierItems, idx) in talentTiers" :key="`tier-${idx}`" class="tier-col">
          <div class="tier-header">Level {{ [1, 4, 7, 10, 13, 16, 20][idx] }}</div>
          <div v-if="tierItems.length === 0" class="tier-empty">No data</div>
          <div v-else class="tier-list">
            <div
              v-for="item in tierItems"
              :key="item.key"
              class="talent-stat-row"
              @mouseenter="emit('hover-talent', $event, item.key, idx)"
              @mousemove="emit('move-talent', $event)"
              @mouseleave="emit('leave-talent')"
            >
              <img
                :src="getTalentImageUrl(item.key)"
                :alt="formatTalentName(item.key)"
                class="t-icon"
                @error="hideImg"
              />
              <div class="t-info">
                <div class="t-name-row">
                  <span class="t-name">{{ getTalentInfo(item.key)?.name || formatTalentName(item.key) }}</span>
                </div>
                <div class="t-metrics">
                  <span class="t-pick">{{ item.pickRatePct }}% pick ({{ item.games }}g)</span>
                  <span class="t-wr" :class="item.winRatePct >= 50 ? 'wr-good' : 'wr-bad'">
                    {{ item.winRatePct }}% WR
                  </span>
                </div>
                <div class="t-bar-track">
                  <div class="t-bar-fill" :style="{ width: `${item.pickRatePct}%` }" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 2. Popular Full Builds -->
    <div v-if="popularBuilds.length > 0" class="card analytics-section">
      <div class="section-head">
        <h3>📜 Most Common Builds</h3>
        <span class="head-sub">Full talent paths</span>
      </div>
      <div class="builds-list">
        <div v-for="(b, bIdx) in popularBuilds" :key="`build-${bIdx}`" class="build-row">
          <div class="build-icons">
            <template v-for="(tKey, tIdx) in b.talents" :key="`b-${bIdx}-${tIdx}`">
              <div
                v-if="tKey"
                class="build-slot"
                @mouseenter="emit('hover-talent', $event, tKey, tIdx)"
                @mousemove="emit('move-talent', $event)"
                @mouseleave="emit('leave-talent')"
              >
                <img :src="getTalentImageUrl(tKey)" :alt="formatTalentName(tKey)" @error="hideImg" />
              </div>
              <div v-else class="build-slot empty-slot">-</div>
            </template>
          </div>
          <div class="build-stats">
            <span class="build-games">{{ b.games }}g ({{ b.pickRatePct }}%)</span>
            <span class="build-wr" :class="b.winRatePct >= 50 ? 'wr-good' : 'wr-bad'">
              {{ b.winRatePct }}% WR
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- 3. Maps, Synergies & Counters -->
    <div v-if="mapStats.length > 0 || synergies.length > 0 || counters.length > 0" class="hero-splits-grid">
      <div v-if="mapStats.length > 0" class="card split-card">
        <div class="section-head">
          <h3>🗺️ Battleground Win Rates</h3>
          <span class="head-sub">{{ mapStats.length }} Maps</span>
        </div>
        <div class="split-list">
          <div v-for="m in mapStats" :key="m.map" class="split-row">
            <img :src="getMapImageUrl(m.map)" :alt="m.map" class="split-thumb" @error="hideImg" />
            <div class="split-info">
              <span class="split-name">{{ m.map }}</span>
              <span class="split-meta">{{ m.games }}g ({{ m.wins }}W-{{ m.losses }}L) • {{ m.avgKda }} KDA</span>
            </div>
            <span class="split-wr" :class="m.winRatePct >= 50 ? 'wr-good' : 'wr-bad'">{{ m.winRatePct }}%</span>
          </div>
        </div>
      </div>

      <div v-if="synergies.length > 0" class="card split-card">
        <div class="section-head">
          <h3>🤝 Best Hero Synergies</h3>
          <span class="head-sub">Allies</span>
        </div>
        <div class="split-list">
          <router-link
            v-for="s in synergies"
            :key="`syn-${s.hero}`"
            :to="`/hero/${encodeURIComponent(s.hero)}`"
            class="split-row clickable"
          >
            <img :src="getHeroImageUrl(s.hero)" :alt="s.hero" class="split-avatar" @error="hideImg" />
            <div class="split-info">
              <span class="split-name">{{ s.hero }}</span>
              <span class="split-meta">{{ s.games }}g ({{ s.wins }}W-{{ s.losses }}L)</span>
            </div>
            <span class="split-wr" :class="s.winRatePct >= 50 ? 'wr-good' : 'wr-bad'">{{ s.winRatePct }}%</span>
          </router-link>
        </div>
      </div>

      <div v-if="counters.length > 0" class="card split-card">
        <div class="section-head">
          <h3>⚔️ Toughest Matchups</h3>
          <span class="head-sub">Opponents</span>
        </div>
        <div class="split-list">
          <router-link
            v-for="c in counters"
            :key="`cnt-${c.hero}`"
            :to="`/hero/${encodeURIComponent(c.hero)}`"
            class="split-row clickable"
          >
            <img :src="getHeroImageUrl(c.hero)" :alt="c.hero" class="split-avatar" @error="hideImg" />
            <div class="split-info">
              <span class="split-name">{{ c.hero }}</span>
              <span class="split-meta">{{ c.games }}g ({{ c.wins }}W-{{ c.losses }}L)</span>
            </div>
            <span class="split-wr" :class="c.winRatePct >= 50 ? 'wr-good' : 'wr-bad'">{{ c.winRatePct }}%</span>
          </router-link>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.hero-analytics-wrap {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  margin-bottom: 1.5rem;
}

.analytics-section,
.split-card {
  padding: 1.15rem 1.3rem;
}

.section-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 0.75rem;
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
  padding-bottom: 0.65rem;
  margin-bottom: 0.9rem;
}

.section-head h3 {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  color: #fff;
}

.head-sub {
  font-size: 0.74rem;
  color: var(--text-dim);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  font-weight: 600;
}

.tiers-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 0.9rem;
}

.tier-col {
  background: rgba(0, 0, 0, 0.25);
  border: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 10px;
  padding: 0.7rem 0.75rem;
}

.tier-header {
  font-size: 0.76rem;
  font-weight: 800;
  color: #38bdf8;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  margin-bottom: 0.55rem;
}

.tier-empty {
  font-size: 0.78rem;
  color: var(--text-dim);
}

.tier-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.talent-stat-row {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  cursor: pointer;
}

.t-icon {
  width: 30px;
  height: 30px;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  flex-shrink: 0;
}

.t-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.t-name {
  font-size: 0.78rem;
  font-weight: 600;
  color: #f1f5f9;
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.t-metrics {
  display: flex;
  justify-content: space-between;
  font-size: 0.69rem;
  font-family: var(--font-mono);
}

.t-pick {
  color: var(--text-dim);
}

.t-wr {
  font-weight: 700;
}

.t-bar-track {
  height: 3px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.07);
  overflow: hidden;
}

.t-bar-fill {
  height: 100%;
  background: #38bdf8;
}

/* Builds */
.builds-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.build-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.75rem;
  padding: 0.55rem 0.75rem;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid rgba(255, 255, 255, 0.06);
}

.build-icons {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.build-slot {
  width: 32px;
  height: 32px;
  border-radius: 6px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.16);
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(0, 0, 0, 0.35);
}

.build-slot img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.empty-slot {
  color: var(--text-dim);
  font-size: 0.75rem;
}

.build-stats {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  font-family: var(--font-mono);
  font-size: 0.82rem;
}

.build-games {
  color: var(--text-muted);
}

.build-wr {
  font-weight: 700;
}

/* Splits */
.hero-splits-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 1.25rem;
}

.split-list {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  max-height: 290px;
  overflow-y: auto;
  padding-right: 0.25rem;
}

.split-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 0.65rem;
  text-decoration: none;
  color: inherit;
  padding: 0.45rem 0.6rem;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.025);
  border: 1px solid rgba(255, 255, 255, 0.05);
  text-align: left;
}

.split-row.clickable {
  cursor: pointer;
}

.split-row.clickable:hover {
  background: rgba(56, 189, 248, 0.09);
  border-color: rgba(56, 189, 248, 0.35);
}

.split-thumb {
  width: 34px;
  height: 34px;
  border-radius: 6px;
  object-fit: cover;
  flex-shrink: 0;
}

.split-avatar {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  object-fit: cover;
  flex-shrink: 0;
}

.split-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.split-name {
  font-size: 0.84rem;
  font-weight: 600;
  color: #f1f5f9;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.split-meta {
  font-size: 0.71rem;
  color: var(--text-dim);
  font-family: var(--font-mono);
}

.split-wr {
  font-family: var(--font-mono);
  font-size: 0.82rem;
  font-weight: 700;
  flex-shrink: 0;
}

.wr-good { color: #34d399; }
.wr-bad { color: #fb7185; }
</style>
