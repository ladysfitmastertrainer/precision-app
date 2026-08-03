'use client'

import { cn } from '@/lib/utils'
import { computeInSetLoadAdvice, type InSetLoadStatus } from '@/lib/autoregulation'
import type { PhaseExercise } from '@/types'

// ─── Props ────────────────────────────────────────────────────────────────────

interface LoadAutoregAdviceProps {
  /** The exercises currently shown for the active day/week. */
  rows: PhaseExercise[]
  /** Resolve the logged cell (kg/reps as raw strings) for an exercise + set number (1-based). */
  cellOf: (exerciseId: string, setNum: number) => { kg: string; reps: string }
}

// ─── Per-status visual language ────────────────────────────────────────────────
// in_range = herb (giữ nguyên), above = sky (tăng tải), below = amber (lùi tải).

const STATUS_STYLE: Record<InSetLoadStatus, { box: string; chip: string; arrow: string }> = {
  in_range: { box: 'border-herb/25 bg-herb/5',     chip: 'text-herb border-herb/30',         arrow: '=' },
  above:    { box: 'border-sky-400/30 bg-sky-400/5', chip: 'text-sky-600 border-sky-400/30', arrow: '↑' },
  below:    { box: 'border-amber/30 bg-amber/6',    chip: 'text-amber border-amber/35',       arrow: '↓' },
}

/**
 * In-session load autoregulation (Eric Helms / RP).
 *
 * Reads the FIRST working set of each visible exercise and tells the athlete what
 * load to use for the remaining sets: hold if reps landed in range, add ~4%/rep
 * when over, drop ~4%/rep when under. Renders nothing until at least one exercise
 * has a complete set-1 (kg + reps). AMRAP and %1RM-prescribed exercises are
 * skipped — their load is intentionally fixed or taken to failure.
 */
export function LoadAutoregAdvice({ rows, cellOf }: LoadAutoregAdviceProps) {
  const items = rows.flatMap(pe => {
    if (pe.is_amrap || pe.target_percentage_1rm != null) return []
    if (pe.target_rep_min == null || pe.target_rep_max == null) return []

    const set1 = cellOf(pe.exercise_id, 1)
    const kg   = set1.kg   ? parseFloat(set1.kg)    : NaN
    const reps = set1.reps ? parseInt(set1.reps, 10) : NaN

    const advice = computeInSetLoadAdvice({
      set1WeightKg: kg,
      set1Reps:     reps,
      repMin:       pe.target_rep_min,
      repMax:       pe.target_rep_max,
    })
    if (!advice) return []

    return [{ pe, advice }]
  })

  if (items.length === 0) return null

  return (
    <div className="rounded-2xl border border-ink/10 bg-white overflow-hidden">
      <div className="px-4 pt-4 pb-3 border-b border-ink/6">
        <h3 className="text-sm font-bold text-ink flex items-center gap-1.5">
          🎯 Tự điều chỉnh tải (Autoregulation)
        </h3>
        <p className="text-[11px] text-ink/40 mt-0.5">
          Dựa trên hiệp 1 — gợi ý mức tạ cho các hiệp còn lại
        </p>
      </div>

      <div className="p-4 space-y-2.5">
        {items.map(({ pe, advice }) => {
          const style = STATUS_STYLE[advice.status]
          return (
            <div
              key={pe.id}
              className={cn('rounded-xl border px-3.5 py-3 flex items-start gap-3', style.box)}
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-ink leading-tight">
                  {pe.exercise?.name ?? 'Bài tập'}
                </p>
                <p className="text-[11px] text-ink/60 mt-1 leading-relaxed">{advice.message}</p>
              </div>
              {advice.suggestedWeightKg != null && (
                <span
                  className={cn(
                    'shrink-0 inline-flex items-center gap-1 rounded-lg border bg-white px-2 py-1 font-mono text-xs font-bold tabular-nums',
                    style.chip,
                  )}
                >
                  <span aria-hidden>{style.arrow}</span>
                  {advice.suggestedWeightKg} kg
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
