import fs from 'node:fs'
import path from 'node:path'
import { getTalentsForBuild, seedTalentsFromJsonIfEmpty, upsertTalents, type UpsertTalentInput } from '../store/talents'

const HEROES_DATA_API = 'https://api.github.com/repos/HeroesToolChest/heroes-data/contents/heroesdata'
const HEROES_DATA_RAW = 'https://raw.githubusercontent.com/HeroesToolChest/heroes-data/master/heroesdata'
const HEROES_IMAGES_RAW = 'https://raw.githubusercontent.com/HeroesToolChest/heroes-images/master/heroesimages/abilitytalents'
const TALENTS_ASSETS_DIR = path.resolve(process.cwd(), 'web/src/assets/talents')

function printUsage(): void {
  console.log(`Usage:
  bun scripts/importTalents.ts <file.json> [--build=<number>]
  bun scripts/importTalents.ts --heroes-data=<version|latest|all> [--min-build=<n>] [--all] [--dry-run]
  bun scripts/importTalents.ts --seed

Options:
  --build=<n>            Build number to tag imported entries (default: entry.build or 0)
  --heroes-data=<ver>    Fetch patch data from HeroesToolChest/heroes-data (e.g. 2.55.9.93640, latest, or all)
  --min-build=<n>        Only process patches with build >= n when using --heroes-data=all
  --all                  Insert all talents from --heroes-data instead of only new/changed ones
  --seed                 Seed baseline (build=0) from web/src/assets/talents/talents.json if empty
  --dry-run              Show what would be upserted without writing to Postgres
  --help, -h             Show this help message`)
}

