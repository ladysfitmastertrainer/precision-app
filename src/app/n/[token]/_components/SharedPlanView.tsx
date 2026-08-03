'use client'

import { useState } from 'react'
import type { SharePlan, SlimMeal } from '@/lib/nutrition/share'
import { getCookingTip } from '@/lib/nutrition/cooking-tips'

const GOAL_LABEL: Record<string, string> = {
  lose: 'Giảm cân', gain: 'Tăng cân', maintain: 'Duy trì',
}

function sumMeals(meals: SlimMeal[]) {
  return meals.reduce(
    (a, m) => ({ cal: a.cal + m.calories, p: a.p + m.protein, f: a.f + m.fat, c: a.c + m.carbs }),
    { cal: 0, p: 0, f: 0, c: 0 },
  )
}

/** 4 ô macro — số JetBrains Mono, nhãn eyebrow. Giữ 90/5/5: số là ink, label ink/40. */
function MacroTiles({
  items,
  size = 'lg',
}: {
  items: { label: string; value: number | string; unit?: string }[]
  size?: 'lg' | 'sm'
}) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {items.map(it => (
        <div key={it.label} className="text-center rounded-xl border border-ink/8 bg-white py-2.5">
          <p className="text-[10px] font-bold uppercase tracking-widest text-ink/40">{it.label}</p>
          <p className={`mt-0.5 font-mono font-bold text-ink tabular-nums ${size === 'lg' ? 'text-lg' : 'text-base'}`}>
            {it.value}
            {it.unit && <span className="ml-0.5 text-xs font-semibold text-ink/50">{it.unit}</span>}
          </p>
        </div>
      ))}
    </div>
  )
}

