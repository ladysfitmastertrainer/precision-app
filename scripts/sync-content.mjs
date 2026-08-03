#!/usr/bin/env node
/**
 * sync-content.mjs — Đồng bộ MỘT CHIỀU nội dung "bài tập + khối tập" giữa hai
 * project Supabase có schema giống hệt (vd: precision-app ↔ training-plan).
 *
 * Mục đích: soạn bài tập / khối tập ở MỘT app (nguồn) rồi đẩy sang app kia (đích),
 * KHÔNG đụng tới học viên, nhật ký, dinh dưỡng, cân nặng — những thứ này tách riêng.
 *
 * Các bảng được đồng bộ (đúng thứ tự khóa ngoại):
 *   movement_patterns → exercises → training_blocks → phases → phase_exercises
 *   → workout_days → day_exercises
 *
 * KHÔNG đụng tới: profiles, user_programs, workout_sessions, workout_sets,
 *                 nutrition_plans, body_weights, announcements.
 *
 * Cơ chế: upsert theo khóa chính `id` (idempotent — chạy lại nhiều lần an toàn).
 *   • Chỉ THÊM/CẬP NHẬT. KHÔNG xoá ở đích những gì đã xoá ở nguồn (tránh xoá nhầm
 *     nội dung soạn riêng bên đích). Muốn dọn rác phải xoá thủ công.
 *   • `created_by` (exercises, training_blocks): GIỮ nếu profile đó tồn tại ở đích,
 *     nếu không → để NULL (nội dung "dùng chung", admin vẫn thấy; SELECT exercises
 *     vốn mở cho mọi người).
 *
 * Cấu hình: đặt biến môi trường (hoặc file `.env.sync` cùng thư mục gốc dự án):
 *   SOURCE_SUPABASE_URL=...        SOURCE_SERVICE_ROLE_KEY=...
 *   TARGET_SUPABASE_URL=...        TARGET_SERVICE_ROLE_KEY=...
 *   DRY_RUN=1                      # (tuỳ chọn) chỉ in số liệu, KHÔNG ghi vào đích
 *   MIRROR=1                       # (tuỳ chọn) XOÁ sạch 7 bảng nội dung ở đích rồi
 *                                  # nạp lại y hệt nguồn (giữ nguyên id). Dùng khi
 *                                  # đích còn trống/seed và muốn bản sao chính xác.
 *                                  # ⚠ KHÔNG dùng nếu đích đã có nội dung tự soạn.
 *
 * Chạy:
 *   DRY_RUN=1 node scripts/sync-content.mjs     # xem trước
 *   node scripts/sync-content.mjs               # đồng bộ thật
 *   npm run sync:content
 */

import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'

const __dirname = dirname(fileURLToPath(import.meta.url))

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
  MIRROR,
} = process.env

const dryRun = DRY_RUN === '1' || DRY_RUN === 'true'
const mirror = MIRROR === '1' || MIRROR === 'true'

// ── Kiểm tra cấu hình ───────────────────────────────────────────────────────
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

// ── Thứ tự đồng bộ: cha trước, con sau ─────────────────────────────────────────
// `refs`: với mỗi {col, parent}, chỉ giữ dòng có col == null HOẶC col trỏ tới một
// id đã nạp ở bảng `parent`. Loại các dòng FK mồ côi (training-plan tạo tay nên
// workout_days/day_exercises có thể trỏ tới phase/bản ghi đã xoá → vi phạm FK ở đích).
const TABLES = [
  { name: 'movement_patterns' },
  { name: 'exercises',        sanitizeCreatedBy: true,
    refs: [{ col: 'movement_pattern_id', parent: 'movement_patterns' }] },
  { name: 'training_blocks',  sanitizeCreatedBy: true },
  { name: 'phases',           refs: [{ col: 'block_id', parent: 'training_blocks' }] },
  { name: 'phase_exercises',  refs: [
    { col: 'phase_id',    parent: 'phases' },
    { col: 'exercise_id', parent: 'exercises' },
  ] },
  { name: 'workout_days',     refs: [
    { col: 'phase_id',   parent: 'phases' },
    { col: 'program_id', parent: 'training_blocks' },
  ] },
  { name: 'day_exercises',    refs: [
    { col: 'workout_day_id',   parent: 'workout_days' },
    { col: 'phase_exercise_id', parent: 'phase_exercises' },
    { col: 'exercise_id',      parent: 'exercises' },
  ] },
]

// ── Helpers ────────────────────────────────────────────────────────────────────
const PAGE = 1000
const BATCH = 500

async function fetchAll(client, table) {
  const rows = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client.from(table).select('*').range(from, from + PAGE - 1)
    if (error) throw new Error(`đọc ${table}: ${error.message}`)
    rows.push(...data)
    if (data.length < PAGE) break
  }
  return rows
}