function stripHotsMarkup(text: string): string {
  return text
    .replace(/<n\s*\/?>/gi, ' ')
    .replace(/<\/?(?:c|s|img)[^>]*>/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function extractBuildFromVersion(versionStr: string): number {
  const clean = versionStr.replace(/_ptr$/i, '')
  const parts = clean.split('.')
  const last = Number(parts[parts.length - 1])
  return Number.isFinite(last) && last > 0 ? Math.floor(last) : 0
}

async function listHeroesDataVersions(): Promise<string[]> {
  const res = await fetch(HEROES_DATA_API, {
    headers: { 'User-Agent': 'customs-cruncher-import-talents' },
  })
  if (!res.ok) {
    throw new Error(`Failed to list HeroesToolChest/heroes-data versions (${res.status})`)
  }
  const entries: unknown = await res.json()
  if (!Array.isArray(entries)) {
    throw new Error('Unexpected response from GitHub contents API')
  }
  const nonPtr = entries
    .map(e => (e && typeof e === 'object' && 'name' in e && typeof e.name === 'string' ? e.name : ''))
    .filter(name => name && !name.endsWith('_ptr'))
    .sort((a, b) => extractBuildFromVersion(a) - extractBuildFromVersion(b))
  if (nonPtr.length === 0) {
    throw new Error('No non-PTR patch folders found in HeroesToolChest/heroes-data')
  }
  return nonPtr
}

async function resolveLatestHeroesDataVersion(): Promise<string> {
  const nonPtr = await listHeroesDataVersions()
  return nonPtr[nonPtr.length - 1]
}

interface RawHeroTalent {
  nameId?: string
  buttonId?: string
  icon?: string
  abilityType?: string
}

interface RawHeroEntry {
  cHeroId?: string
  cUnitId?: string
  talents?: Record<string, RawHeroTalent[]>
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val)
}

function getStringMap(val: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (!isRecord(val)) return out
  for (const [k, v] of Object.entries(val)) {
    if (typeof v === 'string') out[k] = v
  }
  return out
}

async function loadFromHeroesData(versionArg: string): Promise<{ build: number; entries: UpsertTalentInput[] }> {
  const version = versionArg === 'latest' ? await resolveLatestHeroesDataVersion() : versionArg
  const build = extractBuildFromVersion(version)
  if (!build) {
    throw new Error(`Could not extract numeric build from version "${version}"`)
  }

  const heroUrl = `${HEROES_DATA_RAW}/${version}/data/herodata_${build}_localized.json`
  const stringsUrl = `${HEROES_DATA_RAW}/${version}/gamestrings/gamestrings_${build}_enus.json`

  console.log(`Fetching ${version} (build ${build}) from HeroesToolChest/heroes-data...`)
  const [heroRes, stringsRes] = await Promise.all([fetch(heroUrl), fetch(stringsUrl)])
  if (!heroRes.ok) throw new Error(`Failed to fetch ${heroUrl} (${heroRes.status})`)
  if (!stringsRes.ok) throw new Error(`Failed to fetch ${stringsUrl} (${stringsRes.status})`)

  const heroJson: unknown = await heroRes.json()
  const stringsJson: unknown = await stringsRes.json()
  if (!isRecord(heroJson) || !isRecord(stringsJson)) {
    throw new Error('Invalid JSON structure from heroes-data')
  }

  const gs = isRecord(stringsJson.gamestrings) ? stringsJson.gamestrings : stringsJson
  const abiltalent = isRecord(gs.abiltalent) ? gs.abiltalent : {}
  const unitStrings = isRecord(gs.unit) ? gs.unit : {}

  const talentNames = getStringMap(abiltalent.name)
  const talentDescs = getStringMap(abiltalent.full)
  const unitNames = getStringMap(unitStrings.name)

  // Index gamestrings by nameId prefix for fast fallback lookup
  const nameById = new Map<string, string>()
  const descById = new Map<string, string>()
  for (const [k, v] of Object.entries(talentNames)) {
    const id = k.split('|')[0]
    if (id && !nameById.has(id)) nameById.set(id, v)
  }
  for (const [k, v] of Object.entries(talentDescs)) {
    const id = k.split('|')[0]
    if (id && !descById.has(id)) descById.set(id, v)
  }

  const entries: UpsertTalentInput[] = []
  for (const [heroSlug, rawHero] of Object.entries(heroJson)) {
    if (!isRecord(rawHero)) continue
    const heroObj: RawHeroEntry = rawHero
    const cUnitId = typeof heroObj.cUnitId === 'string' ? heroObj.cUnitId : ''
    const cHeroId = typeof heroObj.cHeroId === 'string' ? heroObj.cHeroId : ''
    const heroName = unitNames[cUnitId] || unitNames[cHeroId] || cHeroId || heroSlug

    const talentsByTier = heroObj.talents
    if (!isRecord(talentsByTier)) continue

    for (const [tierKey, list] of Object.entries(talentsByTier)) {
      if (!Array.isArray(list)) continue
      const tier = tierKey.replace(/^level/i, '')
      for (const item of list) {
        if (!isRecord(item) || typeof item.nameId !== 'string') continue
        const nameId = item.nameId
        const buttonId = typeof item.buttonId === 'string' ? item.buttonId : nameId
        const abilityType = typeof item.abilityType === 'string' ? item.abilityType : ''
        const rawIcon = typeof item.icon === 'string' ? item.icon : ''
        const icon = rawIcon.replace(/'/g, '')

        const exactKeyFalse = `${nameId}|${buttonId}|${abilityType}|False`
        const exactKeyTrue = `${nameId}|${buttonId}|${abilityType}|True`
        const name = talentNames[exactKeyFalse] || talentNames[exactKeyTrue] || nameById.get(nameId) || nameId
        const rawDesc = talentDescs[exactKeyFalse] || talentDescs[exactKeyTrue] || descById.get(nameId) || ''

        entries.push({
          talentKey: nameId,
          build,
          hero: heroName,
          tier,
          type: abilityType,
          name,
          description: stripHotsMarkup(rawDesc),
          icon,
        })
      }
    }
  }

  return { build, entries }
}

function loadFromJsonFile(filePath: string, overrideBuild?: number): UpsertTalentInput[] {
  const resolved = path.resolve(process.cwd(), filePath)
  if (!fs.existsSync(resolved)) {
    throw new Error(`File not found: ${resolved}`)
  }
  const raw: unknown = JSON.parse(fs.readFileSync(resolved, 'utf8'))
  const entries: UpsertTalentInput[] = []

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!isRecord(item)) continue
      const talentKey =
        typeof item.talentKey === 'string'
          ? item.talentKey
          : typeof item.talent_key === 'string'
            ? item.talent_key
            : ''
      if (!talentKey) continue
      const build = overrideBuild ?? (typeof item.build === 'number' ? item.build : 0)
      entries.push({
        talentKey,
        build,
        hero: typeof item.hero === 'string' ? item.hero : '',
        tier: item.tier != null ? String(item.tier) : '',
        type: typeof item.type === 'string' ? item.type : '',
        name: typeof item.name === 'string' ? item.name : talentKey,
        description: typeof item.description === 'string' ? item.description : '',
        icon: typeof item.icon === 'string' ? item.icon : '',
      })
    }
  } else if (isRecord(raw)) {
    for (const [talentKey, val] of Object.entries(raw)) {
      if (!isRecord(val)) continue
      const build = overrideBuild ?? (typeof val.build === 'number' ? val.build : 0)
      entries.push({
        talentKey,
        build,
        hero: typeof val.hero === 'string' ? val.hero : '',
        tier: val.tier != null ? String(val.tier) : '',
        type: typeof val.type === 'string' ? val.type : '',
        name: typeof val.name === 'string' ? val.name : talentKey,
        description: typeof val.description === 'string' ? val.description : '',
        icon: typeof val.icon === 'string' ? val.icon : '',
      })
    }
  } else {
    throw new Error('JSON file must be an object map or array of talent entries')
  }

  return entries
}

