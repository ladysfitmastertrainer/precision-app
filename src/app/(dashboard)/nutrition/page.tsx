import { redirect } from 'next/navigation'
import { getProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import DietForm from './_components/DietForm'

export const metadata = { title: 'Thiết kế dinh dưỡng' }

export default async function NutritionPage({
  searchParams,
}: {
  searchParams: Promise<{ clientId?: string }>
}) {
  // Chỉ HLV/Quản trị (và Trải nghiệm còn hiệu lực) mới được vào trình thiết kế.
  const profile = await getProfile()
  if (!profile) redirect('/login')
  if (profile.role !== 'admin' && profile.role !== 'coach' && profile.role !== 'trial') {
    redirect('/dashboard')
  }

  // Mở từ hồ sơ học viên → điền sẵn tên & gắn thực đơn vào học viên đó.
  const { clientId } = await searchParams
  let clientName = ''
  if (clientId) {
    const supabase = await createClient()
    const { data } = await supabase
      .from('profiles')
      .select('full_name, email')
      .eq('id', clientId)
      .maybeSingle()
    clientName = data?.full_name ?? data?.email ?? ''
  }

  return <DietForm clientId={clientId ?? null} clientName={clientName} />
}
