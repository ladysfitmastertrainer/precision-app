'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { cn, formatDate } from '@/lib/utils'
import type { ProfileCard } from '../page'

export function ProfilesBrowser({ cards }: { cards: ProfileCard[] }) {
  const [q, setQ] = useState('')

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return cards
    return cards.filter(c =>
      (c.full_name ?? '').toLowerCase().includes(s) || c.email.toLowerCase().includes(s),
    )
  }, [q, cards])

  return (
    <div className="space-y-4">
      {/* Tìm kiếm */}
      <div className="flex items-center justify-between gap-3">
        <input
          type="text"
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Tìm theo tên hoặc email..."
          className="dp-input max-w-xs"
        />
        <span className="shrink-0 text-xs text-ink/40 font-mono tabular-nums">
          {filtered.length}/{cards.length} hồ sơ
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-ink/8 bg-white px-5 py-12 text-center">
          <p className="text-sm text-ink/40">
            {cards.length === 0 ? 'Chưa có học viên nào.' : 'Không tìm thấy hồ sơ phù hợp.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map(c => (
            <ProfileTile key={c.id} c={c} />
          ))}
        </div>
      )}
    </div>
  )
}

function ProfileTile({ c }: { c: ProfileCard }) {
  const name = c.full_name ?? c.email
  const delta =
    c.currentWeight != null && c.startWeight != null ? c.currentWeight - c.startWeight : null
  const toGoal =
    c.currentWeight != null && c.goalWeight != null ? c.currentWeight - c.goalWeight : null

  return (
    <Link
      href={`/admin/users/${c.id}`}
      className="block rounded-xl border border-ink/8 bg-white p-5 transition-all hover:border-ink/20 hover:shadow-sm group"
    >
      {/* Header */}
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink/8 text-base font-bold text-ink">
          {name[0]?.toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink group-hover:text-amber transition-colors">{name}</p>
          <p className="truncate text-xs text-ink/40">{c.email}</p>
        </div>
      </div>

      {/* Meta */}
      <dl className="mt-4 space-y-1.5 border-t border-ink/6 pt-3 text-sm">
        <Row label="Bắt đầu tập" value={formatDate(c.startDate ?? c.created_at)} />
        <Row
          label="Chương trình"
          value={c.programName ?? <span className="text-ink/30">Chưa giao</span>}
        />
        <Row
          label="Cân nặng"
          value={
            c.currentWeight != null ? (
              <span className="font-mono tabular-nums">
                {c.currentWeight} kg
                {delta != null && delta !== 0 && (
                  <span className={cn('ml-1.5 text-xs', delta < 0 ? 'text-herb' : 'text-danger')}>
                    {delta > 0 ? '+' : ''}{delta.toFixed(1)}
                  </span>
                )}
              </span>
            ) : (
              <span className="text-ink/30">Chưa có</span>
            )
          }
        />
        {c.goalWeight != null && (
          <Row
            label="Mục tiêu"
            value={
              <span className="font-mono tabular-nums text-slate">
                {c.goalWeight} kg
                {toGoal != null && (
                  <span className="ml-1.5 text-xs text-ink/45">còn {Math.abs(toGoal).toFixed(1)}</span>
                )}
              </span>
            }
          />
        )}
      </dl>

      {/* Footer badges */}
      <div className="mt-3 flex items-center gap-2">
        {c.nutritionCount > 0 && (
          <span className="rounded-full border border-amber/25 bg-amber/8 px-2 py-0.5 text-[10px] font-semibold text-amber">
            {c.nutritionCount} thực đơn
          </span>
        )}
        <span className="ml-auto text-xs font-medium text-ink/35 group-hover:text-amber transition-colors">
          Mở hồ sơ →
        </span>
      </div>
    </Link>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-[11px] uppercase tracking-wide text-ink/35">{label}</dt>
      <dd className="text-right font-medium text-ink/80">{value}</dd>
    </div>
  )
}
