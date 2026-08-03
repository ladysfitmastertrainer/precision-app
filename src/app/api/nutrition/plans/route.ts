import { randomBytes } from 'crypto'
import { requireStaff } from '@/lib/auth'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { isValidSharePlan, slugifyName, type SharePlan } from '@/lib/nutrition/share'

// Mã ngẫu nhiên ngắn (base36) gắn sau tên khách để link là duy nhất.
function randomCode(len = 6): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
  const bytes = randomBytes(len)
  let out = ''
  for (let i = 0; i < len; i++) out += chars[bytes[i] % chars.length]
  return out
}

/**
 * GET /api/nutrition/plans?clientId=<profileId>
 * Liệt kê thực đơn của một học viên (hoặc bản nháp của HLV khi không truyền clientId).
 * RLS đảm bảo HLV chỉ thấy thực đơn mình tạo / của học viên mình; admin thấy tất cả.
 */
export async function GET(request: Request) {
  try {
    await requireStaff()
  } catch {
    return Response.json({ error: 'Forbidden' }, { status: 403 })
  }

  const clientId = new URL(request.url).searchParams.get('clientId')
  const supabase = await createClient()

  let query = supabase
    .from('nutrition_plans')
    .select('id, profile_id, author_id, title, data, share_token, created_at, updated_at')
    .order('created_at', { ascending: false })

  query = clientId ? query.eq('profile_id', clientId) : query.is('profile_id', null)

  const { data, error } = await query
  if (error) return Response.json({ error: error.message }, { status: 500 })

  return Response.json({ plans: data })
}

/**
 * POST /api/nutrition/plans
 * Body: { plan: SharePlan, profileId?: string, title?: string }
 * Lưu một thực đơn, tự sinh share_token để chia sẻ link công khai /n/<token>.
 */
export async function POST(request: Request) {
  let profile
  try {
    profile = await requireStaff()
  } catch {
    return Response.json({ error: 'Forbidden' }, { status: 403 })
  }

  let body: { plan?: unknown; profileId?: string | null; title?: string }
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Dữ liệu không hợp lệ' }, { status: 400 })
  }

  const { plan, profileId, title } = body
  if (!isValidSharePlan(plan)) {
    return Response.json({ error: 'Thực đơn không hợp lệ' }, { status: 400 })
  }

  // Ghi qua service-role sau khi đã xác thực staff — để cả trial-HLV lưu được,
  // author_id luôn được đặt = chính người gọi nên quyền sở hữu vẫn chuẩn.
  const db = createAdminClient()

  // Sinh share_token không trùng (xác suất trùng cực thấp, thử tối đa 6 lần).
  const base = slugifyName((plan as SharePlan).client.name)
  let token = ''
  for (let i = 0; i < 6; i++) {
    const candidate = `${base}-${randomCode(6)}`
    const { data: existing } = await db
      .from('nutrition_plans')
      .select('id')
      .eq('share_token', candidate)
      .maybeSingle()
    if (!existing) {
      token = candidate
      break
    }
  }
  if (!token) {
    return Response.json({ error: 'Không tạo được link, vui lòng thử lại' }, { status: 500 })
  }

  const { data, error } = await db
    .from('nutrition_plans')
    .insert({
      profile_id:  profileId ?? null,
      author_id:   profile.id,
      title:       title ?? `Thực đơn ${(plan as SharePlan).client.name}`,
      data:        plan as SharePlan,
      share_token: token,
    })
    .select('id, share_token')
    .single()

  if (error) return Response.json({ error: error.message }, { status: 400 })

  return Response.json({ id: data.id, token: data.share_token }, { status: 201 })
}
