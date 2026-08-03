import { requireStaff } from '@/lib/auth'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { isValidSharePlan, type SharePlan } from '@/lib/nutrition/share'

/** GET /api/nutrition/plans/[id] — một thực đơn (RLS giới hạn quyền đọc). */
export async function GET(_req: Request, ctx: RouteContext<'/api/nutrition/plans/[id]'>) {
  try {
    await requireStaff()
  } catch {
    return Response.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { id } = await ctx.params
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('nutrition_plans')
    .select('id, profile_id, author_id, title, data, share_token, created_at, updated_at')
    .eq('id', id)
    .maybeSingle()

  if (error) return Response.json({ error: error.message }, { status: 500 })
  if (!data) return Response.json({ error: 'Not found' }, { status: 404 })

  return Response.json({ plan: data })
}

/** PATCH /api/nutrition/plans/[id] — cập nhật nội dung / tiêu đề / gắn học viên. */
export async function PATCH(request: Request, ctx: RouteContext<'/api/nutrition/plans/[id]'>) {
  let profile
  try {
    profile = await requireStaff()
  } catch {
    return Response.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { id } = await ctx.params

  let body: { plan?: unknown; profileId?: string | null; title?: string }
  try {
    body = await request.json()
  } catch {
    return Response.json({ error: 'Dữ liệu không hợp lệ' }, { status: 400 })
  }

  const patch: Record<string, unknown> = {}
  if (body.plan !== undefined) {
    if (!isValidSharePlan(body.plan)) {
      return Response.json({ error: 'Thực đơn không hợp lệ' }, { status: 400 })
    }
    patch.data = body.plan as SharePlan
  }
  if (body.profileId !== undefined) patch.profile_id = body.profileId
  if (body.title !== undefined) patch.title = body.title

  if (Object.keys(patch).length === 0) {
    return Response.json({ error: 'Không có gì để cập nhật' }, { status: 400 })
  }

  // Ghi qua service-role sau khi requireStaff; chỉ cho sửa thực đơn do chính mình
  // tạo (trừ admin) để khớp với chính sách RLS.
  const db = createAdminClient()
  if (profile.role !== 'admin') {
    const { data: row } = await db
      .from('nutrition_plans')
      .select('author_id')
      .eq('id', id)
      .maybeSingle()
    if (!row) return Response.json({ error: 'Not found' }, { status: 404 })
    if (row.author_id !== profile.id) {
      return Response.json({ error: 'Bạn chỉ sửa được thực đơn do mình tạo.' }, { status: 403 })
    }
  }

  const { data, error } = await db
    .from('nutrition_plans')
    .update(patch)
    .eq('id', id)
    .select('id, share_token')
    .single()

  if (error) return Response.json({ error: error.message }, { status: 400 })

  return Response.json({ id: data.id, token: data.share_token })
}

/** DELETE /api/nutrition/plans/[id] — xoá thực đơn (admin hoặc người tạo). */
export async function DELETE(_req: Request, ctx: RouteContext<'/api/nutrition/plans/[id]'>) {
  let profile
  try {
    profile = await requireStaff()
  } catch {
    return Response.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { id } = await ctx.params
  const db = createAdminClient()

  if (profile.role !== 'admin') {
    const { data: row } = await db
      .from('nutrition_plans')
      .select('author_id')
      .eq('id', id)
      .maybeSingle()
    if (!row) return Response.json({ error: 'Not found' }, { status: 404 })
    if (row.author_id !== profile.id) {
      return Response.json({ error: 'Bạn chỉ xoá được thực đơn do mình tạo.' }, { status: 403 })
    }
  }

  const { error } = await db.from('nutrition_plans').delete().eq('id', id)
  if (error) return Response.json({ error: error.message }, { status: 400 })

  return Response.json({ ok: true })
}
