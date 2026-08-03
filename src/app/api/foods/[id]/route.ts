import { requireStaff } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

/**
 * DELETE /api/foods/<id>
 * Xoá một món khỏi thư viện chung. Quyền: admin, hoặc chính người đã thêm.
 *
 * Không cần kiểm tra "món builtin" như bên diet-plan: ở đây bảng custom_foods
 * CHỈ chứa món tự thêm — 526 món gốc nằm trong code nên không có id để gọi tới.
 *
 * Ghi qua service-role (như POST /api/foods) để HLV trải nghiệm không bị RLS
 * chặn im lặng; đổi lại quyền sở hữu PHẢI tự kiểm ở đây thay vì dựa vào policy.
 */
export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  let profile
  try {
    profile = await requireStaff()
  } catch {
    return Response.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { id } = await params
  const db = createAdminClient()

  const { data: existing, error: findError } = await db
    .from('custom_foods')
    .select('id, created_by')
    .eq('id', id)
    .maybeSingle()

  if (findError) {
    return Response.json({ error: 'Không xoá được món ăn' }, { status: 500 })
  }
  if (!existing) {
    return Response.json({ error: 'Không tìm thấy món ăn' }, { status: 404 })
  }
  // Service-role bỏ qua RLS nên phải tự chặn: chỉ admin hoặc người tạo được xoá.
  if (profile.role !== 'admin' && existing.created_by !== profile.id) {
    return Response.json(
      { error: 'Bạn chỉ xoá được món do chính mình thêm' },
      { status: 403 },
    )
  }

  const { error } = await db.from('custom_foods').delete().eq('id', id)
  if (error) {
    return Response.json({ error: 'Không xoá được món ăn' }, { status: 500 })
  }

  return Response.json({ ok: true })
}
