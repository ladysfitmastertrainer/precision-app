'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import DietForm from '@/app/(dashboard)/nutrition/_components/DietForm'
import type { NutritionPlanSummary } from '../page'

/**
 * Nút mở trình "Thiết kế thực đơn" dưới dạng modal (thay cho việc điều hướng sang
 * trang /nutrition). Dùng trong hồ sơ học viên — gắn sẵn clientId/clientName.
 * Khi đóng modal sẽ router.refresh() để danh sách thực đơn / mục tiêu cập nhật.
 */
export function NutritionDesignerButton({
  clientId,
  clientName,
  plan = null,
  className,
  children,
}: {
  clientId: string
  clientName: string
  /** Truyền vào để mở ở chế độ SỬA thực đơn đã lưu. */
  plan?: NutritionPlanSummary | null
  className?: string
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const router = useRouter()

  // Khoá scroll nền + đóng bằng Esc khi modal mở.
  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  function close() {
    setOpen(false)
    router.refresh()
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        {children}
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-ink/50 px-3 py-6 backdrop-blur-[1px]"
          onClick={e => { if (e.target === e.currentTarget) close() }}
        >
          <div className="relative w-full max-w-3xl rounded-2xl border border-ink/10 bg-paper shadow-2xl">
            {/* Thanh trên: tên khách + nút đóng (dính khi cuộn) */}
            <div className="sticky top-0 z-10 flex items-center justify-between gap-3 rounded-t-2xl border-b border-ink/8 bg-paper/95 px-5 py-3 backdrop-blur">
              <p className="text-xs font-semibold uppercase tracking-widest text-amber">
                {plan ? 'Sửa thực đơn' : 'Thiết kế thực đơn'} · <span className="text-ink">{clientName}</span>
              </p>
              <button
                type="button"
                onClick={close}
                aria-label="Đóng"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink/40 hover:bg-ink/6 hover:text-ink transition-colors"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>

            <div className="px-4 py-5 sm:px-6">
              <DietForm
                clientId={clientId}
                clientName={clientName}
                initialPlan={plan?.data ?? null}
                planId={plan?.id ?? null}
              />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