async function ensureTalentIcons(entries: UpsertTalentInput[], dryRun: boolean): Promise<number> {
  const downloaded = new Map<string, string>()
  let downloadCount = 0

  for (const entry of entries) {
    if (!entry.icon) continue
    const base = path.basename(entry.icon)
    const rootPath = path.join(TALENTS_ASSETS_DIR, entry.icon)
    if (fs.existsSync(rootPath)) continue

    const buildRel = entry.build > 0 ? `${entry.build}/${base}` : base
    const buildPath = path.join(TALENTS_ASSETS_DIR, buildRel)
    if (fs.existsSync(buildPath)) {
      entry.icon = buildRel
      continue
    }

    const cachedRel = downloaded.get(base)
    if (cachedRel) {
      entry.icon = cachedRel
      continue
    }

    if (dryRun) {
      downloaded.set(base, buildRel)
      downloadCount++
      continue
    }

    try {
      const res = await fetch(`${HEROES_IMAGES_RAW}/${encodeURIComponent(base)}`)
      if (!res.ok) continue
      const buf = Buffer.from(await res.arrayBuffer())
      fs.mkdirSync(path.dirname(buildPath), { recursive: true })
      fs.writeFileSync(buildPath, buf)
      downloaded.set(base, buildRel)
      entry.icon = buildRel
      downloadCount++
    } catch {
      // Leave entry.icon unchanged if download fails
    }
  }

  return downloadCount
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    printUsage()
    process.exit(0)
  }

  const dryRun = args.includes('--dry-run')
  const includeAll = args.includes('--all')

  if (args.includes('--seed')) {
    const inserted = await seedTalentsFromJsonIfEmpty()
    console.log(`Seeded ${inserted} baseline talent rows (0 if already populated).`)
    process.exit(0)
  }

  const buildArg = args.find(a => a.startsWith('--build='))
  const overrideBuild = buildArg ? Number(buildArg.slice('--build='.length)) : undefined
  if (overrideBuild !== undefined && (!Number.isFinite(overrideBuild) || overrideBuild < 0)) {
    throw new Error(`Invalid --build value: ${buildArg}`)
  }

  const minBuildArg = args.find(a => a.startsWith('--min-build='))
  const minBuild = minBuildArg ? Number(minBuildArg.slice('--min-build='.length)) : 0
  if (!Number.isFinite(minBuild) || minBuild < 0) {
    throw new Error(`Invalid --min-build value: ${minBuildArg}`)
  }

  const heroesDataArg = args.find(a => a.startsWith('--heroes-data='))
  if (heroesDataArg) {
    const version = heroesDataArg.slice('--heroes-data='.length)

    if (version === 'all') {
      const allVersions = (await listHeroesDataVersions()).filter(v => extractBuildFromVersion(v) >= minBuild)
      console.log(`Importing ${allVersions.length} non-PTR patches from HeroesToolChest/heroes-data...`)

      const runningMap = new Map<string, UpsertTalentInput>()
      let totalUpserted = 0

      for (const ver of allVersions) {
        let loaded: { build: number; entries: UpsertTalentInput[] }
        try {
          loaded = await loadFromHeroesData(ver)
        } catch (err) {
          console.warn(`  Skipping ${ver}: ${err instanceof Error ? err.message : String(err)}`)
          continue
        }
        const { build, entries } = loaded
        // Deduplicate per build before diffing
        const deduped = new Map<string, UpsertTalentInput>()
        for (const e of entries) {
          deduped.set(e.talentKey, e)
        }
        const uniqueEntries = Array.from(deduped.values())

        const toUpsert = includeAll
          ? uniqueEntries
          : uniqueEntries.filter(e => {
              const prev = runningMap.get(e.talentKey)
              if (!prev) return true
              return (
                prev.name !== e.name ||
                (prev.description ?? '') !== (e.description ?? '') ||
                (prev.icon ?? '') !== (e.icon ?? '') ||
                String(prev.tier) !== String(e.tier) ||
                (prev.type ?? '') !== (e.type ?? '') ||
                prev.hero !== e.hero
              )
            })

        for (const e of uniqueEntries) {
          runningMap.set(e.talentKey, e)
        }

        console.log(`  ${ver} (build ${build}): ${uniqueEntries.length} talents, ${toUpsert.length} new/changed`)
        if (toUpsert.length > 0) {
          const iconsFetched = await ensureTalentIcons(toUpsert, dryRun)
          if (iconsFetched > 0) {
            console.log(`    ${dryRun ? 'Would download' : 'Downloaded'} ${iconsFetched} missing icon(s) into web/src/assets/talents/${build}/`)
          }
          if (!dryRun) {
            totalUpserted += await upsertTalents(toUpsert)
          }
        }
      }

      console.log(`Done. Total rows upserted across ${allVersions.length} patches: ${dryRun ? '(dry-run)' : totalUpserted}`)
      process.exit(0)
    }

    const { build, entries } = await loadFromHeroesData(version)
    let toUpsert = entries

    if (!includeAll) {
      const prevMap = await getTalentsForBuild(build - 1)
      toUpsert = entries.filter(e => {
        const prev = prevMap[e.talentKey]
        if (!prev) return true
        return (
          prev.name !== e.name ||
          prev.description !== (e.description ?? '') ||
          prev.icon !== (e.icon ?? '') ||
          String(prev.tier) !== String(e.tier) ||
          prev.type !== (e.type ?? '') ||
          prev.hero !== e.hero
        )
      })
    }

    console.log(`Found ${entries.length} total talents in build ${build}; ${toUpsert.length} new/changed.`)
    if (toUpsert.length > 0) {
      const iconsFetched = await ensureTalentIcons(toUpsert, dryRun)
      if (iconsFetched > 0) {
        console.log(`${dryRun ? 'Would download' : 'Downloaded'} ${iconsFetched} missing icon(s) into web/src/assets/talents/${build}/`)
      }
      if (!dryRun) {
        const count = await upsertTalents(toUpsert)
        console.log(`Upserted ${count} talent rows for build ${build}.`)
      }
    }
    process.exit(0)
  }

  const fileArg = args.find(a => !a.startsWith('-'))
  if (!fileArg) {
    printUsage()
    process.exit(1)
  }

  const entries = loadFromJsonFile(fileArg, overrideBuild)
  console.log(`Parsed ${entries.length} talent entries from ${fileArg}.`)
  if (!dryRun && entries.length > 0) {
    const count = await upsertTalents(entries)
    console.log(`Upserted ${count} talent rows.`)
  }
  process.exit(0)
}

main().catch(err => {
  console.error('[importTalents] Error:', err)
  process.exit(1)
})
