import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import { AthleteDetailTabs } from './_components/AthleteDetailTabs'
import { NutritionDesignerButton } from './_components/NutritionDesignerButton'
import { ProfileActions, type BlockOption } from './_components/ProfileActions'
import { computeWeeklyVolumes } from '@/lib/volumeLoad'
import type { WeeklyVolumePoint } from '@/lib/volumeLoad'
import type { Profile, PhaseExercise, Exercise } from '@/types'
import type { SharePlan } from '@/lib/nutrition/share'
import type { WeightEntry } from './_components/WeightTab'

export const dynamic = 'force-dynamic'

export interface NutritionPlanSummary {
  id: string
  title: string | null
  share_token: string | null
  data: SharePlan
  created_at: string
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: 'Tiến độ học viên' }
}

export default async function AthleteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()

  // ── Athlete profile ────────────────────────────────────────────────────────
  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  if (!profile || profile.role !== 'user') notFound()

  // ── Active user_program with block + phase ─────────────────────────────────
  const { data: userProgram } = await supabase
    .from('user_programs')
    .select(`
      id, start_date, phase_start_date, status, notes, current_phase_id,
      block:training_blocks(id, name, description, total_mesocycles),
      current_phase:phases(
        id, name, phase_order, phase_type, duration_weeks,
        frequency_per_week, rep_ranges, target_set_reduction_factor,
        includes_deload, max_rir, max_weight_percent
      )
    `)
    .eq('user_id', id)
    .eq('status', 'active')
    .maybeSingle()

  // ── Phase exercises ────────────────────────────────────────────────────────
  let phaseExercises: PhaseExercise[] = []
  if (userProgram?.current_phase_id) {
    const { data } = await supabase
      .from('phase_exercises')
      .select('*, exercise:exercises(*)')
      .eq('phase_id', userProgram.current_phase_id)
    // Per-week (migration 011): show the BASE program here; week-specific
    // override rows are excluded from this coaching overview.
    phaseExercises = ((data ?? []) as PhaseExercise[])
      .filter(pe => (pe.week_number ?? null) === null)
  }

  // ── Recent sessions with all logged sets ──────────────────────────────────
  // Limit 40 sessions × ~25 sets = ~1 000 rows — manageable for a coaching view
  const { data: rawSessions } = await supabase
    .from('workout_sessions')
    .select(`
      id, session_date, status, overall_rir,
      next_week_suggestion, survey_performance, survey_rir_feel, survey_recovery,
      sets:workout_sets(
        id, set_number, actual_reps, weight_kg, rir, rpe, is_warmup, estimated_1rm,
        exercise:exercises(id, name, type)
      )
    `)
    .eq('user_id', id)
    .order('session_date', { ascending: false })
    .limit(40)

  const sessions = rawSessions ?? []

  // ── Nutrition plans saved for this athlete (Dinh dưỡng tab) ─────────────────
  const { data: rawNutritionPlans } = await supabase
    .from('nutrition_plans')
    .select('id, title, share_token, data, created_at')
    .eq('profile_id', id)
    .order('created_at', { ascending: false })

  const nutritionPlans = (rawNutritionPlans ?? []) as NutritionPlanSummary[]

  // ── Body-weight log + goal weight (Cân nặng tab) ────────────────────────────
  const { data: rawWeights } = await supabase
    .from('body_weights')
    .select('id, recorded_on, weight_kg, note')
    .eq('profile_id', id)
    .order('recorded_on', { ascending: true })

  const bodyWeights = (rawWeights ?? []) as WeightEntry[]
  // Đường mục tiêu lấy từ thực đơn mới nhất có targetWeight (đã sắp xếp desc).
  const goalWeight =
    nutritionPlans.find(p => p.data?.client?.targetWeight != null)?.data.client.targetWeight ?? null

  // ── Weekly volume data (server-computed, passed to the Tiến độ tab) ──────────
  const weeklyVolumeData: WeeklyVolumePoint[] = computeWeeklyVolumes(
    sessions.map(s => ({
      session_date: s.session_date,
      status:       s.status,
      sets: (s.sets ?? []).map((set: {
        actual_reps: number | null
        weight_kg:   number | null
        is_warmup:   boolean
      }) => ({
        actual_reps: set.actual_reps,
        weight_kg:   set.weight_kg,
        is_warmup:   set.is_warmup,
      })),
    })),
  )

  // ── Khối tập luyện có sẵn (đổ vào hộp thoại "Giao giáo án") ────────────────
  const { data: rawBlocks } = await supabase
    .from('training_blocks')
    .select('id, name')
    .order('name')

  const blocks = (rawBlocks ?? []) as BlockOption[]

  // Tên khối đang theo — Supabase trả quan hệ lồng dạng object hoặc mảng 1 phần tử.
  const rawBlock = userProgram?.block as { name: string } | { name: string }[] | null | undefined
  const currentProgramName = Array.isArray(rawBlock)
    ? rawBlock[0]?.name ?? null
    : rawBlock?.name ?? null

  return (
    <div className="space-y-6">
      {/* ── Breadcrumb ──────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-2 text-sm text-ink/40">
        <Link href="/admin/profiles" className="hover:text-ink transition-colors">
          Hồ sơ Học viên
        </Link>
        <span>/</span>
        <span className="text-ink font-medium">
          {(profile as Profile).full_name ?? (profile as Profile).email}
        </span>
      </div>

      {/* ── Page header ────────────────────────────────────────────────────── */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="h-12 w-12 rounded-full bg-ink/8 flex items-center justify-center text-lg font-bold text-ink shrink-0">
            {((profile as Profile).full_name ?? (profile as Profile).email)[0]?.toUpperCase()}
          </div>
          <div>
            <h1 className="text-xl font-bold text-ink">
              {(profile as Profile).full_name ?? '—'}
            </h1>
            <p className="text-sm text-ink/45">{(profile as Profile).email}</p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <ProfileActions
            clientId={id}
            clientName={(profile as Profile).full_name ?? (profile as Profile).email}
            blocks={blocks}
            currentProgramName={currentProgramName}
          />
          <NutritionDesignerButton
            clientId={id}
            clientName={(profile as Profile).full_name ?? (profile as Profile).email}
            className="rounded-lg border border-amber/40 bg-amber/8 px-3 py-1.5 text-xs font-semibold text-amber hover:bg-amber/15 transition-colors"
          >
            + Thiết kế thực đơn
          </NutritionDesignerButton>
          <Link
            href="/admin/profiles"
            className="rounded-lg border border-ink/15 px-3 py-1.5 text-xs font-medium text-ink/50 hover:text-ink hover:border-ink/30 transition-colors"
          >
            ← Quay lại
          </Link>
        </div>
      </div>

      {/* ── Tabbed detail view ─────────────────────────────────────────────── */}
      <AthleteDetailTabs
        userProgram={userProgram as never}
        phaseExercises={phaseExercises}
        sessions={sessions as never}
        weeklyVolumeData={weeklyVolumeData}
        nutritionPlans={nutritionPlans}
        bodyWeights={bodyWeights}
        goalWeight={goalWeight}
        clientId={id}
        clientName={(profile as Profile).full_name ?? (profile as Profile).email}
      />
    </div>
  )
}
