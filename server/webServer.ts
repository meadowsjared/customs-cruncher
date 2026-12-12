import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { sql } from '../store/db'
import { getPlayerAggregatedStats, getPlayerMatchHistory } from '../store/playerStats'
import { searchPlayers, getPlayerProfile } from '../store/playerProfile'
import { getHeroProfile } from '../store/heroProfile'
import { getBattlegroundStats } from '../store/mapStats'
import { getTalentsForBuild, seedTalentsFromJsonIfEmpty } from '../store/talents'
import { resolveOgMetadata, injectOgTags } from './ogTags'
import {
  checkAdminGateSlug,
  checkAdminPassword,
  checkAdminUsername,
  createAdminToken,
  extractBearerToken,
  verifyAdminToken,
} from './auth'

export const WEB_PORT = Number(process.env.WEB_PORT || 3002)

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
}

let serverInstance: http.Server | null = null

const ARAM_MAPS = ['Silver City', 'Lost Cavern', 'Braxis Outpost', 'Industrial District']

function sendJson(res: http.ServerResponse, statusCode: number, data: unknown): void {
  const json = JSON.stringify(data)
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Cache-Control': 'no-cache',
  })
  res.end(json)
}

async function parseJsonBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let body = ''
    req.on('data', chunk => {
      body += chunk
      if (body.length > 1024 * 1024) {
        reject(new Error('Payload Too Large'))
      }
    })
    req.on('end', () => {
      if (!body.trim()) {
        resolve({})
        return
      }
      try {
        resolve(JSON.parse(body))
      } catch (err) {
        reject(err)
      }
    })
    req.on('error', err => reject(err))
  })
}

function isLoginBody(data: unknown): data is { password?: unknown; username?: unknown; slug?: unknown } {
  return typeof data === 'object' && data !== null && 'password' in data
}

function isAssignBody(data: unknown): data is { replayIds?: unknown; guildId?: unknown } {
  return typeof data === 'object' && data !== null && 'replayIds' in data
}

function isAddServerBody(data: unknown): data is { name?: unknown; id?: unknown } {
  return typeof data === 'object' && data !== null && 'name' in data
}

function sendFile(res: http.ServerResponse, filePath: string, isHead: boolean = false): void {
  try {
    const stat = fs.statSync(filePath)
    if (!stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' })
      res.end('Not Found')
      return
    }

    const ext = path.extname(filePath).toLowerCase()
    const contentType = MIME_TYPES[ext] || 'application/octet-stream'
    const isImmutable = filePath.includes('/assets/')

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': isImmutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    })

    if (isHead) {
      res.end()
      return
    }

    const stream = fs.createReadStream(filePath)
    stream.pipe(res)
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' })
    res.end('Not Found')
  }
}

