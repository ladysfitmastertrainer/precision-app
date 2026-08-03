import { createClient } from '@/lib/supabase/server'
import type { Profile } from '@/types'
import type { SharePlan } from '@/lib/nutrition/share'
import { ProfilesBrowser } from './_components/ProfilesBrowser'

export const metadata = { title: 'Hồ sơ Học viên' }
export const dynamic = 'force-dynamic'

export interface ProfileCard {
  id: string
  full_name: string | null
  email: string
  created_at: string
  startDate: string | null      // ngày bắt đầu tập (chương trình active) hoặc ngày tạo
  programName: string | null    // chương trình đang theo
  currentWeight: number | null
  startWeight: number | null
  goalWeight: number | null
  nutritionCount: number
}

export default async function ProfilesPage() {
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  const { data: me } = user
    ? await supabase.from('profiles').select('id, role').eq('id', user.id).single()
    : { data: null }
  const isAdmin = me?.role === 'admin'

  // Admin thấy mọi học viên; HLV chỉ thấy học viên mình tạo.
  let usersQuery = supabase
    .from('profiles')
    .select('id, full_name, email, created_at')
    .eq('role', 'user')
    .order('created_at', { ascending: false })
  if (!isAdmin && me) usersQuery = usersQuery.eq('created_by', me.id)

  const { data: usersRaw } = await usersQuery
  const students = (usersRaw ?? []) as Pick<Profile, 'id' | 'full_name' | 'email' | 'created_at'>[]
  const ids = students.map(s => s.id)

  // ── Enrich: chương trình active + cân nặng + thực đơn (batched) ──────────────
  const programByUser = new Map<string, { startDate: string | null; programName: string | null }>()
  const weightsByUser = new Map<string, { first: number | null; last: number | null }>()
  const goalByUser = new Map<string, number | null>()
  const nutritionCountByUser = new Map<string, number>()

  if (ids.length > 0) {
    const [{ data: programs }, { data: weights }, { data: plans }] = await Promise.all([
      supabase
        .from('user_programs')
        .select('user_id, start_date, block:training_blocks(name)')
        .in('user_id', ids)
        .eq('status', 'active'),
      supabase
        .from('body_weights')
        .select('profile_id, weight_kg, recorded_on')
        .in('profile_id', ids)
        .order('recorded_on', { ascending: true }),
      supabase
        .from('nutrition_plans')
        .select('profile_id, data, created_at')
        .in('profile_id', ids)
        .order('created_at', { ascending: false }),
    ])

    for (const p of programs ?? []) {
      const block = p.block as { name: string } | { name: string }[] | null
      const name = Array.isArray(block) ? block[0]?.name ?? null : block?.name ?? null
      programByUser.set(p.user_id, { startDate: p.start_date ?? null, programName: name })
    }
    // weights sắp tăng dần → first = sớm nhất, last = mới nhất
    for (const w of weights ?? []) {
      const cur = weightsByUser.get(w.profile_id)
      if (!cur) weightsByUser.set(w.profile_id, { first: w.weight_kg, last: w.weight_kg })
      else cur.last = w.weight_kg
    }
    // plans desc → bản đầu tiên có targetWeight là mới nhất
    for (const pl of plans ?? []) {
      nutritionCountByUser.set(pl.profile_id, (nutritionCountByUser.get(pl.profile_id) ?? 0) + 1)
      if (!goalByUser.has(pl.profile_id)) {
        const t = (pl.data as SharePlan)?.client?.targetWeight
        if (t != null) goalByUser.set(pl.profile_id, t)
      }
    }
  }

  const cards: ProfileCard[] = students.map(s => {
    const prog = programByUser.get(s.id)
    const wt = weightsByUser.get(s.id)
    return {
      id: s.id,
      full_name: s.full_name,
      email: s.email,
      created_at: s.created_at,
      startDate: prog?.startDate ?? null,
      programName: prog?.programName ?? null,
      currentWeight: wt?.last ?? null,
      startWeight: wt?.first ?? null,
      goalWeight: goalByUser.get(s.id) ?? null,
      nutritionCount: nutritionCountByUser.get(s.id) ?? 0,
    }
  })

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-amber mb-1">Quản trị</p>
        <h1 className="text-2xl font-bold text-ink">Hồ sơ Học viên</h1>
        <p className="mt-1 text-sm text-ink/50">
          Thêm, sửa, xoá học viên và mở hồ sơ tổng hợp: chương trình tập, dinh dưỡng,
          tiến độ cân nặng &amp; ngày bắt đầu tập.
        </p>
      </div>

      <ProfilesBrowser cards={cards} />
    </div>
  )
}
