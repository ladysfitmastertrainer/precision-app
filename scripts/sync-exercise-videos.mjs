#!/usr/bin/env node
/**
 * sync-exercise-videos.mjs — Chép link video kỹ thuật (exercises.video_url) từ
 * project Supabase NGUỒN sang ĐÍCH, KHÔNG đụng tới bất kỳ cột nào khác.
 *
 * Khác với `sync-content.mjs` (đồng bộ trọn bộ bài tập + khối tập), script này chỉ
 * ghi đúng một cột `video_url` cho những bài đã có sẵn ở đích — dùng khi hai app đã
 * có kho bài tập riêng và chỉ muốn "mượn" lại link YouTube đã điền ở app kia.
 *
 * Cách khớp bài tập (dừng ở bước đầu tiên tìm thấy):
 *   1. Theo `id` — hai project vốn dùng chung id (xem sync-content.mjs).
 *   2. Theo tên đã chuẩn hoá (thường/bỏ dấu cách thừa) và CHỈ khi nguồn có đúng
 *      một bài trùng tên — trùng nhiều bản thì bỏ qua cho an toàn.
 *   3. Theo bảng ALIASES bên dưới — các cặp tên khác chữ nhưng cùng một bài.
 *
 * Nguồn là chân lý: bài nào nguồn có link thì đích lấy theo, kể cả khi đích đang có
 * link khác (số lượt ghi đè được in ra). Bài nào nguồn không có link thì giữ nguyên
 * ở đích. Chạy lại nhiều lần an toàn.
 *
 * Cấu hình: dùng chung `.env.sync` với sync-content.mjs
 *   SOURCE_SUPABASE_URL=...   SOURCE_SERVICE_ROLE_KEY=...
 *   TARGET_SUPABASE_URL=...   TARGET_SERVICE_ROLE_KEY=...
 *   DRY_RUN=1                 # (tuỳ chọn) chỉ in ra sẽ đổi gì, KHÔNG ghi
 *
 * Chạy:
 *   DRY_RUN=1 node scripts/sync-exercise-videos.mjs
 *   node scripts/sync-exercise-videos.mjs
 */

import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const __dirname = dirname(fileURLToPath(import.meta.url))

/**
 * Tên ở ĐÍCH → tên ở NGUỒN, cho các bài viết tắt/gọi khác nhưng cùng động tác.
 * Bổ sung khi script báo "không khớp".
 */
const ALIASES = {
  'incline db press': 'Incline DB Bench Press',
  'reverse peck deck': 'Rear Delt Fly (Pec Deck)',
  'standing ovh barbell press': 'BB Overhead Press',
}

// ── Nạp .env.sync (nếu có) — parser tối giản, không cần dotenv ──────────────────
function loadEnvFile() {
  const path = resolve(__dirname, '..', '.env.sync')
  let text
  try {
    text = readFileSync(path, 'utf8')
  } catch {
    return // không có file → dùng process.env
  }
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq === -1) continue
    const key = line.slice(0, eq).trim()
    let val = line.slice(eq + 1).trim()
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1)
    }
    if (!(key in process.env)) process.env[key] = val
  }
}
loadEnvFile()

const {
  SOURCE_SUPABASE_URL,
  SOURCE_SERVICE_ROLE_KEY,
  TARGET_SUPABASE_URL,
  TARGET_SERVICE_ROLE_KEY,
  DRY_RUN,
} = process.env

const dryRun = DRY_RUN === '1' || DRY_RUN === 'true'

const missing = [
  ['SOURCE_SUPABASE_URL', SOURCE_SUPABASE_URL],
  ['SOURCE_SERVICE_ROLE_KEY', SOURCE_SERVICE_ROLE_KEY],
  ['TARGET_SUPABASE_URL', TARGET_SUPABASE_URL],
  ['TARGET_SERVICE_ROLE_KEY', TARGET_SERVICE_ROLE_KEY],
].filter(([, v]) => !v).map(([k]) => k)

if (missing.length) {
  console.error('✖ Thiếu biến môi trường:', missing.join(', '))
  console.error('  Đặt trong .env.sync hoặc export trước khi chạy. Xem .env.sync.example.')
  process.exit(1)
}

