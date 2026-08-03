'use client'

import { useState } from 'react'
import { cn, formatDate } from '@/lib/utils'
import { WeightChart } from './WeightChart'

export interface WeightEntry {
  id: string
  recorded_on: string
  weight_kg: number
  note: string | null
}

function todayISO() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function WeightTab({
  clientId,
  initialWeights,
  goalWeight,
}: {
  clientId: string
  initialWeights: WeightEntry[]
  goalWeight: number | null
}) {
  const [weights, setWeights] = useState<WeightEntry[]>(initialWeights)
  const [date, setDate] = useState(todayISO())
  const [kg, setKg] = useState('')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function refresh() {
    const res = await fetch(`/api/weights?clientId=${clientId}`)
    if (res.ok) {
      const { weights: w } = (await res.json()) as { weights: WeightEntry[] }
      setWeights(w)
    }
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault()
    if (saving) return
    setError(null)
    const w = parseFloat(kg)
    if (!date || isNaN(w)) { setError('Nhập ngày và số cân hợp lệ.'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/weights', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientId, recordedOn: date, weightKg: w, note }),
      })
      const data = (await res.json()) as { error?: string }
      if (!res.ok) { setError(data.error ?? 'Không lưu được'); return }
      setKg(''); setNote('')
      await refresh()
    } catch {
      setError('Lỗi kết nối, thử lại.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/weights/${id}`, { method: 'DELETE' })
    if (res.ok) setWeights(prev => prev.filter(w => w.id !== id))
  }

  // ── Thống kê ──────────────────────────────────────────────────────────────
  const sorted = [...weights].sort((a, b) => a.recorded_on.localeCompare(b.recorded_on))
  const first = sorted[0]
  const last = sorted[sorted.length - 1]
  const delta = first && last ? last.weight_kg - first.weight_kg : null
  const toGoal = last && goalWeight != null ? last.weight_kg - goalWeight : null

  const stat = (label: string, value: string, cls = 'text-ink') => (
    <div className="rounded-xl border border-ink/8 bg-white px-4 py-3">
      <p className="text-[10px] font-bold uppercase tracking-widest text-ink/35">{label}</p>
      <p className={cn('mt-0.5 font-mono text-xl font-bold tabular-nums', cls)}>{value}</p>
    </div>
  )

  return (
    <div className="space-y-5">
      {/* ── Form nhập ───────────────────────────────────────────────────────── */}
      <form onSubmit={handleAdd} className="rounded-xl border border-ink/10 bg-white p-5">
        <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-ink/35">Ghi nhận cân nặng</p>
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label className="dp-label">Ngày cân</label>
            <input type="date" value={date} max={todayISO()} onChange={e => setDate(e.target.value)} className="dp-input" />
          </div>
          <div className="w-28">
            <label className="dp-label">Cân nặng (kg)</label>
            <input type="number" step="0.1" min={20} max={400} value={kg}
              onChange={e => setKg(e.target.value)} placeholder="65.5" className="dp-input" />
          </div>
          <div className="min-w-[140px] flex-1">
            <label className="dp-label">Ghi chú <span className="font-normal text-ink/35">(tuỳ chọn)</span></label>
            <input type="text" value={note} onChange={e => setNote(e.target.value)}
              placeholder="Sáng, bụng đói..." className="dp-input" />
          </div>
          <button type="submit" disabled={saving}
            className="rounded-xl bg-ink px-5 py-2.5 text-sm font-bold text-paper transition-all hover:bg-ink/90 active:scale-[0.98] disabled:opacity-50">
            {saving ? 'Đang lưu...' : 'Lưu'}
          </button>
        </div>
        {error && <p className="mt-2 text-xs font-medium text-danger">{error}</p>}
        <p className="mt-2 text-[11px] text-ink/35">Nhập lại cùng một ngày sẽ ghi đè số cân của ngày đó.</p>
      </form>

      {/* ── Thống kê nhanh ──────────────────────────────────────────────────── */}
      {last && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stat('Hiện tại', `${last.weight_kg} kg`)}
          {stat('Ban đầu', first ? `${first.weight_kg} kg` : '—', 'text-ink/60')}
          {delta != null && stat(
            'Thay đổi',
            `${delta > 0 ? '+' : ''}${delta.toFixed(1)} kg`,
            delta < 0 ? 'text-herb' : delta > 0 ? 'text-danger' : 'text-ink/50',
          )}
          {goalWeight != null
            ? stat('Còn tới mục tiêu', toGoal != null ? `${Math.abs(toGoal).toFixed(1)} kg` : '—', 'text-slate')
            : stat('Mục tiêu', '—', 'text-ink/40')}
        </div>
      )}

      {/* ── Biểu đồ ─────────────────────────────────────────────────────────── */}
      <div className="rounded-xl border border-ink/8 bg-white p-5">
        <div className="mb-3 flex items-center justify-between">
          <p className="text-sm font-semibold text-ink">Tiến độ cân nặng</p>
          {goalWeight == null && (
            <span className="text-[11px] text-ink/35">Lưu thực đơn có mục tiêu để hiện đường đích</span>
          )}
        </div>
        <WeightChart data={sorted.map(w => ({ recorded_on: w.recorded_on, weight_kg: w.weight_kg }))} goalWeight={goalWeight} />
      </div>

      {/* ── Bảng lịch sử ────────────────────────────────────────────────────── */}
      {sorted.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-ink/8 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-ink/6 text-[10px] uppercase tracking-wide text-ink/35">
                <th className="px-5 py-2.5 text-left">Ngày</th>
                <th className="px-4 py-2.5 text-right">Cân nặng</th>
                <th className="px-4 py-2.5 text-right">Δ</th>
                <th className="px-4 py-2.5 text-left">Ghi chú</th>
                <th className="px-5 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-ink/5">
              {[...sorted].reverse().map((w, i, arr) => {
                const prev = arr[i + 1]
                const d = prev ? w.weight_kg - prev.weight_kg : null
                return (
                  <tr key={w.id} className="hover:bg-ink/2">
                    <td className="px-5 py-2.5 font-mono text-ink/70">{formatDate(w.recorded_on)}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-ink">{w.weight_kg} kg</td>
                    <td className="px-4 py-2.5 text-right">
                      {d == null ? <span className="text-ink/20">—</span>
                        : <span className={cn('font-mono text-xs tabular-nums', d < 0 ? 'text-herb' : d > 0 ? 'text-danger' : 'text-ink/40')}>
                            {d > 0 ? '+' : ''}{d.toFixed(1)}
                          </span>}
                    </td>
                    <td className="px-4 py-2.5 text-ink/50">{w.note ?? ''}</td>
                    <td className="px-5 py-2.5 text-right">
                      <button onClick={() => handleDelete(w.id)}
                        className="text-xs font-medium text-ink/35 hover:text-danger transition-colors" aria-label="Xoá">
                        Xoá
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
