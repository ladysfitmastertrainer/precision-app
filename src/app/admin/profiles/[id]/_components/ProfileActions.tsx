'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'

/** Chỉ cần id + tên để dựng ô chọn khối tập. */
export interface BlockOption {
  id:   string
  name: string
}

interface ProfileActionsProps {
  clientId:   string
  clientName: string
  blocks:     BlockOption[]
  /** Tên khối đang theo — có thì nút hiện "Đổi giáo án" thay vì "Giao giáo án". */
  currentProgramName: string | null
}

/**
 * ProfileActions
 * ─────────────────────────────────────────────────────────────────────────────
 * Các thao tác cấp hồ sơ, đặt ở đầu trang "Hồ sơ Học viên":
 *   • Giao / Đổi giáo án — gán khối tập luyện cho học viên.
 *   • 🔗 Gửi link — tạo liên kết truy cập riêng (học viên ghi buổi tập không
 *     cần tài khoản), kèm sao chép & thu hồi.
 * Thêm / sửa / xoá học viên nằm ở lưới hồ sơ (/admin/profiles).
 */
export function ProfileActions({
  clientId,
  clientName,
  blocks,
  currentProgramName,
}: ProfileActionsProps) {
  const router = useRouter()

  // ── Giao giáo án ───────────────────────────────────────────────────────────
  const [assignOpen, setAssignOpen] = useState(false)
  const [selectedBlock, setSelectedBlock] = useState('')
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0])
  const [assigning, setAssigning] = useState(false)
  const [assignError, setAssignError] = useState<string | null>(null)

  // ── Magic link ─────────────────────────────────────────────────────────────
  const [magicOpen, setMagicOpen] = useState(false)
  const [magicGenerating, setMagicGenerating] = useState(false)
  const [magicResult, setMagicResult] = useState<{ token: string; url: string } | null>(null)
  const [magicError, setMagicError] = useState<string | null>(null)
  const [magicCopied, setMagicCopied] = useState(false)
  const [magicRevoking, setMagicRevoking] = useState(false)
  const [magicRevoked, setMagicRevoked] = useState(false)

  async function handleAssign() {
    if (!selectedBlock) return
    setAssigning(true)
    setAssignError(null)
    try {
      const res = await fetch('/api/user-programs', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          user_id:    clientId,
          block_id:   selectedBlock,
          start_date: startDate,
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setAssignError(data.error ?? 'Không thể giao giáo án')
        return
      }
      setAssignOpen(false)
      setSelectedBlock('')
      router.refresh()
    } catch (err) {
      setAssignError(err instanceof Error ? err.message : 'Lỗi kết nối. Vui lòng thử lại.')
    } finally {
      setAssigning(false)
    }
  }

  async function openMagicLink() {
    setMagicOpen(true)
    setMagicResult(null)
    setMagicError(null)
    setMagicCopied(false)
    setMagicRevoked(false)
    setMagicGenerating(true)
    try {
      const res = await fetch('/api/magic-link', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ user_id: clientId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Không thể tạo liên kết')
      setMagicResult(data)
    } catch (err) {
      setMagicError(err instanceof Error ? err.message : 'Lỗi không xác định')
    } finally {
      setMagicGenerating(false)
    }
  }

  async function copyMagicLink() {
    if (!magicResult) return
    try {
      await navigator.clipboard.writeText(magicResult.url)
      setMagicCopied(true)
      setTimeout(() => setMagicCopied(false), 2500)
    } catch {
      // Trình duyệt chặn clipboard — người dùng vẫn bôi đen chuỗi ở trên để chép.
    }
  }

  async function handleRevokeMagicLink() {
    setMagicRevoking(true)
    setMagicError(null)
    try {
      const res = await fetch('/api/magic-link', {
        method:  'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ user_id: clientId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Không thể thu hồi liên kết')
      setMagicResult(null)
      setMagicRevoked(true)
    } catch (err) {
      setMagicError(err instanceof Error ? err.message : 'Lỗi không xác định')
    } finally {
      setMagicRevoking(false)
    }
  }

  function closeMagic() {
    setMagicOpen(false)
    setMagicResult(null)
    setMagicError(null)
    setMagicRevoked(false)
  }

  return (
    <>
      <button
        type="button"
        onClick={() => { setAssignError(null); setAssignOpen(true) }}
        className="rounded-lg border border-herb/40 bg-herb/8 px-3 py-1.5 text-xs font-semibold text-herb transition-colors hover:bg-herb/15"
      >
        {currentProgramName ? 'Đổi giáo án' : '+ Giao giáo án'}
      </button>

      <button
        type="button"
        onClick={openMagicLink}
        className="rounded-lg border border-amber/40 bg-amber/8 px-3 py-1.5 text-xs font-semibold text-amber transition-colors hover:bg-amber/15"
      >
        🔗 Gửi link
      </button>

      {/* ── Modal: Giao giáo án ─────────────────────────────────────────────── */}
      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title={`Giao giáo án cho ${clientName}`}
      >
        <div className="space-y-4">
          {currentProgramName && (
            <div className="rounded-lg border border-ink/10 bg-ink/[0.02] px-3 py-2.5 text-xs text-ink/60">
              Đang theo: <strong className="font-semibold text-ink">{currentProgramName}</strong>.
              Giao khối mới sẽ thay thế giáo án hiện tại.
            </div>
          )}
          {blocks.length === 0 ? (
            <p className="text-sm text-ink/50">
              Chưa có khối tập luyện nào. Hãy tạo ở mục <strong>Giáo án tập luyện</strong> trước.
            </p>
          ) : (
            <Select
              label="Khối tập luyện"
              value={selectedBlock}
              onChange={e => setSelectedBlock(e.target.value)}
              options={blocks.map(b => ({ value: b.id, label: b.name }))}
              placeholder="Chọn khối tập..."
            />
          )}
          <Input
            label="Ngày bắt đầu"
            type="date"
            value={startDate}
            onChange={e => setStartDate(e.target.value)}
          />
          {assignError && <p className="text-sm text-danger">{assignError}</p>}
          <div className="flex gap-2 pt-2">
            <Button
              variant="herb"
              loading={assigning}
              onClick={handleAssign}
              disabled={!selectedBlock}
              className="flex-1"
            >
              Giao giáo án
            </Button>
            <Button variant="secondary" onClick={() => setAssignOpen(false)}>
              Huỷ
            </Button>
          </div>
        </div>
      </Modal>

      {/* ── Modal: Gửi link (Magic Link) ────────────────────────────────────── */}
      <Modal open={magicOpen} onClose={closeMagic} title="Chia sẻ Chương trình">
        <div className="space-y-5">
          <p className="text-sm text-ink/55">
            Tạo liên kết truy cập riêng cho{' '}
            <strong className="font-semibold text-ink">{clientName}</strong>.
            {' '}Học viên có thể ghi nhận buổi tập mà không cần tài khoản.
          </p>

          {magicGenerating && (
            <div className="flex items-center justify-center gap-3 py-6">
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-ink/15 border-t-amber" />
              <p className="text-sm text-ink/50">Đang tạo liên kết...</p>
            </div>
          )}

          {magicError && !magicGenerating && (
            <div className="rounded-lg border border-danger/20 bg-danger/8 px-3 py-2.5">
              <p className="text-sm font-semibold text-danger">Tạo liên kết thất bại</p>
              <p className="mt-0.5 text-xs text-danger/70">{magicError}</p>
              <button
                type="button"
                onClick={openMagicLink}
                className="mt-2 text-xs font-semibold text-danger/80 underline underline-offset-2 hover:text-danger"
              >
                Thử lại
              </button>
            </div>
          )}

          {magicResult && !magicGenerating && (
            <div className="space-y-3">
              <div className="rounded-xl border border-herb/25 bg-herb/5 p-3">
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-herb/80">
                  Liên kết truy cập
                </p>
                <p className="break-all font-mono text-sm leading-relaxed text-ink">
                  {magicResult.url}
                </p>
              </div>

              <button
                type="button"
                onClick={copyMagicLink}
                className={`flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition-all ${
                  magicCopied
                    ? 'border-herb/40 bg-herb/8 text-herb'
                    : 'border-ink/20 bg-white text-ink hover:border-amber/40 hover:bg-amber/5 hover:text-amber'
                }`}
              >
                {magicCopied ? (
                  <>
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                    </svg>
                    Đã sao chép!
                  </>
                ) : (
                  <>
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                    Sao chép liên kết
                  </>
                )}
              </button>

              <p className="text-center text-xs text-ink/35">
                Liên kết này không thay đổi — bạn có thể chia sẻ lại bất cứ lúc nào.
              </p>

              <div className="border-t border-ink/8 pt-3">
                <Button
                  variant="ghost"
                  loading={magicRevoking}
                  onClick={handleRevokeMagicLink}
                  className="w-full text-danger hover:bg-danger/8"
                >
                  Thu hồi liên kết
                </Button>
                <p className="mt-1.5 text-center text-xs text-ink/35">
                  Sau khi thu hồi, liên kết hiện tại sẽ ngừng hoạt động ngay lập tức.
                </p>
              </div>
            </div>
          )}

          {magicRevoked && !magicGenerating && (
            <div className="space-y-1 rounded-xl border border-danger/20 bg-danger/5 p-4 text-center">
              <p className="text-sm font-semibold text-danger">Đã thu hồi liên kết</p>
              <p className="text-xs text-ink/50">
                Liên kết cũ không còn truy cập được. Nhấn “Gửi link” lại bất cứ lúc nào để tạo liên kết mới.
              </p>
            </div>
          )}

          <Button variant="secondary" onClick={closeMagic} className="w-full">
            Đóng
          </Button>
        </div>
      </Modal>
    </>
  )
}