if (SOURCE_SUPABASE_URL === TARGET_SUPABASE_URL) {
  console.error('✖ SOURCE và TARGET trỏ cùng một project — không cần đồng bộ.')
  process.exit(1)
}

const opts = { auth: { persistSession: false, autoRefreshToken: false } }
const source = createClient(SOURCE_SUPABASE_URL, SOURCE_SERVICE_ROLE_KEY, opts)
const target = createClient(TARGET_SUPABASE_URL, TARGET_SERVICE_ROLE_KEY, opts)

const PAGE = 1000

async function fetchExercises(client) {
  const rows = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client
      .from('exercises')
      .select('id,name,video_url')
      .order('name')
      .range(from, from + PAGE - 1)
    if (error) throw new Error(`đọc exercises: ${error.message}`)
    rows.push(...data)
    if (data.length < PAGE) break
  }
  return rows
}

const norm = name => name.toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim()

async function main() {
  console.log('── Chép link video kỹ thuật (exercises.video_url) ──')
  console.log(`  Nguồn : ${SOURCE_SUPABASE_URL}`)
  console.log(`  Đích  : ${TARGET_SUPABASE_URL}`)
  console.log(`  Chế độ: ${dryRun ? 'DRY RUN (không ghi)' : 'GHI THẬT'}`)
  console.log('')

  const [srcRows, dstRows] = await Promise.all([fetchExercises(source), fetchExercises(target)])
  console.log(`  Nguồn: ${srcRows.length} bài (${srcRows.filter(r => r.video_url).length} có link)`)
  console.log(`  Đích : ${dstRows.length} bài (${dstRows.filter(r => r.video_url).length} có link)`)
  console.log('')

  const byId = new Map(srcRows.map(r => [r.id, r]))
  const byName = new Map()
  for (const r of srcRows) {
    const key = norm(r.name)
    if (!byName.has(key)) byName.set(key, [])
    byName.get(key).push(r)
  }
  const uniqueByName = key => {
    const list = byName.get(key)
    return list && list.length === 1 ? list[0] : null
  }

  const updates = []      // { id, name, video_url, previous }
  const unmatched = []    // tên bài ở đích không tìm được bản tương ứng
  let srcEmpty = 0        // khớp được nhưng nguồn chưa điền link
  let unchanged = 0       // đã trùng link sẵn

  for (const row of dstRows) {
    const key = norm(row.name)
    const aliasName = ALIASES[key]
    const match =
      byId.get(row.id) ||
      uniqueByName(key) ||
      (aliasName ? uniqueByName(norm(aliasName)) : null)

    if (!match) { unmatched.push(row.name); continue }
    if (!match.video_url) { srcEmpty++; continue }
    if (row.video_url === match.video_url) { unchanged++; continue }
    updates.push({ id: row.id, name: row.name, video_url: match.video_url, previous: row.video_url })
  }

  const overwrites = updates.filter(u => u.previous).length
  console.log(`  Sẽ cập nhật : ${updates.length} bài (ghi đè link cũ: ${overwrites})`)
  console.log(`  Đã trùng    : ${unchanged}`)
  console.log(`  Nguồn trống : ${srcEmpty}`)
  console.log(`  Không khớp  : ${unmatched.length}${unmatched.length ? ` → ${unmatched.join(', ')}` : ''}`)
  console.log('')

  if (dryRun) {
    for (const u of updates) console.log(`  · ${u.name} → ${u.video_url}${u.previous ? ` (cũ: ${u.previous})` : ''}`)
    console.log('')
    console.log('✓ DRY RUN xong — chưa ghi gì vào đích.')
    return
  }

  let done = 0
  for (const u of updates) {
    const { error } = await target.from('exercises').update({ video_url: u.video_url }).eq('id', u.id)
    if (error) throw new Error(`ghi ${u.name}: ${error.message}`)
    done++
  }

  console.log(`✓ Hoàn tất — đã cập nhật ${done} bài.`)
}

main().catch(err => {
  console.error('✖ Lỗi:', err.message)
  process.exit(1)
})
