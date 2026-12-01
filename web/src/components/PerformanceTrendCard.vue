<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import type { PlayerPerformancePoint } from '../types'

interface Props {
  history?: PlayerPerformancePoint[]
}

const props = withDefaults(defineProps<Props>(), {
  history: () => [],
})

const router = useRouter()

type TrendMetric = 'wr' | 'kda' | 'dpm' | 'deaths'
const activeMetric = ref<TrendMetric>('wr')
const hoveredIdx = ref<number | null>(null)

const METRIC_OPTIONS: Array<{ id: TrendMetric; label: string; color: string }> = [
  { id: 'wr', label: 'Win Rate %', color: '#34d399' },
  { id: 'kda', label: 'KDA', color: '#38bdf8' },
  { id: 'dpm', label: 'Hero Dmg / Min', color: '#fbbf24' },
  { id: 'deaths', label: 'Deaths / Game', color: '#fb7185' },
]

const currentMeta = computed(() => METRIC_OPTIONS.find(m => m.id === activeMetric.value) || METRIC_OPTIONS[0])

interface RollingPoint {
  index: number
  replayId: number
  date: string
  hero: string
  map: string
  win: boolean
  rawValue: number
  rollingValue: number
}

const ROLLING_WINDOW = 10

const rollingSeries = computed<RollingPoint[]>(() => {
  const pts = props.history
  if (!pts || pts.length === 0) return []

  const metric = activeMetric.value
  return pts.map((p, idx) => {
    const start = Math.max(0, idx - ROLLING_WINDOW + 1)
    const slice = pts.slice(start, idx + 1)
    let sum = 0
    for (const s of slice) {
      if (metric === 'wr') sum += s.win ? 100 : 0
      else if (metric === 'kda') sum += s.kda
      else if (metric === 'dpm') sum += s.dpm
      else sum += s.deaths
    }
    const rollingValue = sum / slice.length
    const rawValue =
      metric === 'wr' ? (p.win ? 100 : 0) : metric === 'kda' ? p.kda : metric === 'dpm' ? p.dpm : p.deaths

    return {
      index: idx,
      replayId: p.replayId,
      date: p.date,
      hero: p.hero,
      map: p.map,
      win: p.win,
      rawValue,
      rollingValue,
    }
  })
})

const SVG_W = 680
const SVG_H = 165
const PAD_L = 44
const PAD_R = 16
const PAD_T = 14
const PAD_B = 22
const PLOT_W = SVG_W - PAD_L - PAD_R
const PLOT_H = SVG_H - PAD_T - PAD_B

const yBounds = computed(() => {
  if (activeMetric.value === 'wr') {
    return { min: 0, max: 100 }
  }
  const vals = rollingSeries.value.map(p => p.rollingValue)
  if (vals.length === 0) return { min: 0, max: 10 }
  let min = Math.min(...vals)
  let max = Math.max(...vals)
  if (max - min < 1) max = min + 1
  const pad = (max - min) * 0.12
  return {
    min: Math.max(0, Math.floor(min - pad)),
    max: Math.ceil(max + pad),
  }
})

function xAt(idx: number): number {
  const len = rollingSeries.value.length
  if (len <= 1) return PAD_L + PLOT_W / 2
  return PAD_L + (idx / (len - 1)) * PLOT_W
}

function yAt(val: number): number {
  const { min, max } = yBounds.value
  const span = Math.max(1, max - min)
  const ratio = Math.max(0, Math.min(1, (val - min) / span))
  return PAD_T + (1 - ratio) * PLOT_H
}

