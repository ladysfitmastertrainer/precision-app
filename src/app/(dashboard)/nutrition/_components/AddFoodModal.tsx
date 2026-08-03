"use client";

import { useState } from "react";
import { FOOD_TAGS, FOOD_TAG_LABELS, type FoodItem, type FoodTag } from "@/lib/nutrition/foods-data";

/** Món trong thư viện chung — có id nên phân biệt được với 526 món gốc trong code. */
export type SavedFood = FoodItem & { id: string };

/** Kết quả tra cứu từ Gemini (đã chuẩn hoá /100g, chưa có id vì chưa lưu). */
type LookupResult = {
  name: string;
  nameEn: string | null;
  calories: number;
  protein: number;
  fat: number;
  carbs: number;
  fiber: number | null;
  unit: string | null;
  gramsPerUnit: number | null;
  tag: string;
};

type FormState = {
  name: string;
  nameEn: string;
  tag: FoodTag;
  calories: string;
  protein: string;
  fat: string;
  carbs: string;
  fiber: string;
  unit: string;
  gramsPerUnit: string;
};

const EMPTY_FORM: FormState = {
  name: "", nameEn: "", tag: "protein",
  calories: "", protein: "", fat: "", carbs: "", fiber: "",
  unit: "", gramsPerUnit: "",
};

const numStr = (n: number | null | undefined) => (n === null || n === undefined ? "" : String(n));

