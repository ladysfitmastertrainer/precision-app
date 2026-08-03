import type { Metadata } from 'next'
import { createAdminClient } from '@/lib/supabase/server'
import type { SharePlan } from '@/lib/nutrition/share'
import SharedPlanView from './_components/SharedPlanView'

export const dynamic = 'force-dynamic'

// Đọc bằng service-role (bỏ qua RLS) — khách xem KHÔNG cần đăng nhập.
async function getPlan(token: string): Promise<SharePlan | null> {
  const db = createAdminClient()
  const { data } = await db
    .from('nutrition_plans')
    .select('data')
    .eq('share_token', token)
    .maybeSingle()
  return (data?.data as SharePlan | undefined) ?? null
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>
}): Promise<Metadata> {
  const { token } = await params
  const plan = await getPlan(token)
  const title = plan ? `Thực đơn của ${plan.client.name}` : 'Thực đơn không tồn tại'
  return { title, description: 'Thực đơn dinh dưỡng cá nhân hoá' }
}

export default async function SharedNutritionPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const plan = await getPlan(token)

  if (!plan) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-paper px-6">
        <div className="max-w-sm text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-danger/8">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" className="text-danger" strokeWidth="2">
              <circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <h1 className="mb-1.5 font-serif text-lg font-bold text-ink">Không tìm thấy thực đơn</h1>
          <p className="text-sm text-ink/55">
            Link có thể đã hết hạn hoặc sai. Vui lòng nhờ huấn luyện viên gửi lại đường link mới.
          </p>
        </div>
      </div>
    )
  }

  return <SharedPlanView plan={plan} />
}