const linePath = computed(() => {
  const pts = rollingSeries.value
  if (pts.length === 0) return ''
  return pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(p.rollingValue).toFixed(1)}`).join(' ')
})

const activePoint = computed(() => {
  const pts = rollingSeries.value
  if (pts.length === 0) return null
  if (hoveredIdx.value == null) return pts[pts.length - 1]
  const idx = Math.max(0, Math.min(hoveredIdx.value, pts.length - 1))
  return pts[idx]
})

function onSvgPointer(event: PointerEvent) {
  const pts = rollingSeries.value
  if (pts.length === 0) return
  const target = event.currentTarget
  if (!(target instanceof SVGSVGElement)) return
  const rect = target.getBoundingClientRect()
  const mouseX = ((event.clientX - rect.left) / rect.width) * SVG_W
  const ratio = Math.max(0, Math.min(1, (mouseX - PAD_L) / PLOT_W))
  hoveredIdx.value = Math.round(ratio * (pts.length - 1))
}

function onSvgLeave() {
  hoveredIdx.value = null
}

function formatMetricVal(val: number): string {
  if (activeMetric.value === 'wr') return `${val.toFixed(1)}%`
  if (activeMetric.value === 'dpm') return Math.round(val).toLocaleString()
  return val.toFixed(2)
}

function formatDateShort(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
  } catch {
    return iso
  }
}

function openMatch(replayId: number) {
  router.push(`/replay/${replayId}`)
}
</script>

<template>
  <div v-if="rollingSeries.length >= 3" class="card trend-card">
    <div class="trend-head">
      <div>
        <h3 class="trend-title">📈 Performance Trends Over Time</h3>
        <p class="trend-sub">10-game rolling average across {{ rollingSeries.length }} matches</p>
      </div>
      <div class="metric-pills">
        <button
          v-for="m in METRIC_OPTIONS"
          :key="m.id"
          type="button"
          class="metric-btn"
          :class="{ active: activeMetric === m.id }"
          @click="activeMetric = m.id"
        >
          {{ m.label }}
        </button>
      </div>
    </div>

    <svg
      class="trend-svg"
      :viewBox="`0 0 ${SVG_W} ${SVG_H}`"
      preserveAspectRatio="none"
      @pointerdown="onSvgPointer"
      @pointermove="onSvgPointer"
      @pointerleave="onSvgLeave"
    >
      <line :x1="PAD_L" :x2="SVG_W - PAD_R" :y1="PAD_T" :y2="PAD_T" class="trend-grid" />
      <line :x1="PAD_L" :x2="SVG_W - PAD_R" :y1="PAD_T + PLOT_H / 2" :y2="PAD_T + PLOT_H / 2" class="trend-grid" />
      <line :x1="PAD_L" :x2="SVG_W - PAD_R" :y1="PAD_T + PLOT_H" :y2="PAD_T + PLOT_H" class="trend-grid" />

      <text :x="PAD_L - 6" :y="PAD_T + 4" class="trend-axis" text-anchor="end">
        {{ activeMetric === 'dpm' ? Math.round(yBounds.max / 1000) + 'k' : yBounds.max }}
      </text>
      <text :x="PAD_L - 6" :y="PAD_T + PLOT_H / 2 + 4" class="trend-axis" text-anchor="end">
        {{ activeMetric === 'dpm' ? ((yBounds.min + yBounds.max) / 2000).toFixed(1) + 'k' : Math.round((yBounds.min + yBounds.max) / 2) }}
      </text>
      <text :x="PAD_L - 6" :y="PAD_T + PLOT_H + 4" class="trend-axis" text-anchor="end">
        {{ yBounds.min }}
      </text>

      <path :d="linePath" fill="none" :stroke="currentMeta.color" stroke-width="2.4" stroke-linejoin="round" />

      <g v-if="activePoint">
        <line
          :x1="xAt(activePoint.index)"
          :x2="xAt(activePoint.index)"
          :y1="PAD_T"
          :y2="PAD_T + PLOT_H"
          class="trend-crosshair"
        />
        <circle
          :cx="xAt(activePoint.index)"
          :cy="yAt(activePoint.rollingValue)"
          r="4.5"
          :fill="currentMeta.color"
          stroke="#0f172a"
          stroke-width="1.8"
        />
      </g>
    </svg>

    <router-link v-if="activePoint" :to="`/replay/${activePoint.replayId}`" class="trend-readout">
      <span class="tr-date">{{ formatDateShort(activePoint.date) }}</span>
      <span class="tr-badge" :class="activePoint.win ? 'win' : 'loss'">{{ activePoint.win ? 'Win' : 'Loss' }}</span>
      <span class="tr-hero">{{ activePoint.hero }}</span>
      <span class="tr-map">• {{ activePoint.map }}</span>
      <span class="tr-val" :style="{ color: currentMeta.color }">
        Rolling {{ currentMeta.label }}: <strong>{{ formatMetricVal(activePoint.rollingValue) }}</strong>
      </span>
    </router-link>
  </div>
</template>

<style scoped>
.trend-card {
  padding: 1.15rem 1.35rem;
  margin-bottom: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.trend-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 0.75rem;
}

.trend-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  color: #fff;
}

.trend-sub {
  margin: 0.15rem 0 0;
  font-size: 0.78rem;
  color: var(--text-dim);
}

.metric-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  background: rgba(0, 0, 0, 0.3);
  border: 1px solid rgba(255, 255, 255, 0.08);
  border-radius: 8px;
  padding: 3px;
}

.metric-btn {
  border: none;
  background: transparent;
  color: var(--text-dim);
  font-size: 0.75rem;
  font-weight: 600;
  padding: 0.28rem 0.6rem;
  border-radius: 6px;
  cursor: pointer;
}

.metric-btn.active {
  background: rgba(56, 189, 248, 0.2);
  color: #38bdf8;
}

.trend-svg {
  width: 100%;
  height: 165px;
  touch-action: none;
}

.trend-grid {
  stroke: rgba(255, 255, 255, 0.08);
  stroke-dasharray: 3 4;
}

.trend-axis {
  fill: #64748b;
  font-size: 10px;
  font-family: var(--font-mono);
}

.trend-crosshair {
  stroke: rgba(255, 255, 255, 0.3);
  stroke-dasharray: 2 2;
}

.trend-readout {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
  text-decoration: none;
  color: inherit;
  padding: 0.5rem 0.8rem;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.35);
  border: 1px solid rgba(255, 255, 255, 0.08);
  font-size: 0.8rem;
  cursor: pointer;
}

.trend-readout:hover {
  border-color: rgba(56, 189, 248, 0.4);
}

.tr-date {
  font-family: var(--font-mono);
  color: var(--text-dim);
}

.tr-badge {
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  padding: 0.1rem 0.4rem;
  border-radius: 4px;
}

.tr-badge.win {
  background: rgba(16, 185, 129, 0.2);
  color: #34d399;
}

.tr-badge.loss {
  background: rgba(244, 63, 94, 0.2);
  color: #fb7185;
}

.tr-hero {
  font-weight: 600;
  color: #fff;
}

.tr-map {
  color: var(--text-dim);
}

.tr-val {
  margin-left: auto;
  font-family: var(--font-mono);
}
</style>
