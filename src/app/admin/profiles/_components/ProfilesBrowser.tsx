'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { ConfirmModal } from '@/components/ui/ConfirmModal'
import { Input } from '@/components/ui/Input'
import { cn, formatDate } from '@/lib/utils'
import type { ProfileCard } from '../page'

// 12 thẻ = 4 hàng × 3 cột trên màn rộng — vừa đủ một màn hình, không phải cuộn dài.
const PAGE_SIZE = 12

export function ProfilesBrowser({ cards }: { cards: ProfileCard[] }) {
  const router = useRouter()
  // Mọi thay đổi (thêm/sửa/xoá) đều làm mới dữ liệu từ server thay vì giữ bản
  // sao cục bộ — nhờ vậy thẻ hồ sơ luôn khớp với DB sau mỗi thao tác.
  const [isPending, startTransition] = useTransition()

  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)

  // Thêm học viên
  const [createOpen, setCreateOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Sửa tên học viên
  const [editing, setEditing] = useState<ProfileCard | null>(null)
  const [editName, setEditName] = useState('')
  const [editSaving, setEditSaving] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)

  // Xoá học viên
  const [confirmDelete, setConfirmDelete] = useState<ProfileCard | null>(null)

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s) return cards
    return cards.filter(c =>
      (c.full_name ?? '').toLowerCase().includes(s) || c.email.toLowerCase().includes(s),
    )
  }, [q, cards])

  const totalPages  = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)
  const offset      = (currentPage - 1) * PAGE_SIZE
  const pageItems   = filtered.slice(offset, offset + PAGE_SIZE)

  async function handleCreate() {
    setCreating(true)
    setCreateError(null)
    try {
      const res = await fetch('/api/admin/users', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        // Hồ sơ ở đây luôn là học viên — không chọn vai trò, không đặt mật khẩu
        // (học viên vào bằng magic link; server tự sinh mật khẩu ngẫu nhiên).
        body: JSON.stringify({
          email:     newEmail,
          full_name: newName,
          role:      'user',
        }),
      })

      // Kiểm tra status TRƯỚC khi parse: server có thể trả body rỗng hoặc HTML
      // (vd 500 chưa bắt), res.json() lúc đó sẽ ném "Unexpected end of JSON input".
      if (!res.ok) {
        let message = 'Không thể tạo tài khoản'
        try {
          const err = await res.json()
          message = err.error || message
        } catch {
          console.error('[handleCreate] Non-JSON error payload:', res.status, res.statusText)
        }
        setCreateError(message)
        return
      }

      const data = await res.json()
      setCreateOpen(false)
      setNotice(
        `Đã tạo hồ sơ học viên ${data.profile?.full_name ?? data.profile?.email ?? newEmail}. ` +
          `Mở hồ sơ rồi dùng nút “🔗 Gửi link” để chia sẻ đường dẫn truy cập cho học viên.`,
      )
      setNewName('')
      setNewEmail('')
      setQ('')
      setPage(1)
      startTransition(() => router.refresh())
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Lỗi kết nối. Vui lòng thử lại.')
    } finally {
      setCreating(false)
    }
  }

  function openEdit(card: ProfileCard) {
    setEditName(card.full_name ?? '')
    setEditError(null)
    setEditing(card)
  }

  async function handleEdit() {
    if (!editing) return
    setEditSaving(true)
    setEditError(null)
    try {
      const res = await fetch(`/api/admin/users/${editing.id}`, {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ full_name: editName }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setEditError(data.error ?? 'Cập nhật thất bại')
        return
      }
      setEditing(null)
      startTransition(() => router.refresh())
    } finally {
      setEditSaving(false)
    }
  }

  async function handleDelete(id: string) {
    const res = await fetch(`/api/admin/users/${id}`, { method: 'DELETE' })
    if (res.ok) {
      // Trang cuối có thể biến mất sau khi xoá — lùi về trang còn dữ liệu.
      const remaining = Math.max(1, Math.ceil((filtered.length - 1) / PAGE_SIZE))
      if (currentPage > remaining) setPage(remaining)
      startTransition(() => router.refresh())
    }
  }

  return (
    <div className="space-y-4">
      {/* Thanh công cụ: tìm kiếm + thêm mới */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <input
            type="text"
            value={q}
            onChange={e => { setQ(e.target.value); setPage(1) }}
            placeholder="Tìm theo tên hoặc email..."
            className="dp-input max-w-xs"
          />
          <span className="shrink-0 text-xs text-ink/40 font-mono tabular-nums">
            {filtered.length}/{cards.length} hồ sơ
          </span>
        </div>
        <Button onClick={() => { setCreateError(null); setCreateOpen(true) }}>
          <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Thêm Học viên
        </Button>
      </div>

      {/* Thông báo sau khi tạo hồ sơ */}
      {notice && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-herb/30 bg-herb/5 px-4 py-3 text-sm text-ink/80">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="shrink-0 text-ink/40 hover:text-ink/70"
            aria-label="Đóng thông báo"
          >
            ✕
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-ink/8 bg-white px-5 py-12 text-center">
          <p className="text-sm text-ink/40">
            {cards.length === 0 ? 'Chưa có học viên nào. Hãy thêm mới ở trên.' : 'Không tìm thấy hồ sơ phù hợp.'}
          </p>
        </div>
      ) : (
        <div className={cn('grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3', isPending && 'opacity-60')}>
          {pageItems.map(c => (
            <ProfileTile
              key={c.id}
              c={c}
              onEdit={() => openEdit(c)}
              onDelete={() => setConfirmDelete(c)}
            />
          ))}
        </div>
      )}

      {/* Phân trang */}
      {totalPages > 1 && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="shrink-0 whitespace-nowrap text-xs text-ink/40">
            Hiển thị {offset + 1}–{Math.min(offset + PAGE_SIZE, filtered.length)} / {filtered.length} hồ sơ
          </p>
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="rounded-lg border border-ink/15 px-3 py-1.5 text-xs font-medium text-ink/50 transition-all hover:border-ink/30 hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
            >
              ← Trước
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map(p => (
              <button
                key={p}
                type="button"
                onClick={() => setPage(p)}
                className={cn(
                  'rounded-lg border px-3 py-1.5 text-xs font-medium transition-all',
                  p === currentPage
                    ? 'border-ink bg-ink text-paper'
                    : 'border-ink/15 text-ink/50 hover:border-ink/30 hover:text-ink',
                )}
              >
                {p}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="rounded-lg border border-ink/15 px-3 py-1.5 text-xs font-medium text-ink/50 transition-all hover:border-ink/30 hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
            >
              Tiếp →
            </button>
          </div>
        </div>
      )}

      {/* Modal: Thêm học viên */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Thêm hồ sơ Học viên">
        <div className="space-y-4">
          <Input
            label="Họ và tên"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            placeholder="Nguyễn Văn A"
          />
          <Input
            label="Email"
            type="email"
            value={newEmail}
            onChange={e => setNewEmail(e.target.value)}
            placeholder="email@example.com"
            hint="Học viên không đăng nhập — bạn chia sẻ đường dẫn bằng nút “🔗 Gửi link” trong hồ sơ."
            required
          />
          {createError && <p className="text-sm text-danger">{createError}</p>}
          <div className="flex gap-2 pt-2">
            <Button
              variant="primary"
              loading={creating}
              onClick={handleCreate}
              disabled={!newEmail}
              className="flex-1"
            >
              Tạo hồ sơ
            </Button>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Huỷ
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal: Sửa học viên */}
      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={`Chỉnh sửa — ${editing?.full_name ?? editing?.email ?? ''}`}
      >
        <div className="space-y-4">
          <Input
            label="Họ và tên"
            value={editName}
            onChange={e => setEditName(e.target.value)}
            placeholder="Nguyễn Văn A"
          />
          <p className="text-xs text-ink/45">Email đăng nhập: {editing?.email}</p>
          {editError && <p className="text-sm text-danger">{editError}</p>}
          <div className="flex gap-2 pt-2">
            <Button variant="primary" loading={editSaving} onClick={handleEdit} className="flex-1">
              Lưu thay đổi
            </Button>
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Huỷ
            </Button>
          </div>
        </div>
      </Modal>

      {/* Xác nhận xoá */}
      <ConfirmModal
        open={confirmDelete !== null}
        title="Xoá hồ sơ học viên"
        description={
          `Xoá hồ sơ của ${confirmDelete?.full_name ?? confirmDelete?.email ?? 'học viên này'}? ` +
          'Toàn bộ dữ liệu liên quan sẽ bị xoá vĩnh viễn và không thể hoàn tác.'
        }
        confirmLabel="Xoá hồ sơ"
        onConfirm={() => {
          const id = confirmDelete!.id
          setConfirmDelete(null)
          void handleDelete(id)
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  )
}

function ProfileTile({
  c,
  onEdit,
  onDelete,
}: {
  c: ProfileCard
  onEdit: () => void
  onDelete: () => void
}) {
  const name = c.full_name ?? c.email
  const delta =
    c.currentWeight != null && c.startWeight != null ? c.currentWeight - c.startWeight : null
  const toGoal =
    c.currentWeight != null && c.goalWeight != null ? c.currentWeight - c.goalWeight : null

  return (
    <div className="group flex flex-col rounded-xl border border-ink/8 bg-white transition-all hover:border-ink/20 hover:shadow-sm">
      {/* Vùng thông tin — bấm vào để mở hồ sơ chi tiết */}
      <Link href={`/admin/profiles/${c.id}`} className="flex-1 p-5">
        {/* Header */}
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ink/8 text-base font-bold text-ink">
            {name[0]?.toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink transition-colors group-hover:text-amber">{name}</p>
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

        {c.nutritionCount > 0 && (
          <span className="mt-3 inline-block rounded-full border border-amber/25 bg-amber/8 px-2 py-0.5 text-[10px] font-semibold text-amber">
            {c.nutritionCount} thực đơn
          </span>
        )}
      </Link>

      {/* Hành động — nằm ngoài Link để không lồng nút trong thẻ <a> */}
      <div className="flex items-center gap-2 border-t border-ink/6 px-5 py-2.5">
        <Link
          href={`/admin/profiles/${c.id}`}
          className="text-xs font-medium text-ink/35 transition-colors hover:text-amber"
        >
          Mở hồ sơ →
        </Link>
        <div className="ml-auto flex items-center gap-1.5">
          <Button size="sm" variant="secondary" onClick={onEdit}>
            Sửa
          </Button>
          <Button size="sm" variant="ghost" onClick={onDelete} className="text-danger hover:bg-danger/8">
            Xoá
          </Button>
        </div>
      </div>
    </div>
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
