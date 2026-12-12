<script setup lang="ts">
import type { HeroDrillStats } from '../types'

defineProps<{
  stats: HeroDrillStats
}>()
</script>

<template>
  <div class="card drill-hero-card">
    <div class="drill-hero-header">
      <h3 class="drill-hero-title">🔫 Drakken Laser Drill Stats</h3>
      <span class="drill-hero-sub">
        Across {{ stats.matchesWithData }} tracked {{ stats.matchesWithData === 1 ? 'match' : 'matches' }} ({{ stats.totalDrills }} deployments)
      </span>
    </div>
    <div class="drill-hero-grid">
      <div class="drill-hero-stat">
        <span class="drill-hero-label">Avg Uptime / Match</span>
        <span class="drill-hero-val">{{ stats.avgUptimePerMatch }}s</span>
      </div>
      <div class="drill-hero-stat">
        <span class="drill-hero-label">Avg Drills / Match</span>
        <span class="drill-hero-val">{{ stats.avgDrillsPerMatch }}</span>
      </div>
      <div class="drill-hero-stat">
        <span class="drill-hero-label">Avg Drill Duration</span>
        <span class="drill-hero-val">{{ stats.avgDurationPerDrill }}s</span>
      </div>
      <div class="drill-hero-stat">
        <span class="drill-hero-label">Destroyed Early</span>
        <span class="drill-hero-val">{{ stats.destroyedEarlyPct }}%</span>
      </div>
      <div v-if="stats.winRateHighUptimePct != null && stats.winRateLowUptimePct != null" class="drill-hero-stat">
        <span class="drill-hero-label">WR (High vs Low Uptime)</span>
        <span class="drill-hero-val">
          <span :class="stats.winRateHighUptimePct >= 50 ? 'wr-positive' : 'wr-negative'">{{ stats.winRateHighUptimePct }}%</span>
          <span class="drill-hero-vs"> vs </span>
          <span :class="stats.winRateLowUptimePct >= 50 ? 'wr-positive' : 'wr-negative'">{{ stats.winRateLowUptimePct }}%</span>
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.drill-hero-card {
  margin-bottom: 1.5rem;
  padding: 1.15rem 1.35rem;
}

.drill-hero-header {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 0.9rem;
}

.drill-hero-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  color: #f8fafc;
}

.drill-hero-sub {
  font-size: 0.8rem;
  color: var(--text-muted);
}

.drill-hero-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 0.85rem;
}

.drill-hero-stat {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.65rem 0.8rem;
  border-radius: 8px;
  background: rgba(15, 23, 42, 0.55);
  border: 1px solid rgba(255, 255, 255, 0.06);
}

.drill-hero-label {
  font-size: 0.72rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-muted);
}

.drill-hero-val {
  font-family: var(--font-mono);
  font-size: 1.05rem;
  font-weight: 700;
  color: #fbbf24;
}

.drill-hero-vs {
  font-size: 0.8rem;
  font-weight: 400;
  color: var(--text-muted);
}
</style>