export default function AddFoodModal({
  onClose,
  onAdded,
  onDeleted,
  customFoods,
}: {
  onClose: () => void;
  onAdded: (food: SavedFood) => void;
  onDeleted: (id: string) => void;
  customFoods: SavedFood[];
}) {
  const [query, setQuery] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [results, setResults] = useState<LookupResult[] | null>(null);

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [prefilled, setPrefilled] = useState(false); // form vừa được điền từ AI

  // Quản lý món đã thêm: id đang chờ xác nhận xoá / id đang gọi API xoá
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function setField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  async function doLookup() {
    const q = query.trim();
    if (!q) return;
    setLookupLoading(true);
    setLookupError(null);
    setResults(null);
    try {
      const res = await fetch("/api/foods/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLookupError(data?.error ?? "Tra cứu thất bại");
        return;
      }
      const list: LookupResult[] = data.results ?? [];
      setResults(list);
      if (list.length === 0) {
        setLookupError("AI không tìm thấy món phù hợp. Bạn có thể nhập tay bên dưới.");
      }
    } catch {
      setLookupError("Lỗi kết nối, vui lòng thử lại");
    } finally {
      setLookupLoading(false);
    }
  }

  function pickResult(r: LookupResult) {
    setForm({
      name: r.name,
      nameEn: r.nameEn ?? "",
      tag: (FOOD_TAGS.includes(r.tag as FoodTag) ? r.tag : "protein") as FoodTag,
      calories: numStr(r.calories),
      protein: numStr(r.protein),
      fat: numStr(r.fat),
      carbs: numStr(r.carbs),
      fiber: numStr(r.fiber),
      unit: r.unit ?? "",
      gramsPerUnit: numStr(r.gramsPerUnit),
    });
    setPrefilled(true);
    setSaveError(null);
  }

  async function doSave() {
    setSaving(true);
    setSaveError(null);
    setSavedMsg(null);
    try {
      const res = await fetch("/api/foods", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          nameEn: form.nameEn || undefined,
          tag: form.tag,
          calories: form.calories,
          protein: form.protein,
          fat: form.fat,
          carbs: form.carbs,
          fiber: form.fiber || undefined,
          unit: form.unit || undefined,
          gramsPerUnit: form.gramsPerUnit || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSaveError(data?.error ?? "Không lưu được món ăn");
        return;
      }
      const saved = data.food as SavedFood;
      onAdded(saved);
      // Modal là nơi quản lý thư viện nên giữ nguyên để thêm tiếp — dọn form và
      // kết quả tra cứu cũ, tránh bấm Lưu lần hai rồi bị báo trùng tên.
      setForm(EMPTY_FORM);
      setPrefilled(false);
      setResults(null);
      setQuery("");
      setSavedMsg(`Đã thêm “${saved.name}” vào thư viện`);
    } catch {
      setSaveError("Lỗi kết nối, vui lòng thử lại");
    } finally {
      setSaving(false);
    }
  }

  async function doDelete(id: string) {
    setDeletingId(id);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/foods/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setDeleteError(data?.error ?? "Không xoá được món ăn");
        return;
      }
      setConfirmDeleteId(null);
      onDeleted(id);
    } catch {
      setDeleteError("Lỗi kết nối, vui lòng thử lại");
    } finally {
      setDeletingId(null);
    }
  }

  const canSave =
    form.name.trim() !== "" &&
    form.calories !== "" && form.protein !== "" && form.fat !== "" && form.carbs !== "";

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto p-4 bg-ink/45"
      onMouseDown={onClose}
    >
      <div
        className="w-full max-w-lg my-8 rounded-2xl bg-paper border border-ink/12 shadow-2xl"
        onMouseDown={e => e.stopPropagation()}
      >
        {/* ── Header ── */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-ink/8">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-ink">Thư viện món ăn</h3>
            <p className="mt-0.5 text-xs text-ink/45">
              Món thêm ở đây dùng chung cho cả app, chỉ số tính trên 100g
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center text-lg font-bold bg-ink/6 text-ink hover:bg-ink/12 transition-colors"
            aria-label="Đóng"
          >
            ×
          </button>
        </div>

        <div className="px-5 py-4 space-y-5">
          {/* ── Tra cứu bằng AI ── */}
          <div>
            <p className="dp-label mb-2">🔍 Tra cứu bằng AI (Gemini)</p>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="VD: ức gà áp chảo, hàu sữa, phô mai tách béo..."
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); doLookup(); } }}
                className="dp-input flex-1 min-w-0"
                autoComplete="off"
              />
              <button
                type="button"
                onClick={doLookup}
                disabled={lookupLoading || !query.trim()}
                className="flex-shrink-0 px-4 rounded-xl text-sm font-semibold bg-ink text-paper disabled:bg-ink/12 disabled:text-ink/40 disabled:cursor-not-allowed transition-colors"
              >
                {lookupLoading ? "Đang tra..." : "Tra cứu"}
              </button>
            </div>
            {lookupError && <p className="mt-2 text-xs text-danger">{lookupError}</p>}

            {results && results.length > 0 && (
              <div className="mt-3 space-y-2">
                <p className="text-[0.72rem] text-ink/45">
                  Chọn kết quả để điền vào form bên dưới, chỉnh lại nếu cần rồi Lưu:
                </p>
                {results.map((r, i) => {
                  const active = form.name === r.name && prefilled;
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => pickResult(r)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border transition-colors ${
                        active ? "bg-amber/8 border-amber/40" : "bg-white border-ink/10 hover:border-ink/20"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-ink">{r.name}</span>
                        <span className="text-[0.72rem] font-bold text-amber">
                          {Math.round(r.calories)} kcal
                        </span>
                      </div>
                      <div className="mt-0.5 text-[0.72rem] text-ink/50">
                        P:{r.protein}g · F:{r.fat}g · C:{r.carbs}g
                        {r.fiber ? ` · Xơ:${r.fiber}g` : ""} ·{" "}
                        {FOOD_TAG_LABELS[r.tag as FoodTag] ?? r.tag}
                        {r.gramsPerUnit ? ` · 1 ${r.unit ?? "đv"}≈${r.gramsPerUnit}g` : ""}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="h-px bg-ink/8" />

          {/* ── Form nhập / chỉnh tay ── */}
          <div className="space-y-3">
            <p className="dp-label">✍️ Thông tin món (nhập tay hoặc từ kết quả AI)</p>

            <div className="space-y-1">
              <label className="text-[0.72rem] font-semibold text-ink/50">Tên món *</label>
              <input
                className="dp-input w-full"
                value={form.name}
                onChange={e => setField("name", e.target.value)}
                placeholder="VD: Ức gà áp chảo"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[0.72rem] font-semibold text-ink/50">Tên tiếng Anh</label>
                <input
                  className="dp-input w-full"
                  value={form.nameEn}
                  onChange={e => setField("nameEn", e.target.value)}
                  placeholder="(tuỳ chọn)"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[0.72rem] font-semibold text-ink/50">Nhóm *</label>
                <select
                  className="dp-input w-full"
                  value={form.tag}
                  onChange={e => setField("tag", e.target.value as FoodTag)}
                >
                  {FOOD_TAGS.map(t => (
                    <option key={t} value={t}>{FOOD_TAG_LABELS[t]}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <NumField label="Calo /100g *"     value={form.calories} onChange={v => setField("calories", v)} />
              <NumField label="Đạm (P) g *"      value={form.protein}  onChange={v => setField("protein", v)} />
              <NumField label="Béo (F) g *"      value={form.fat}      onChange={v => setField("fat", v)} />
              <NumField label="Tinh bột (C) g *" value={form.carbs}    onChange={v => setField("carbs", v)} />
              <NumField label="Chất xơ g"        value={form.fiber}    onChange={v => setField("fiber", v)} />
            </div>

            <details className="text-sm">
              <summary className="cursor-pointer font-semibold text-ink/50">
                Đếm theo đơn vị (trứng, chuối...) — tuỳ chọn
              </summary>
              <div className="grid grid-cols-2 gap-3 mt-2">
                <div className="space-y-1">
                  <label className="text-[0.72rem] font-semibold text-ink/50">Đơn vị đếm</label>
                  <input
                    className="dp-input w-full"
                    value={form.unit}
                    onChange={e => setField("unit", e.target.value)}
                    placeholder="VD: quả, cái"
                  />
                </div>
                <NumField
                  label="Khối lượng 1 đơn vị (g)"
                  value={form.gramsPerUnit}
                  onChange={v => setField("gramsPerUnit", v)}
                />
              </div>
            </details>
          </div>

          {saveError && <p className="text-sm font-semibold text-danger">{saveError}</p>}
          {savedMsg && (
            <p className="px-3 py-2 rounded-xl text-sm font-semibold text-herb bg-herb/8">
              ✓ {savedMsg} — có thể thêm món tiếp hoặc đóng lại.
            </p>
          )}

          {/* ── Món đã tự thêm: xem lại / xoá ── */}
          {customFoods.length > 0 && (
            <>
              <div className="h-px bg-ink/8" />
              <details className="text-sm">
                <summary className="cursor-pointer font-semibold text-ink/50">
                  📚 Món đã thêm vào thư viện ({customFoods.length})
                </summary>
                {deleteError && (
                  <p className="mt-2 text-xs font-semibold text-danger">{deleteError}</p>
                )}
                <div className="mt-2 space-y-1.5 max-h-[220px] overflow-y-auto">
                  {customFoods.map(f => (
                    <div
                      key={f.id}
                      className="flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-ink/10"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="truncate text-[0.82rem] font-bold text-ink">{f.name}</div>
                        <div className="truncate text-[0.7rem] text-ink/50">
                          {Math.round(f.calories)} kcal · P:{f.protein}g F:{f.fat}g C:{f.carbs}g ·{" "}
                          {FOOD_TAG_LABELS[f.tag] ?? f.tag}
                        </div>
                      </div>
                      {confirmDeleteId === f.id ? (
                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <button
                            type="button"
                            onClick={() => doDelete(f.id)}
                            disabled={deletingId === f.id}
                            className="px-2.5 py-1 rounded-lg text-[0.72rem] font-bold bg-danger text-white disabled:opacity-60 disabled:cursor-not-allowed"
                          >
                            {deletingId === f.id ? "..." : "Xoá"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 rounded-lg text-[0.72rem] font-semibold bg-ink/6 text-ink"
                          >
                            Huỷ
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => { setConfirmDeleteId(f.id); setDeleteError(null); }}
                          className="flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center font-bold bg-danger/8 text-danger hover:bg-danger/15 transition-colors"
                          aria-label={`Xoá ${f.name}`}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </details>
            </>
          )}
        </div>

        {/* ── Footer ── */}
        <div className="flex gap-2 px-5 py-4 border-t border-ink/8">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl text-sm font-semibold bg-ink/6 text-ink hover:bg-ink/12 transition-colors"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={doSave}
            disabled={!canSave || saving}
            className="flex-1 py-2.5 rounded-xl text-sm font-semibold bg-amber text-white disabled:bg-ink/12 disabled:text-ink/40 disabled:cursor-not-allowed transition-colors"
          >
            {saving ? "Đang lưu..." : "Lưu vào thư viện"}
          </button>
        </div>
      </div>
    </div>
  );
}

function NumField({
  label, value, onChange,
}: {
  label: string; value: string; onChange: (v: string) => void;
}) {
  return (
    <div className="space-y-1">
      <label className="text-[0.72rem] font-semibold text-ink/50">{label}</label>
      <input
        type="number"
        inputMode="decimal"
        min={0}
        className="dp-input w-full"
        value={value}
        onChange={e => onChange(e.target.value)}
      />
    </div>
  );
}