export default function SharedPlanView({ plan }: { plan: SharePlan }) {
  const [activeDay, setActiveDay] = useState(0)
  const { client, days } = plan
  const day = days[Math.min(activeDay, days.length - 1)]
  const allMeals = [...day.aiMeals, ...day.manualFoods]

  return (
    <div className="min-h-dvh bg-paper">
      {/* ── Header ── */}
      <div className="border-b border-ink/10 bg-white">
        <div className="mx-auto max-w-2xl px-5 py-6">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber">Precision · Dinh dưỡng</p>
          <h1 className="mt-1 font-serif text-2xl font-bold text-ink">
            Thực đơn của <span className="text-ink">{client.name}</span>
          </h1>
        </div>
      </div>

      <div className="mx-auto max-w-2xl space-y-5 px-4 py-6">
        {/* ── Thông tin & mục tiêu ── */}
        <div className="rounded-2xl border border-ink/10 bg-white p-4">
          <div className="mb-4 flex flex-wrap gap-x-6 gap-y-3">
            {[
              { label: 'Mục tiêu', value: GOAL_LABEL[client.weightGoal] ?? client.weightGoal },
              { label: 'Thông số', value: `${client.gender === 'male' ? 'Nam' : 'Nữ'} · ${client.age}t · ${client.height}cm · ${client.weight}kg` },
              { label: 'Ngày tạo', value: client.date },
            ].map(it => (
              <div key={it.label}>
                <p className="mb-0.5 text-[10px] font-bold uppercase tracking-widest text-ink/40">{it.label}</p>
                <p className="text-sm font-semibold text-ink">{it.value}</p>
              </div>
            ))}
          </div>
          <MacroTiles
            items={[
              { label: 'Calo', value: client.der.toLocaleString('vi-VN'), unit: 'kcal' },
              { label: 'Đạm', value: client.protein, unit: 'g' },
              { label: 'Béo', value: client.fat, unit: 'g' },
              { label: 'Tinh bột', value: client.carbs, unit: 'g' },
            ]}
          />
        </div>

        {/* ── Chọn ngày ── */}
        {days.length > 1 && (
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
            {days.map((d, i) => {
              const active = i === activeDay
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => setActiveDay(i)}
                  className={`rounded-xl py-2.5 text-sm font-bold transition-all active:scale-[0.97] ${
                    active
                      ? 'bg-ink text-paper'
                      : 'border border-ink/15 bg-white text-ink/60 hover:text-ink'
                  }`}
                >
                  {d.label}
                </button>
              )
            })}
          </div>
        )}

        {/* ── Thực đơn ngày đang chọn ── */}
        <div className="space-y-3">
          <span className="inline-block rounded-full bg-ink px-3.5 py-1.5 text-sm font-bold text-paper">
            📅 {day.label}
          </span>

          {allMeals.length === 0 && (
            <p className="text-sm text-ink/50">Ngày này chưa có thực đơn.</p>
          )}

          {/* AI / từng bữa */}
          {day.aiMeals.map((meal, i) => {
            const tip = getCookingTip(meal.name)
            return (
              <div key={`ai-${i}`} className="overflow-hidden rounded-xl border border-ink/10 bg-white">
                <div className="flex items-center justify-between border-b border-ink/6 bg-ink/2 px-4 py-2">
                  <span className="text-sm font-bold text-amber">{meal.mealName ?? `Bữa ${i + 1}`}</span>
                  <span className="font-mono text-sm font-bold text-ink tabular-nums">{meal.calories} kcal</span>
                </div>
                <div className="flex items-start justify-between gap-3 px-4 py-3">
                  <p className="flex-1 text-sm leading-relaxed text-ink">{meal.name}</p>
                  <p className="shrink-0 text-right font-mono text-xs leading-relaxed text-ink/45 tabular-nums">
                    Đ {Math.round(meal.protein)}g<br />B {Math.round(meal.fat)}g<br />T {Math.round(meal.carbs)}g
                  </p>
                </div>
                {tip && (
                  <div className="flex items-start gap-2 border-t border-dashed border-ink/12 bg-ink/[0.015] px-4 py-2.5">
                    <span className="text-sm leading-snug" aria-hidden="true">👨‍🍳</span>
                    <p className="text-xs leading-snug text-ink/55">
                      <span className="font-bold text-amber">Gợi ý chế biến: </span>{tip}
                    </p>
                  </div>
                )}
              </div>
            )
          })}

          {/* Món tự nhập */}
          {day.manualFoods.map((food, i) => (
            <div key={`m-${i}`} className="rounded-xl border border-ink/10 bg-white px-4 py-3">
              <div className="flex items-start justify-between gap-3">
                <p className="flex-1 text-sm font-semibold leading-snug text-ink">{food.name}</p>
                <span className="font-mono text-sm font-bold text-ink tabular-nums">{food.calories} kcal</span>
              </div>
              <p className="mt-1 font-mono text-xs text-ink/45 tabular-nums">
                Đ {Math.round(food.protein)}g · B {Math.round(food.fat)}g · T {Math.round(food.carbs)}g
              </p>
            </div>
          ))}

          {/* Tổng cả ngày */}
          {allMeals.length > 0 && (() => {
            const t = sumMeals(allMeals)
            return (
              <div className="rounded-xl border border-herb/20 bg-herb/4 p-4">
                <p className="mb-3 text-[10px] font-bold uppercase tracking-widest text-herb">Tổng cả ngày</p>
                <MacroTiles
                  size="sm"
                  items={[
                    { label: 'Calo', value: Math.round(t.cal) },
                    { label: 'Đạm', value: Math.round(t.p) },
                    { label: 'Béo', value: Math.round(t.f) },
                    { label: 'Tinh bột', value: Math.round(t.c) },
                  ]}
                />
              </div>
            )
          })()}
        </div>

        {/* ── Footer ── */}
        <div className="border-t border-ink/8 pb-8 pt-4 text-center">
          <p className="font-serif text-[11px] italic text-ink/35">
            Được tạo bởi Precision · Hệ thống thiết kế dinh dưỡng &amp; tập luyện
          </p>
        </div>
      </div>
    </div>
  )
}
