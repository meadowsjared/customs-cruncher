import fs from 'fs'
import path from 'path'
import { sql } from './db'

export interface TalentEntry {
  name: string
  description: string
  icon: string
  tier: string
  type: string
  hero: string
  build?: number
}

interface TalentRow {
  talent_key: string
  build: number
  hero: string
  tier: string
  type: string
  name: string
  description: string
  icon: string
}

const talentsCache = new Map<number | 'latest', Record<string, TalentEntry>>()
let tableEnsured = false

export function clearTalentsCache(): void {
  talentsCache.clear()
}

/**
 * Ensures the versioned `talents` table and lookup indexes exist.
 */
export async function ensureTalentsTable(): Promise<void> {
  if (tableEnsured) return
  await sql`
    CREATE TABLE IF NOT EXISTS talents (
      talent_key TEXT NOT NULL,
      build INTEGER NOT NULL DEFAULT 0,
      hero TEXT NOT NULL,
      tier TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      icon TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (talent_key, build)
    )
  `
  await sql`
    CREATE INDEX IF NOT EXISTS idx_talents_key_build
    ON talents (talent_key, build DESC)
  `
  await sql`
    CREATE INDEX IF NOT EXISTS idx_talents_hero_build
    ON talents (LOWER(hero), build DESC)
  `
  tableEnsured = true
}

/**
 * Seeds the `talents` table with baseline (build = 0) entries from `talents.json` if empty.
 */
export async function seedTalentsFromJsonIfEmpty(
  jsonPath = path.resolve(process.cwd(), 'web/src/assets/talents/talents.json'),
): Promise<number> {
  await ensureTalentsTable()
  const existing = await sql<{ exists: number }[]>`SELECT 1 AS exists FROM talents LIMIT 1`
  if (existing.length > 0) return 0
  if (!fs.existsSync(jsonPath)) return 0

  const parsed: unknown = JSON.parse(fs.readFileSync(jsonPath, 'utf8'))
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return 0

  const rowsToInsert: TalentRow[] = []
  for (const [talentKey, val] of Object.entries(parsed)) {
    if (!val || typeof val !== 'object') continue
    const rec = val
    const name = 'name' in rec && typeof rec.name === 'string' ? rec.name : talentKey
    const description = 'description' in rec && typeof rec.description === 'string' ? rec.description : ''
    const icon = 'icon' in rec && typeof rec.icon === 'string' ? rec.icon : ''
    const tier = 'tier' in rec && typeof rec.tier === 'string' ? rec.tier : ''
    const type = 'type' in rec && typeof rec.type === 'string' ? rec.type : ''
    const hero = 'hero' in rec && typeof rec.hero === 'string' ? rec.hero : ''
    const build = 'build' in rec && typeof rec.build === 'number' ? rec.build : 0
    rowsToInsert.push({
      talent_key: talentKey,
      build,
      hero,
      tier,
      type,
      name,
      description,
      icon,
    })
  }

  const batchSize = 500
  for (let i = 0; i < rowsToInsert.length; i += batchSize) {
    const batch = rowsToInsert.slice(i, i + batchSize)
    await sql`
      INSERT INTO talents ${sql(batch, 'talent_key', 'build', 'hero', 'tier', 'type', 'name', 'description', 'icon')}
      ON CONFLICT (talent_key, build) DO NOTHING
    `
  }

  clearTalentsCache()
  return rowsToInsert.length
}

export interface UpsertTalentInput {
  talentKey: string
  build: number
  hero: string
  tier: string
  type?: string
  name: string
  description?: string
  icon?: string
}

/**
 * Upserts versioned talent entries into the `talents` table and clears the cache.
 */
export async function upsertTalents(entries: UpsertTalentInput[]): Promise<number> {
  if (entries.length === 0) return 0
  await ensureTalentsTable()

  const deduped = new Map<string, TalentRow>()
  for (const e of entries) {
    const build = Math.max(0, Math.floor(e.build))
    deduped.set(`${e.talentKey}:${build}`, {
      talent_key: e.talentKey,
      build,
      hero: e.hero,
      tier: String(e.tier),
      type: e.type ?? '',
      name: e.name,
      description: e.description ?? '',
      icon: e.icon ?? '',
    })
  }
  const rows = Array.from(deduped.values())

  const batchSize = 500
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize)
    await sql`
      INSERT INTO talents ${sql(batch, 'talent_key', 'build', 'hero', 'tier', 'type', 'name', 'description', 'icon')}
      ON CONFLICT (talent_key, build) DO UPDATE SET
        hero = EXCLUDED.hero,
        tier = EXCLUDED.tier,
        type = EXCLUDED.type,
        name = EXCLUDED.name,
        description = EXCLUDED.description,
        icon = EXCLUDED.icon
    `
  }

  clearTalentsCache()
  return rows.length
}

/**
 * Returns the latest version of each talent whose `build` is `<= targetBuild`
 * (or the newest overall version when `targetBuild` is omitted).
 */
export async function getTalentsForBuild(targetBuild?: number | null): Promise<Record<string, TalentEntry>> {
  const normalizedBuild = typeof targetBuild === 'number' && Number.isFinite(targetBuild) && targetBuild > 0
    ? Math.floor(targetBuild)
    : null
  const cacheKey: number | 'latest' = normalizedBuild ?? 'latest'

  const cached = talentsCache.get(cacheKey)
  if (cached) return cached

  await ensureTalentsTable()

  const rows = normalizedBuild != null
    ? await sql<TalentRow[]>`
        SELECT DISTINCT ON (talent_key)
          talent_key, build, hero, tier, type, name, description, icon
        FROM talents
        WHERE build <= ${normalizedBuild}
        ORDER BY talent_key, build DESC
      `
    : await sql<TalentRow[]>`
        SELECT DISTINCT ON (talent_key)
          talent_key, build, hero, tier, type, name, description, icon
        FROM talents
        ORDER BY talent_key, build DESC
      `

  const map: Record<string, TalentEntry> = {}
  for (const r of rows) {
    map[r.talent_key] = {
      name: r.name,
      description: r.description,
      icon: r.icon,
      tier: r.tier,
      type: r.type,
      hero: r.hero,
      build: r.build,
    }
  }

  talentsCache.set(cacheKey, map)
  return map
}
