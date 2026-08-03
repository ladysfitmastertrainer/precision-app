import { requireStaff } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'

/** DELETE /api/weights/[id] — xoá một lần cân (admin hoặc người đã nhập). */
export async function DELETE(_req: Request, ctx: RouteContext<'/api/weights/[id]'>) {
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
      .from('body_weights')
      .select('created_by')
      .eq('id', id)
      .maybeSingle()
    if (!row) return Response.json({ error: 'Not found' }, { status: 404 })
    if (row.created_by !== profile.id) {
      return Response.json({ error: 'Bạn chỉ xoá được số cân do mình nhập.' }, { status: 403 })
    }
  }

  const { error } = await db.from('body_weights').delete().eq('id', id)
  if (error) return Response.json({ error: error.message }, { status: 400 })
  return Response.json({ ok: true })
}