/**
 * Upsert theo id, tự BỎ những cột mà bảng ở đích không có (schema lệch nhẹ giữa
 * hai project — vd workout_days.day_name tạo tay chỉ có ở một bên). Khi PostgREST
 * báo "Could not find the 'X' column", thêm X vào danh sách bỏ rồi thử lại.
 * Trả về tập cột đã bị bỏ (để log).
 */
async function upsertAll(client, table, rows) {
  const strip = new Set()
  for (let attempt = 0; attempt <= 30; attempt++) {
    const payload = strip.size
      ? rows.map(r => { const c = { ...r }; for (const k of strip) delete c[k]; return c })
      : rows
    let missingCol = null
    for (let i = 0; i < payload.length; i += BATCH) {
      const slice = payload.slice(i, i + BATCH)
      const { error } = await client.from(table).upsert(slice, { onConflict: 'id' })
      if (error) {
        const m = error.message.match(/Could not find the '([^']+)' column/)
        if (m) { missingCol = m[1]; break }
        throw new Error(`ghi ${table}: ${error.message}`)
      }
    }
    if (!missingCol) return strip
    strip.add(missingCol)
  }
  throw new Error(`ghi ${table}: quá nhiều cột lệch schema (${[...strip].join(', ')})`)
}

/** Xoá toàn bộ một bảng (id là UUID nên không bao giờ khớp giá trị zero). */
async function deleteAll(client, table) {
  const { error } = await client
    .from(table)
    .delete()
    .neq('id', '00000000-0000-0000-0000-000000000000')
  if (error) throw new Error(`xoá ${table}: ${error.message}`)
}

// ── Main ───────────────────────────────────────────────────────────────────────
async function main() {
  console.log('── Đồng bộ nội dung (một chiều) ──')
  console.log(`  Nguồn : ${SOURCE_SUPABASE_URL}`)
  console.log(`  Đích  : ${TARGET_SUPABASE_URL}`)
  console.log(`  Chế độ: ${dryRun ? 'DRY RUN (không ghi)' : 'GHI THẬT'}${mirror ? ' + MIRROR (xoá đích trước)' : ''}`)
  console.log('')

  // Tập hợp id profile ở ĐÍCH để giữ created_by hợp lệ (tránh lỗi khóa ngoại).
  const targetProfileIds = new Set((await fetchAll(target, 'profiles')).map(p => p.id))

  // MIRROR: xoá sạch nội dung đích theo thứ tự NGƯỢC khóa ngoại (con trước, cha sau).
  if (mirror && !dryRun) {
    for (const { name } of [...TABLES].reverse()) {
      await deleteAll(target, name)
      console.log(`  ⌫ ${name}: đã xoá toàn bộ ở đích`)
    }
    console.log('')
  } else if (mirror && dryRun) {
    console.log('  (MIRROR) sẽ xoá sạch 7 bảng nội dung ở đích trước khi nạp lại')
    console.log('')
  }

  // id đã nạp theo từng bảng — dùng để lọc FK mồ côi của bảng con.
  const syncedIds = {}

  for (const { name, sanitizeCreatedBy, refs } of TABLES) {
    let rows = await fetchAll(source, name)

    let nulled = 0
    if (sanitizeCreatedBy) {
      rows = rows.map(r => {
        if (r.created_by && !targetProfileIds.has(r.created_by)) {
          nulled++
          return { ...r, created_by: null }
        }
        return r
      })
    }

    // Lọc FK mồ côi: chỉ giữ dòng mà mọi cột tham chiếu hoặc null hoặc trỏ tới id đã nạp.
    let skipped = 0
    if (refs) {
      const before = rows.length
      rows = rows.filter(r =>
        refs.every(({ col, parent }) => r[col] == null || (syncedIds[parent]?.has(r[col]))),
      )
      skipped = before - rows.length
    }

    const note = nulled ? ` (created_by→NULL: ${nulled})` : ''
    const skipNote = skipped ? ` (bỏ ${skipped} dòng FK mồ côi)` : ''
    if (dryRun) {
      console.log(`  • ${name}: ${rows.length} dòng sẽ upsert${note}${skipNote}`)
    } else {
      const stripped = await upsertAll(target, name, rows)
      const dropNote = stripped.size ? ` (bỏ cột thiếu ở đích: ${[...stripped].join(', ')})` : ''
      console.log(`  ✓ ${name}: đã upsert ${rows.length} dòng${note}${skipNote}${dropNote}`)
    }
    // Ghi nhận id đã nạp (kể cả ở DRY RUN để bảng con lọc đúng).
    syncedIds[name] = new Set(rows.map(r => r.id))
  }

  console.log('')
  console.log(dryRun ? '✓ DRY RUN xong — chưa ghi gì vào đích.' : '✓ Hoàn tất đồng bộ nội dung.')
}

main().catch(err => {
  console.error('✖ Lỗi:', err.message)
  process.exit(1)
})