export function createServer(): http.Server {
  const distDir = path.resolve(process.cwd(), 'web/dist')
  const assetsMapsDir = path.resolve(process.cwd(), 'assets/maps')
  const assetsMinimapsDir = path.resolve(process.cwd(), 'assets/minimaps')
  const assetsBrandingDir = path.resolve(process.cwd(), 'assets/branding')
  const assetsLinksDir = path.resolve(process.cwd(), 'assets/links')
  const assetsHeroesDir = path.resolve(process.cwd(), 'web/src/assets/heroes')
  const assetsTalentsDir = path.resolve(process.cwd(), 'web/src/assets/talents')

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        })
        res.end()
        return
      }

      if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'POST') {
        res.writeHead(405, { 'Content-Type': 'text/plain' })
        res.end('Method Not Allowed')
        return
      }

      const isHead = req.method === 'HEAD'
      const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
      const pathname = urlObj.pathname

      // GET /api/maps - Battleground analytics
      if (pathname === '/api/maps') {
        const maps = await getBattlegroundStats()
        sendJson(res, 200, { maps })
        return
      }

      // Map images shortcut: /api/maps/:filename or /maps/:filename
      if (pathname.startsWith('/api/maps/') || pathname.startsWith('/maps/')) {
        const filename = path.basename(pathname)
        const filePath = path.join(assetsMapsDir, filename)
        if (fs.existsSync(filePath)) {
          sendFile(res, filePath, isHead)
          return
        }
      }

      // Minimap overhead images shortcut: /api/minimaps/:filename or /minimaps/:filename
      if (pathname.startsWith('/api/minimaps/') || pathname.startsWith('/minimaps/')) {
        const filename = path.basename(pathname)
        const filePath = path.join(assetsMinimapsDir, filename)
        if (fs.existsSync(filePath)) {
          sendFile(res, filePath, isHead)
          return
        }
      }

      // Branding images shortcut: /api/branding/:filename or /branding/:filename
      if (pathname.startsWith('/api/branding/') || pathname.startsWith('/branding/')) {
        const filename = path.basename(pathname)
        const filePath = path.join(assetsBrandingDir, filename)
        if (fs.existsSync(filePath)) {
          sendFile(res, filePath, isHead)
          return
        }
      }

      // Saved link images shortcut: /api/links-assets/:filename or /links-assets/:filename
      if (pathname.startsWith('/api/links-assets/') || pathname.startsWith('/links-assets/')) {
        const filename = path.basename(pathname)
        const filePath = path.join(assetsLinksDir, filename)
        if (fs.existsSync(filePath)) {
          sendFile(res, filePath, isHead)
          return
        }
      }

      // Hero images shortcut: /api/heroes/:filename or /heroes/:filename
      if (pathname.startsWith('/api/heroes/') || pathname.startsWith('/heroes/')) {
        const filename = path.basename(pathname)
        const filePath = path.join(assetsHeroesDir, filename)
        if (fs.existsSync(filePath)) {
          sendFile(res, filePath, isHead)
          return
        }
      }

      // GET /api/talents - Versioned talent metadata (optional ?build=97771)
      if (pathname === '/api/talents') {
        const buildParam = urlObj.searchParams.get('build')
        const parsedBuild = buildParam ? Number(buildParam) : null
        const targetBuild = parsedBuild != null && Number.isFinite(parsedBuild) && parsedBuild > 0
          ? Math.floor(parsedBuild)
          : null
        const talents = await getTalentsForBuild(targetBuild)
        sendJson(res, 200, { build: targetBuild, talents })
        return
      }

      // Talent images shortcut: /api/talents/<relPath> or /talents/<relPath> (supports build subfolders)
      if (pathname.startsWith('/api/talents/') || pathname.startsWith('/talents/')) {
        const relPath = pathname.replace(/^\/(?:api\/)?talents\//, '').replace(/^\/+/, '')
        const filePath = path.resolve(assetsTalentsDir, relPath)
        if (
          filePath.startsWith(assetsTalentsDir + path.sep) &&
          fs.existsSync(filePath) &&
          fs.statSync(filePath).isFile()
        ) {
          sendFile(res, filePath, isHead)
          return
        }
      }

      // API Routes
      if (pathname === '/api/health') {
        sendJson(res, 200, {
          status: 'ok',
          uptime: process.uptime(),
          timestamp: new Date().toISOString(),
        })
        return
      }

      // GET /api/servers - List all known Discord guilds
      if (pathname === '/api/servers' && (req.method === 'GET' || req.method === 'HEAD')) {
        const rows = await sql<Array<{ id: string; name: string; icon: string | null }>>`
          SELECT id, name, icon
          FROM guilds
          ORDER BY name ASC
        `
        sendJson(res, 200, { servers: rows })
        return
      }

      // GET /api/admin/gate/:slug - Validate secret entry gate slug
      const gateMatch = pathname.match(/^\/api\/admin\/gate\/([^/]+)$/)
      if (gateMatch && (req.method === 'GET' || req.method === 'HEAD')) {
        const slug = gateMatch[1]
        if (!checkAdminGateSlug(slug)) {
          sendJson(res, 404, { error: 'Not Found' })
          return
        }
        sendJson(res, 200, { valid: true })
        return
      }

      // POST /api/admin/login - Authenticate with admin password
      if (pathname === '/api/admin/login' && req.method === 'POST') {
        try {
          const body = await parseJsonBody(req)
          if (!isLoginBody(body) || typeof body.password !== 'string') {
            sendJson(res, 400, { error: 'Password is required' })
            return
          }
          if (typeof body.slug === 'string' && !checkAdminGateSlug(body.slug)) {
            sendJson(res, 401, { error: 'Invalid admin credentials' })
            return
          }
          if (typeof body.username === 'string' && !checkAdminUsername(body.username)) {
            sendJson(res, 401, { error: 'Invalid admin credentials' })
            return
          }
          if (!checkAdminPassword(body.password)) {
            sendJson(res, 401, { error: 'Invalid admin password' })
            return
          }
          const { token, expiresAt } = createAdminToken()
          sendJson(res, 200, { success: true, token, expiresAt })
          return
        } catch {
          sendJson(res, 400, { error: 'Bad Request' })
          return
        }
      }

      // GET /api/admin/verify - Verify admin bearer token
      if (pathname === '/api/admin/verify' && (req.method === 'GET' || req.method === 'HEAD')) {
        const token = extractBearerToken(req.headers.authorization)
        if (!verifyAdminToken(token)) {
          sendJson(res, 401, { valid: false, error: 'Unauthorized' })
          return
        }
        sendJson(res, 200, { valid: true })
        return
      }

      // POST /api/admin/replays/assign - Assign matches to a server
      if (pathname === '/api/admin/replays/assign' && req.method === 'POST') {
        const token = extractBearerToken(req.headers.authorization)
        if (!verifyAdminToken(token)) {
          sendJson(res, 401, { error: 'Unauthorized' })
          return
        }
        try {
          const body = await parseJsonBody(req)
          if (!isAssignBody(body) || !Array.isArray(body.replayIds) || body.replayIds.length === 0) {
            sendJson(res, 400, { error: 'replayIds array is required' })
            return
          }
          const validIds: number[] = []
          for (const rawId of body.replayIds) {
            const num = Number(rawId)
            if (Number.isInteger(num) && num > 0) {
              validIds.push(num)
            }
          }
          if (validIds.length === 0) {
            sendJson(res, 400, { error: 'No valid numeric replayIds provided' })
            return
          }

          let targetGuildId: string | null = null
          if (typeof body.guildId === 'string' && body.guildId.trim()) {
            targetGuildId = body.guildId.trim()
          }

          await sql`
            UPDATE replays
            SET guild_id = ${targetGuildId}
            WHERE id = ANY(${validIds})
          `

          sendJson(res, 200, { success: true, count: validIds.length, guildId: targetGuildId })
          return
        } catch {
          sendJson(res, 400, { error: 'Bad Request' })
          return
        }
      }

      // POST /api/admin/servers - Add or update a server/guild manually
      if (pathname === '/api/admin/servers' && req.method === 'POST') {
        const token = extractBearerToken(req.headers.authorization)
        if (!verifyAdminToken(token)) {
          sendJson(res, 401, { error: 'Unauthorized' })
          return
        }
        try {
          const body = await parseJsonBody(req)
          if (!isAddServerBody(body) || typeof body.name !== 'string' || !body.name.trim()) {
            sendJson(res, 400, { error: 'Server name is required' })
            return
          }
          const name = body.name.trim()
          let id: string
          if (typeof body.id === 'string' && body.id.trim()) {
            id = body.id.trim()
          } else {
            const slug = name
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '_')
              .replace(/^_+|_+$/g, '')
            id = slug ? `custom_${slug}_${Date.now()}` : `custom_${Date.now()}`
          }

          await sql`
            INSERT INTO guilds (id, name, updated_at)
            VALUES (${id}, ${name}, CURRENT_TIMESTAMP)
            ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, updated_at = CURRENT_TIMESTAMP
          `

          sendJson(res, 200, {
            success: true,
            server: { id, name },
          })
          return
        } catch (err) {
          console.error('[WebServer] Error adding server:', err)
          sendJson(res, 500, { error: 'Failed to add server' })
          return
        }
      }

      // GET /api/replays
      if (pathname === '/api/replays') {
        const page = Math.max(1, parseInt(urlObj.searchParams.get('page') || '1', 10) || 1)
        const limit = Math.min(100, Math.max(1, parseInt(urlObj.searchParams.get('limit') || '20', 10) || 20))
        const offset = (page - 1) * limit
        const mapFilter = urlObj.searchParams.get('map') || null
        const modeFilter = urlObj.searchParams.get('mode')?.trim().toLowerCase() || null
        const guildFilter = urlObj.searchParams.get('guild_id')?.trim() || null
        const search = urlObj.searchParams.get('search')?.trim() || null

        // Query list of replays with summary fields
        const rows = await sql<Array<{
          id: number
          date: string
          map: string
          length: number
          winner: number
          team0_takedowns: number
          team1_takedowns: number
          team0_players: string
          team1_players: string
          heroes: string[]
          player_ids: string[]
          guild_id: string | null
          mode: number
          total_count: number
          subs: Record<string, string> | null
        }>>`
          WITH paged_replays AS (
            SELECT
              id,
              date,
              map,
              length,
              winner,
              team0_takedowns,
              team1_takedowns,
              team0_players,
              team1_players,
              heroes,
              player_ids,
              guild_id,
              mode,
              COUNT(*) OVER()::int AS total_count
            FROM replays
            WHERE
              (${mapFilter}::text IS NULL OR map ILIKE ${'%' + (mapFilter || '') + '%'})
              AND (
                (${modeFilter}::text IS NULL AND (mode = -1 OR guild_id IS NOT NULL))
                OR (${modeFilter} = '' AND (mode = -1 OR guild_id IS NOT NULL))
                OR (${modeFilter} = 'aram' AND (mode IN (50031, 50101) OR map = ANY(${ARAM_MAPS})) AND (mode = -1 OR guild_id IS NOT NULL))
                OR (${modeFilter} = 'quick_match' AND mode = 50001)
                OR (${modeFilter} = 'standard' AND mode = -1 AND NOT (map = ANY(${ARAM_MAPS})))
              )
              AND (
                ${guildFilter}::text IS NULL
                OR ${guildFilter} = ''
                OR (${guildFilter} = 'unassigned' AND guild_id IS NULL)
                OR (guild_id = ${guildFilter})
              )
              AND (
                ${search}::text IS NULL
                OR team0_players ILIKE ${'%' + (search || '') + '%'}
                OR team1_players ILIKE ${'%' + (search || '') + '%'}
                OR map ILIKE ${'%' + (search || '') + '%'}
                OR ${search} = ANY(heroes)
              )
            ORDER BY date DESC
            LIMIT ${limit} OFFSET ${offset}
          )
          SELECT
            pr.*,
            subs_agg.subs
          FROM paged_replays pr
          LEFT JOIN LATERAL (
            SELECT jsonb_object_agg(sub.orig_tag_lower, sub.sub_battle_tag) AS subs
            FROM (
              SELECT DISTINCT ON (LOWER(a.hots_battle_tag))
                LOWER(a.hots_battle_tag) AS orig_tag_lower,
                ha.hots_battle_tag AS sub_battle_tag
              FROM account_substitutions a
              JOIN LATERAL (
                SELECT hots_battle_tag
                FROM hots_accounts
                WHERE discord_id = a.substitute_discord_id
                  AND owner_discord_id IS NULL
                ORDER BY is_primary DESC, id ASC
                LIMIT 1
              ) ha ON TRUE
              WHERE a.replay_id = pr.id
                AND ha.hots_battle_tag IS NOT NULL
              ORDER BY LOWER(a.hots_battle_tag), a.id DESC
            ) sub
          ) subs_agg ON TRUE
          ORDER BY pr.date DESC
        `

        const total = rows.length > 0 ? rows[0].total_count : 0
        const totalPages = Math.ceil(total / limit)

        sendJson(res, 200, {
          replays: rows.map(r => ({
            id: r.id,
            date: r.date,
            map: r.map,
            length: r.length,
            winner: r.winner,
            team0_takedowns: r.team0_takedowns,
            team1_takedowns: r.team1_takedowns,
            team0_players: r.team0_players.split(',').map(s => s.trim()).filter(Boolean),
            team1_players: r.team1_players.split(',').map(s => s.trim()).filter(Boolean),
            heroes: r.heroes,
            guild_id: r.guild_id ?? null,
            mode: r.mode,
            subs: r.subs ?? undefined,
          })),
          pagination: {
            page,
            limit,
            total,
            totalPages,
          },
        })
        return
      }

      // GET /api/replays/:id
      const replayMatch = pathname.match(/^\/api\/replays\/(\d+)$/)
      if (replayMatch) {
        const replayId = parseInt(replayMatch[1], 10)
        const rows = await sql<Array<{
          id: number
          date: string
          map: string
          length: number
          winner: number
          team0_takedowns: number
          team1_takedowns: number
          team0_players: string
          team1_players: string
          guild_id: string | null
          first_pick_win: boolean
          first_objective: number | null
          first_objective_win: boolean
          first_fort: number | null
          first_keep: number | null
          first_fort_win: boolean
          first_keep_win: boolean
          version: unknown
          player_ids: string[]
          heroes: string[]
          bans: unknown
          picks: unknown
          xp_breakdown: unknown
          takedowns: unknown
          mercs: unknown
          structures: unknown
          objective: unknown
          teams: unknown
          level_times: unknown
          level_adv_timeline: unknown
          players: Record<string, Record<string, unknown>>
        }>>`
          SELECT
            id,
            date,
            map,
            length,
            winner,
            team0_takedowns,
            team1_takedowns,
            team0_players,
            team1_players,
            guild_id,
            first_pick_win,
            first_objective,
            first_objective_win,
            first_fort,
            first_keep,
            first_fort_win,
            first_keep_win,
            version,
            player_ids,
            heroes,
            bans,
            picks,
            xp_breakdown,
            takedowns,
            mercs,
            structures,
            objective,
            teams,
            level_times,
            level_adv_timeline,
            players
          FROM replays
          WHERE id = ${replayId}
          LIMIT 1
        `

        if (rows.length === 0) {
          sendJson(res, 404, { error: 'Replay not found' })
          return
        }

        const replay = rows[0]
        if (replay && replay.players && typeof replay.players === 'object') {
          const playerEntries = Object.entries(replay.players)
          const tags: string[] = []
          for (const [, p] of playerEntries) {
            if (p && typeof p === 'object' && 'name' in p && 'tag' in p) {
              tags.push(`${String(p.name)}#${String(p.tag)}`.toLowerCase())
            }
          }
          if (tags.length > 0) {
            try {
              const mmrRows = await sql<{
                hots_account_id: number | null
                battle_tag_lower: string
                base_mmr: number
                mmr: number
                mmr_delta: number | null
              }[]>`
                WITH replay_subs AS (
                  SELECT DISTINCT ON (LOWER(a.hots_battle_tag))
                    LOWER(a.hots_battle_tag) AS battle_tag_lower,
                    a.substitute_discord_id
                  FROM account_substitutions a
                  WHERE a.replay_id = ${replayId}
                  ORDER BY LOWER(a.hots_battle_tag), a.id DESC
                ),
                replay_elo AS (
                  SELECT *
                  FROM replay_player_elo
                  WHERE replay_id = ${replayId}
                ),
                account_details AS (
                  SELECT DISTINCT ON (LOWER(ha.hots_battle_tag))
                    ha.id AS hots_account_id,
                    COALESCE(rs.substitute_discord_id, ha.discord_id) AS discord_id,
                    LOWER(ha.hots_battle_tag) AS battle_tag_lower,
                    GREATEST(ha.hp_qm_mmr, ha.hp_sl_mmr, ha.hp_ar_mmr, 0) AS account_mmr,
                    COALESCE(p.adjustment, 0) AS adjustment
                  FROM hots_accounts ha
                  LEFT JOIN replay_subs rs ON rs.battle_tag_lower = LOWER(ha.hots_battle_tag)
                  LEFT JOIN players p ON p.discord_id = COALESCE(rs.substitute_discord_id, ha.discord_id)
                  WHERE LOWER(ha.hots_battle_tag) IN ${sql(tags)}
                  ORDER BY
                    LOWER(ha.hots_battle_tag),
                    (ha.discord_id = rs.substitute_discord_id) DESC NULLS LAST,
                    (ha.owner_discord_id IS NULL) DESC,
                    ha.id ASC
                ),
                discord_best AS (
                  SELECT
                    ha_all.discord_id,
                    MAX(GREATEST(ha_all.hp_qm_mmr, ha_all.hp_sl_mmr, ha_all.hp_ar_mmr, 0)) AS base_mmr
                  FROM hots_accounts ha_all
                  WHERE ha_all.discord_id IN (SELECT discord_id FROM account_details WHERE discord_id IS NOT NULL)
                  GROUP BY ha_all.discord_id
                )
                SELECT
                  ad.hots_account_id,
                  COALESCE(rpe.battle_tag_lower, ad.battle_tag_lower) AS battle_tag_lower,
                  COALESCE(NULLIF(rpe.base_mmr, 0), db.base_mmr, ad.account_mmr, 0)::integer AS base_mmr,
                  GREATEST(
                    COALESCE(
                      NULLIF(rpe.pre_mmr, 0),
                      db.base_mmr,
                      ad.account_mmr,
                      0
                    ) + COALESCE(ad.adjustment, 0),
                    0
                  )::integer AS mmr,
                  CASE WHEN rpe.is_rated THEN rpe.mmr_delta ELSE NULL END AS mmr_delta
                FROM account_details ad
                FULL OUTER JOIN replay_elo rpe
                  ON rpe.battle_tag_lower = ad.battle_tag_lower
                LEFT JOIN discord_best db ON db.discord_id = ad.discord_id
                WHERE COALESCE(rpe.battle_tag_lower, ad.battle_tag_lower) IN ${sql(tags)}
              `
              const accountMap = new Map<
                string,
                { id: number | null; mmr: number | null; baseMmr: number | null; mmrDelta: number | null }
              >()
              for (const r of mmrRows) {
                accountMap.set(r.battle_tag_lower, {
                  id: r.hots_account_id,
                  mmr: r.mmr > 0 ? r.mmr : null,
                  baseMmr: r.base_mmr > 0 ? r.base_mmr : null,
                  mmrDelta: r.mmr_delta,
                })
              }
              const subRows = await sql<Array<{
                battle_tag_lower: string
                sub_row_id: number | null
                sub_battle_tag: string | null
                sub_discord_id: string
                owner_row_id: number | null
                owner_battle_tag: string | null
                owner_name: string | null
              }>>`
                SELECT DISTINCT ON (LOWER(a.hots_battle_tag))
                  LOWER(a.hots_battle_tag) AS battle_tag_lower,
                  ha.id AS sub_row_id,
                  ha.hots_battle_tag AS sub_battle_tag,
                  a.substitute_discord_id AS sub_discord_id,
                  owner_ha.id AS owner_row_id,
                  owner_ha.hots_battle_tag AS owner_battle_tag,
                  CASE
                    WHEN a.original_discord_id IS NOT NULL
                      AND a.original_discord_id <> a.substitute_discord_id
                    THEN split_part(owner_ha.hots_battle_tag, '#', 1)
                    ELSE NULL
                  END AS owner_name
                FROM account_substitutions a
                LEFT JOIN LATERAL (
                  SELECT id, hots_battle_tag
                  FROM hots_accounts
                  WHERE discord_id = a.substitute_discord_id
                    AND owner_discord_id IS NULL
                  ORDER BY is_primary DESC, id ASC
                  LIMIT 1
                ) ha ON TRUE
                LEFT JOIN LATERAL (
                  SELECT id, hots_battle_tag
                  FROM hots_accounts
                  WHERE discord_id = a.original_discord_id
                    AND owner_discord_id IS NULL
                  ORDER BY is_primary DESC, id ASC
                  LIMIT 1
                ) owner_ha ON a.original_discord_id IS NOT NULL AND a.original_discord_id <> a.substitute_discord_id
                WHERE a.replay_id = ${replayId}
                ORDER BY LOWER(a.hots_battle_tag), a.id DESC
              `
              const subMap = new Map(subRows.map(s => [s.battle_tag_lower, s]))

              for (const [, p] of playerEntries) {
                if (p && typeof p === 'object' && 'name' in p && 'tag' in p) {
                  const fullTag = `${String(p.name)}#${String(p.tag)}`.toLowerCase()
                  const acc = accountMap.get(fullTag)
                  const sub = subMap.get(fullTag)
                  p.rowId = sub?.sub_row_id ?? acc?.id ?? null
                  p.originalRowId = acc?.id ?? null
                  p.mmr = acc?.mmr ?? null
                  p.baseMmr = acc?.baseMmr ?? null
                  if (acc?.mmrDelta != null) {
                    p.mmrDelta = acc.mmrDelta
                  }
                  if (sub) {
                    p.isSub = true
                    p.subBattleTag = sub.sub_battle_tag ?? null
                    p.account_owner_name = sub.owner_name ?? null
                    p.account_owner_row_id = sub.owner_row_id ?? null
                    p.account_owner_tag = sub.owner_battle_tag ?? null
                  }
                }
              }
            } catch (err) {
              console.error('[WebServer] Error calculating match player MMR:', err)
              const accounts = await sql<{ id: number; hots_battle_tag: string }[]>`
                SELECT id, hots_battle_tag FROM hots_accounts WHERE LOWER(hots_battle_tag) IN ${sql(tags)}
              `
              const tagMap = new Map<string, number>()
              for (const a of accounts) {
                tagMap.set(a.hots_battle_tag.toLowerCase(), a.id)
              }
              for (const [, p] of playerEntries) {
                if (p && typeof p === 'object' && 'name' in p && 'tag' in p) {
                  const fullTag = `${String(p.name)}#${String(p.tag)}`.toLowerCase()
                  p.rowId = tagMap.get(fullTag) ?? null
                }
              }
            }
          }
        }

        sendJson(res, 200, replay)
        return
      }

      // GET /api/leaderboard, /api/leaderboard/:identifier, or /api/leaderboard/player/:identifier
      const leaderboardMatch = pathname.match(/^\/api\/leaderboard(?:\/(?:player\/)?([^/]+))?$/)
      if (leaderboardMatch) {
        const pathIdentifier = leaderboardMatch[1] ? decodeURIComponent(leaderboardMatch[1]).trim() : null
        const queryRowId = urlObj.searchParams.get('rowId') || urlObj.searchParams.get('row_id')
        const queryBattleTag =
          urlObj.searchParams.get('battleTag') ||
          urlObj.searchParams.get('battle_tag') ||
          urlObj.searchParams.get('battletag')
        const queryPlayer =
          urlObj.searchParams.get('player') ||
          urlObj.searchParams.get('q') ||
          urlObj.searchParams.get('search')
        const recentGames = parseInt(urlObj.searchParams.get('recent') || '10', 10) || 10
        const rawMode = urlObj.searchParams.get('mode')?.trim().toLowerCase() || ''
        const mode = rawMode === 'aram' || rawMode === 'standard' ? rawMode : undefined

        let stats = await getPlayerAggregatedStats({ recentGames, mode })
        const accounts = await sql<{ id: number; hots_battle_tag: string }[]>`
          SELECT id, hots_battle_tag FROM hots_accounts
        `
        const tagMap = new Map<string, number>()
        for (const a of accounts) {
          tagMap.set(a.hots_battle_tag.toLowerCase(), a.id)
        }
        for (const s of stats) {
          if (!s.row_id && s.hots_battle_tag) {
            s.row_id = tagMap.get(s.hots_battle_tag.toLowerCase()) ?? null
          }
        }

        if (queryRowId) {
          const num = parseInt(queryRowId.trim(), 10)
          if (!isNaN(num)) {
            stats = stats.filter(
              (s) => s.row_id === num || (s.all_row_ids && s.all_row_ids.includes(num))
            )
          }
        } else if (queryBattleTag) {
          const qTag = queryBattleTag.trim().replace('-', '#').toLowerCase()
          stats = stats.filter(
            (s) =>
              (s.hots_battle_tag && s.hots_battle_tag.toLowerCase() === qTag) ||
              (s.all_battle_tags && s.all_battle_tags.some((t) => t.toLowerCase() === qTag))
          )
        } else if (pathIdentifier || queryPlayer) {
          const raw = (pathIdentifier || queryPlayer || '').trim()
          const num = /^\d+$/.test(raw) ? parseInt(raw, 10) : null
          if (num !== null) {
            const byId = stats.filter(
              (s) => s.row_id === num || (s.all_row_ids && s.all_row_ids.includes(num))
            )
            if (byId.length > 0) {
              stats = byId
            } else {
              const norm = raw.toLowerCase()
              stats = stats.filter(
                (s) =>
                  s.player_name.toLowerCase() === norm ||
                  s.player_name.toLowerCase().includes(norm)
              )
            }
          } else {
            const norm = raw.replace('-', '#').toLowerCase()
            stats = stats.filter(
              (s) =>
                s.player_name.toLowerCase() === norm ||
                (s.hots_battle_tag && s.hots_battle_tag.toLowerCase() === norm) ||
                (s.all_battle_tags && s.all_battle_tags.some((t) => t.toLowerCase() === norm)) ||
                s.player_name.toLowerCase().includes(norm)
            )
          }
        }

        const seenKeys = new Set<string>()
        stats = stats.filter((s) => {
          const key = s.player_identity || s.toon_handle || (s.row_id ? `row_${s.row_id}` : s.player_name)
          if (seenKeys.has(key)) return false
          seenKeys.add(key)
          return true
        })

        sendJson(res, 200, {
          players: stats,
          total: stats.length,
        })
        return
      }

      // GET /api/players/search?q=...
      if (pathname === '/api/players/search') {
        const query = (urlObj.searchParams.get('q') || '').trim()
        const results = await searchPlayers(query)
        sendJson(res, 200, { results })
        return
      }

      // GET /api/player/:identifier or /api/players/:identifier
      const playerMatch = pathname.match(/^\/api\/players?\/([^/]+)$/)
      if (playerMatch) {
        const identifier = decodeURIComponent(playerMatch[1])
        const heroParam = urlObj.searchParams.get('hero') || undefined
        const page = Math.max(1, parseInt(urlObj.searchParams.get('page') || '1', 10) || 1)
        const limit = Math.min(100, Math.max(1, parseInt(urlObj.searchParams.get('limit') || '15', 10) || 15))
        const outcomeParam = urlObj.searchParams.get('outcome') || undefined
        const heroSearchParam = urlObj.searchParams.get('heroSearch') || undefined
        const scopeLimitParam = parseInt(urlObj.searchParams.get('scopeLimit') || '0', 10) || 0
        const guildIdParam = urlObj.searchParams.get('guild_id') || urlObj.searchParams.get('server') || undefined
        const rawModeParam = urlObj.searchParams.get('mode')
        const modeParam =
          rawModeParam === 'standard' || rawModeParam === 'aram' || rawModeParam === 'quick_match'
            ? rawModeParam
            : undefined
        const rawAccounts = urlObj.searchParams.getAll('account')
        const accountList = rawAccounts
          .flatMap(val => val.split(','))
          .map(v => v.trim())
          .filter(Boolean)

        const teammateSortParam = urlObj.searchParams.get('teammateSort')
        const teammateAscParam = urlObj.searchParams.get('teammateAsc') === 'true'
        const opponentSortParam = urlObj.searchParams.get('opponentSort')
        const opponentAscParam = urlObj.searchParams.get('opponentAsc') === 'true'

        const profile = await getPlayerProfile(identifier, heroParam, {
          page,
          limit,
          outcome: outcomeParam === 'win' || outcomeParam === 'loss' ? outcomeParam : undefined,
          heroSearch: heroSearchParam?.trim() || undefined,
          scopeLimit: scopeLimitParam > 0 ? scopeLimitParam : undefined,
          accounts: accountList.length > 0 ? accountList : undefined,
          guildId: guildIdParam?.trim() || undefined,
          mode: modeParam,
          teammateSort: teammateSortParam === 'games' || teammateSortParam === 'wr' ? teammateSortParam : undefined,
          teammateAsc: teammateAscParam,
          opponentSort: opponentSortParam === 'games' || opponentSortParam === 'wr' ? opponentSortParam : undefined,
          opponentAsc: opponentAscParam,
        })

        if (!profile) {
          sendJson(res, 404, { error: 'Player not found' })
          return
        }

        sendJson(res, 200, profile)
        return
      }

      // GET /api/hero/:heroName or /api/heroes/:heroName
      const heroMatch = pathname.match(/^\/api\/(?:hero|heroes)\/([^/]+)$/)
      if (heroMatch) {
        const heroName = decodeURIComponent(heroMatch[1])
        const rawMode = urlObj.searchParams.get('mode')
        const mode =
          rawMode === 'standard' || rawMode === 'aram' || rawMode === 'quick_match'
            ? rawMode
            : undefined
        const heroProfile = await getHeroProfile(heroName, { mode })

        if (!heroProfile) {
          sendJson(res, 404, { error: 'Hero not found' })
          return
        }

        sendJson(res, 200, heroProfile)
        return
      }

      // API 404 handler - Never fall through to SPA HTML for /api routes
      if (pathname.startsWith('/api/')) {
        sendJson(res, 404, { error: 'API endpoint not found' })
        return
      }

      // Serve static frontend from web/dist
      const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^\//, '')
      const safePath = path.normalize(relativePath).replace(/^(\.\.(\/|\\|$))+/, '')
      const targetFile = path.join(distDir, safePath)

      if (safePath !== 'index.html' && fs.existsSync(targetFile) && fs.statSync(targetFile).isFile()) {
        sendFile(res, targetFile, req.method === 'HEAD')
        return
      }

      // SPA HTML response with dynamic Open Graph meta tags for Discord/link previews
      const indexPath = path.join(distDir, 'index.html')
      if (fs.existsSync(indexPath)) {
        const forwardedProto = req.headers['x-forwarded-proto']
        const proto = typeof forwardedProto === 'string'
          ? forwardedProto.split(',')[0].trim()
          : Array.isArray(forwardedProto) && forwardedProto.length > 0
            ? forwardedProto[0].split(',')[0].trim()
            : 'https'
        const hostHeader = req.headers['x-forwarded-host'] || req.headers.host || 'storm-stats.duckdns.org'
        const host = typeof hostHeader === 'string'
          ? hostHeader.split(',')[0].trim()
          : Array.isArray(hostHeader) && hostHeader.length > 0
            ? hostHeader[0].split(',')[0].trim()
            : 'storm-stats.duckdns.org'
        const origin = `${proto}://${host}`

        const og = await resolveOgMetadata(pathname, origin)
        const rawHtml = fs.readFileSync(indexPath, 'utf-8')
        const html = injectOgTags(rawHtml, og)
        const buffer = Buffer.from(html, 'utf-8')

        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Length': buffer.length,
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-cache',
        })
        if (req.method === 'HEAD') {
          res.end()
          return
        }
        res.end(buffer)
        return
      }

      // Friendly fallback if web/dist hasn't been built yet
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Customs Cruncher Web Server</title>
  <style>
    body { font-family: system-ui, sans-serif; background: #0b0f19; color: #e2e8f0; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; }
    .card { background: #161e2e; border: 1px solid #2d3748; padding: 2rem; border-radius: 12px; text-align: center; max-width: 500px; box-shadow: 0 10px 25px rgba(0,0,0,0.5); }
    h1 { color: #60a5fa; margin-top: 0; }
    code { background: #0f172a; padding: 0.2rem 0.5rem; border-radius: 4px; color: #38bdf8; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Customs Cruncher Web</h1>
    <p>API Server is running on port <strong>${WEB_PORT}</strong>.</p>
    <p>The Vue frontend is currently building or pending build.</p>
    <p>Run <code>bun run build:web</code> to build the frontend.</p>
  </div>
</body>
</html>`)
    } catch (err) {
      console.error('[WebServer] Error handling request:', err)
      if (!res.headersSent) {
        sendJson(res, 500, { error: 'Internal Server Error' })
      }
    }
  })

  return server
}

export async function startWebServer(port = WEB_PORT): Promise<http.Server> {
  if (serverInstance) {
    return serverInstance
  }

  void seedTalentsFromJsonIfEmpty().catch(err => {
    console.error('[WebServer] Failed to seed talents table:', err)
  })

  const server = createServer()
  return new Promise((resolve, reject) => {
    server.on('error', err => {
      console.error(`[WebServer] Failed to start on port ${port}:`, err)
      reject(err)
    })

    server.listen(port, '0.0.0.0', () => {
      console.log(`[WebServer] Customs Cruncher web server listening on http://0.0.0.0:${port}`)
      serverInstance = server
      resolve(server)
    })
  })
}

export async function stopWebServer(): Promise<void> {
  if (!serverInstance) return
  return new Promise((resolve, reject) => {
    serverInstance?.close(err => {
      if (err) reject(err)
      else {
        console.log('[WebServer] Web server stopped.')
        serverInstance = null
        resolve()
      }
    })
  })
}

