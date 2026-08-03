import { requireStaff } from '@/lib/auth'
import { createClient, createAdminClient } from '@/lib/supabase/server'

/** Coach owns the client (created_by) or is admin — gate before mutating. */
async function assertOwnsClient(clientId: string, staffId: string, isAdmin: boolean) {
  if (isAdmin) return true
  const db = createAdminClient()
  const { data } = await db.from('profiles').select('created_by').eq('id', clientId).maybeSingle()
  return !!data && data.created_by === staffId
}

/**
 * GET /api/weights?clientId=<profileId>
 * Danh sách lần cân của một học viên (cũ → mới). RLS giới hạn quyền đọc.
 */
export async function GET(request: Request) {
  try {
    await requireStaff()
  } catch {
    return Response.json({ error: 'Forbidden' }, { status: 403 })
  }

  const clientId = new URL(request.url).searchParams.get('clientId')
  if (!clientId) return Response.json({ error: 'clientId là bắt buộc' }, { status: 400 })

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('body_weights')
    .select('id, recorded_on, weight_kg, note')
    .eq('profile_id', clientId)
    .order('recorded_on', { ascending: true })

  if (error) return Response.json({ error: error.message }, { status: 500 })
  return Response.json({ weights: data })
}

/**
 * POST /api/weights
 * Body: { clientId, recordedOn (YYYY-MM-DD), weightKg, note? }
 * Upsert theo (profile_id, recorded_on) — nhập lại cùng ngày sẽ ghi đè.
 */
export async function POST(request: Request) {
  let profile
  try {
    profile = await requireStaff()
  } catch {
    return Response.json({ error: 'Forbidden' }, { status: 403 })
  }

  let body: { clientId?: string; recordedOn?: string; weightKg?: number; note?: string }
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Dữ liệu không hợp lệ' }, { status: 400 })
  }

  const { clientId, recordedOn, weightKg, note } = body
  if (!clientId || !recordedOn) {
    return Response.json({ error: 'Thiếu học viên hoặc ngày' }, { status: 400 })
  }
  const w = Number(weightKg)
  if (!Number.isFinite(w) || w < 20 || w > 400) {
    return Response.json({ error: 'Cân nặng phải từ 20 – 400 kg' }, { status: 400 })
  }

  const isAdmin = profile.role === 'admin'
  if (!(await assertOwnsClient(clientId, profile.id, isAdmin))) {
    return Response.json({ error: 'Bạn chỉ nhập được cho học viên do mình tạo.' }, { status: 403 })
  }

  const db = createAdminClient()
  const { data, error } = await db
    .from('body_weights')
    .upsert(
      {
        profile_id:  clientId,
        recorded_on: recordedOn,
        weight_kg:   Math.round(w * 10) / 10,
        note:        note?.trim() || null,
        created_by:  profile.id,
      },
      { onConflict: 'profile_id,recorded_on' },
    )
    .select('id, recorded_on, weight_kg, note')
    .single()

  if (error) return Response.json({ error: error.message }, { status: 400 })
  return Response.json({ weight: data }, { status: 201 })
}
