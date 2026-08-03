'use client'

/**
 * WeightChart — pure-SVG line chart cho tiến độ cân nặng (kg) của học viên.
 * Zero chart deps, theo đúng phong cách WeeklyVolumeChart (amber line, ink axes,
 * herb dashed cho đường mục tiêu lấy từ thực đơn đã lưu).
 */

import { cn, formatDate } from '@/lib/utils'

export interface WeightPoint {
  recorded_on: string   // YYYY-MM-DD
  weight_kg: number
}

const VB_W = 760
const VB_H = 240
const PAD = { l: 48, t: 24, r: 20, b: 44 } as const
const INNER_W = VB_W - PAD.l - PAD.r
const INNER_H = VB_H - PAD.t - PAD.b
const GRID = 4
const DOT_R = 5

interface Props {
  data: WeightPoint[]
  goalWeight?: number | null
  className?: string
}

export function WeightChart({ data, goalWeight = null, className }: Props) {
  if (data.length === 0) {
    return (
      <div className={cn('flex flex-col items-center justify-center gap-2 rounded-xl border border-ink/8 bg-ink/2 py-12', className)}>
        <span className="text-2xl opacity-30">⚖️</span>
        <p className="text-sm text-ink/35">Chưa có số cân nặng nào.</p>
        <p className="text-xs text-ink/25">Nhập lần cân đầu tiên để bắt đầu vẽ biểu đồ.</p>
      </div>
    )
  }

  // ── Y-scale: bám quanh dữ liệu (không bắt đầu từ 0) + gồm cả mục tiêu ──────────
  const weights = data.map(d => d.weight_kg)
  const all = goalWeight != null ? [...weights, goalWeight] : weights
  let lo = Math.min(...all)
  let hi = Math.max(...all)
  if (hi - lo < 4) { const mid = (hi + lo) / 2; lo = mid - 2; hi = mid + 2 }
  lo = Math.floor(lo - 1)
  hi = Math.ceil(hi + 1)
  const span = hi - lo

  const xAt = (i: number) =>
    PAD.l + (data.length === 1 ? INNER_W / 2 : (i / (data.length - 1)) * INNER_W)
  const yAt = (w: number) => PAD.t + INNER_H - ((w - lo) / span) * INNER_H
  const bottomY = PAD.t + INNER_H

  const pts = data.map((d, i) => ({ x: xAt(i), y: yAt(d.weight_kg), d }))
  const lineCmd = pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')
  const areaCmd = `${lineCmd} L ${pts[pts.length - 1].x.toFixed(1)} ${bottomY} L ${pts[0].x.toFixed(1)} ${bottomY} Z`

  const goalY = goalWeight != null && goalWeight >= lo && goalWeight <= hi ? yAt(goalWeight) : null

  // Chỉ hiện nhãn ngày ở đầu / cuối / giữa để khỏi chật khi nhiều điểm.
  const labelIdx = new Set([0, data.length - 1, Math.floor((data.length - 1) / 2)])

  return (
    <div className={cn('w-full overflow-x-auto', className)}>
      <svg viewBox={`0 0 ${VB_W} ${VB_H}`} role="img" aria-label="Biểu đồ cân nặng theo thời gian"
        className="w-full" style={{ minWidth: 340, display: 'block' }}>
        <defs>
          <linearGradient id="wAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#B5651E" stopOpacity={0.16} />
            <stop offset="80%" stopColor="#B5651E" stopOpacity={0.03} />
            <stop offset="100%" stopColor="#B5651E" stopOpacity={0} />
          </linearGradient>
        </defs>

        {/* Grid + Y labels */}
        {Array.from({ length: GRID + 1 }, (_, j) => {
          const w = lo + (j / GRID) * span
          const cy = yAt(w)
          return (
            <g key={j}>
              <line x1={PAD.l} y1={cy} x2={PAD.l + INNER_W} y2={cy}
                stroke="#14110E" strokeOpacity={j === 0 ? 0.15 : 0.06}
                strokeWidth={j === 0 ? 1 : 0.5} strokeDasharray={j === 0 ? undefined : '3 4'} />
              <text x={PAD.l - 8} y={cy + 4} textAnchor="end" fontSize={10}
                fontFamily="'JetBrains Mono', monospace" fill="#14110E" fillOpacity={0.35}>
                {w.toFixed(0)}
              </text>
            </g>
          )
        })}

        {/* Goal line (herb dashed) */}
        {goalY != null && (
          <g>
            <line x1={PAD.l} y1={goalY} x2={PAD.l + INNER_W} y2={goalY}
              stroke="#5C6E48" strokeWidth={1.5} strokeDasharray="6 4" strokeOpacity={0.85} />
            <text x={PAD.l + INNER_W} y={goalY - 5} textAnchor="end" fontSize={10}
              fontFamily="'JetBrains Mono', monospace" fill="#5C6E48">
              Mục tiêu {goalWeight!.toFixed(1)}kg
            </text>
          </g>
        )}

        {/* Area + line */}
        <path d={areaCmd} fill="url(#wAreaGrad)" />
        {pts.length > 1 && (
          <path d={lineCmd} fill="none" stroke="#B5651E" strokeWidth={2.5}
            strokeLinecap="round" strokeLinejoin="round" />
        )}

        {/* Points + labels */}
        {pts.map((p, i) => (
          <g key={i}>
            <title>{`${formatDate(p.d.recorded_on)}: ${p.d.weight_kg}kg`}</title>
            <circle cx={p.x} cy={p.y} r={DOT_R + 2} fill="#F6F2EA" stroke="#B5651E" strokeWidth={2} />
            <circle cx={p.x} cy={p.y} r={DOT_R - 2} fill="#B5651E" />
            <text x={p.x} y={Math.max(PAD.t + 2, p.y - 10)} textAnchor="middle" fontSize={9}
              fontFamily="'JetBrains Mono', monospace" fill="#B5651E" fillOpacity={0.85}>
              {p.d.weight_kg}
            </text>
            {labelIdx.has(i) && (
              <text x={p.x} y={bottomY + 16} textAnchor="middle" fontSize={9.5}
                fontFamily="'Be Vietnam Pro', system-ui, sans-serif" fill="#14110E" fillOpacity={0.45}>
                {new Date(p.d.recorded_on).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })}
              </text>
            )}
          </g>
        ))}

        <line x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={bottomY + 4} stroke="#14110E" strokeOpacity={0.15} />
        <text x={PAD.l - 8} y={PAD.t - 8} textAnchor="end" fontSize={9}
          fontFamily="'JetBrains Mono', monospace" fill="#14110E" fillOpacity={0.25}>kg</text>
      </svg>
    </div>
  )
}
