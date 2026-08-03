"use client";

import { useState, useEffect } from "react";
import MealPlanSection from "./MealPlanSection";
import AddFoodModal, { type SavedFood } from "./AddFoodModal";
import type { SharePlan } from "@/lib/nutrition/share";

// ─── Types ────────────────────────────────────────────────────────────────────

type Gender = "male" | "female";
type BmrFormula = "mifflin" | "harris" | "pyramid";
type ActivityLevel = "level1" | "level2" | "level3" | "level4";
type WeightGoal = "lose" | "gain" | "maintain";
type GoalInputMode = "target_weight" | "kg_to_lose" | "kg_to_gain";
type LossSpeed = "slow" | "medium" | "fast";

interface FormState {
  name: string;
  gender: Gender;
  height: string;
  weight: string;
  age: string;
  likes: string;
  dislikes: string;
  bmrFormula: BmrFormula;
  activityLevel: ActivityLevel;
  weightGoal: WeightGoal;
  lossSpeed: LossSpeed;
  goalInputMode: GoalInputMode;
  goalInputValue: string;
}

// Exported so AI-menu route (Bước 3) can import this type
export interface NutritionResult {
  name: string;
  gender: Gender;
  height: number;
  weight: number;
  age: number;
  likes: string;
  dislikes: string;
  bmrFormula: BmrFormula;
  activityLevel: ActivityLevel;
  weightGoal: WeightGoal;
  bmr: number;
  tdee: number;
  der: number;
  protein: number;
  fat: number;
  carbs: number;
  weeklyLoss: number | null;
  totalToLose: number | null;
  weeksToGoal: number | null;
  daysToGoal: number | null;
  monthsToGoal: number | null;
  weeklyGain: number | null;
  totalToGain: number | null;
  weeksToGainGoal: number | null;
  daysToGainGoal: number | null;
  monthsToGainGoal: number | null;
}

type FormErrors = Partial<Record<keyof FormState, string>>;

// ─── Calculation Logic ────────────────────────────────────────────────────────

function calcBMR(
  formula: BmrFormula,
  gender: Gender,
  weight: number,
  height: number,
  age: number
): number {
  switch (formula) {
    case "mifflin":
      return gender === "male"
        ? 10 * weight + 6.25 * height - 5 * age + 5
        : 10 * weight + 6.25 * height - 5 * age - 161;
    case "harris":
      return gender === "male"
        ? 66.5 + 13.75 * weight + 5.003 * height - 6.75 * age
        : 655.1 + 9.563 * weight + 1.85 * height - 4.676 * age;
    case "pyramid":
      return weight * 22;
  }
}

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  level1: 1.2,
  level2: 1.4,
  level3: 1.6,
  level4: 1.9,
};

function calcTDEE(bmr: number, level: ActivityLevel): number {
  return bmr * ACTIVITY_MULTIPLIERS[level];
}

function calcDER(
  tdee: number,
  goal: WeightGoal,
  weight: number,
  lossRate: number
): { der: number; weeklyLoss: number | null; weeklyGain: number | null } {
  switch (goal) {
    case "lose": {
      const weeklyLoss = weight * lossRate;
      const dailyDeficit = (weeklyLoss * 7700) / 7;
      return { der: tdee - dailyDeficit, weeklyLoss, weeklyGain: null };
    }
    case "gain": {
      const weeklyGain = weight * 0.005;
      const weeklySurplusCalories = weeklyGain * 7700;
      const dailySurplusCalories = Math.round(weeklySurplusCalories / 7);
      return { der: tdee + dailySurplusCalories, weeklyLoss: null, weeklyGain };
    }
    case "maintain":
      return { der: tdee, weeklyLoss: null, weeklyGain: null };
  }
}

function calcMacros(
  height: number,
  der: number
): { protein: number; fat: number; carbs: number } {
  const protein = (height - 100) * 0.9 * 2;
  const fat = 50;
  const carbs = Math.max(0, (der - protein * 4 - fat * 9) / 4);
  return { protein, fat, carbs };
}

function computeRoadmap(
  weight: number,
  goalInputMode: GoalInputMode,
  goalInputValue: string,
  lossRate: number
): { totalToLose: number; weeksToGoal: number; daysToGoal: number; monthsToGoal: number } | null {
  const val = parseFloat(goalInputValue);
  if (isNaN(val) || val <= 0) return null;
  const totalToLose = goalInputMode === "target_weight" ? weight - val : val;
  if (totalToLose <= 0) return null;
  const weeklyLoss = weight * lossRate;
  const weeksToGoal = Math.round(totalToLose / weeklyLoss);
  const daysToGoal = weeksToGoal * 7;
  const monthsToGoal = Math.round((weeksToGoal / 4) * 10) / 10;
  return { totalToLose, weeksToGoal, daysToGoal, monthsToGoal };
}

function computeGainRoadmap(
  weight: number,
  goalInputMode: GoalInputMode,
  goalInputValue: string
): { totalToGain: number; weeksToGoal: number; daysToGoal: number; monthsToGoal: number } | null {
  const val = parseFloat(goalInputValue);
  if (isNaN(val) || val <= 0) return null;
  const totalToGain = goalInputMode === "target_weight" ? val - weight : val;
  if (totalToGain <= 0) return null;
  const weeklyGain = weight * 0.005;
  const weeksToGoal = Math.round(totalToGain / weeklyGain);
  const daysToGoal = Math.round(weeksToGoal * 7);
  const monthsToGoal = Math.round((weeksToGoal / 4.3) * 10) / 10;
  return { totalToGain, weeksToGoal, daysToGoal, monthsToGoal };
}

// ─── Label Maps ───────────────────────────────────────────────────────────────

const GOAL_LABEL: Record<WeightGoal, string> = {
  lose: "Giảm cân",
  gain: "Tăng cân",
  maintain: "Duy trì",
};

const FORMULA_LABEL: Record<BmrFormula, string> = {
  mifflin: "Mifflin St Jeor",
  harris: "Harris Benedict",
  pyramid: "Pyramid",
};

const LOSS_SPEED: Record<LossSpeed, { rate: number; label: string; percent: string }> = {
  slow: { rate: 0.005, label: "Giảm chậm", percent: "0.5%" },
  medium: { rate: 0.01, label: "Giảm vừa", percent: "1%" },
  fast: { rate: 0.015, label: "Giảm nhanh", percent: "1.5%" },
};

const ACTIVITY_LABEL: Record<ActivityLevel, string> = {
  level1: "Tập tạ ≥3 buổi + <5.000 bước/ngày (×1.2)",
  level2: "Tập tạ ≥3 buổi + 5.000–6.999 bước/ngày (×1.4)",
  level3: "Tập tạ ≥3 buổi + 7.000–9.999 bước/ngày (×1.6)",
  level4: "Tập tạ ≥3 buổi + ≥10.000 bước/ngày (×1.9)",
};

function makeInitialForm(name: string): FormState {
  return {
    name,
    gender: "male",
    height: "",
    weight: "",
    age: "",
    likes: "",
    dislikes: "",
    bmrFormula: "mifflin",
    activityLevel: "level1",
    weightGoal: "lose",
    lossSpeed: "medium",
    goalInputMode: "kg_to_lose",
    goalInputValue: "",
  };
}

// ─── Edit mode: hydrate form + result from a saved plan ──────────────────────
// Thực đơn lưu ở dạng "slim" (chỉ macro mục tiêu + các bữa), không lưu BMR/TDEE
// hay công thức gốc. Khi sửa: điền lại thông tin khách + macro mục tiêu CHÍNH XÁC
// như đã lưu; BMR/TDEE chỉ ước lượng lại để hiển thị (không ảnh hưởng thực đơn).
function planToForm(p: SharePlan): FormState {
  const c = p.client;
  const goal = c.weightGoal as WeightGoal;
  return {
    name: c.name,
    gender: c.gender,
    height: String(c.height),
    weight: String(c.weight),
    age: String(c.age),
    likes: "",
    dislikes: "",
    bmrFormula: "mifflin",
    activityLevel: "level1",
    weightGoal: goal,
    lossSpeed: "medium",
    goalInputMode: goal === "gain" ? "kg_to_gain" : "kg_to_lose",
    goalInputValue: c.targetWeight != null ? String(Math.abs(c.weight - c.targetWeight)) : "",
  };
}

function planToResult(p: SharePlan): NutritionResult {
  const c = p.client;
  const goal = c.weightGoal as WeightGoal;
  const bmr = Math.round(calcBMR("mifflin", c.gender, c.weight, c.height, c.age));
  const tdee = Math.round(calcTDEE(bmr, "level1"));
  const totalToLose = goal === "lose" && c.targetWeight != null ? c.weight - c.targetWeight : null;
  const totalToGain = goal === "gain" && c.targetWeight != null ? c.targetWeight - c.weight : null;
  return {
    name: c.name, gender: c.gender, height: c.height, weight: c.weight, age: c.age,
    likes: "", dislikes: "", bmrFormula: "mifflin", activityLevel: "level1", weightGoal: goal,
    bmr, tdee, der: c.der, protein: c.protein, fat: c.fat, carbs: c.carbs,
    weeklyLoss: null, totalToLose, weeksToGoal: null, daysToGoal: null, monthsToGoal: null,
    weeklyGain: null, totalToGain, weeksToGainGoal: null, daysToGainGoal: null, monthsToGainGoal: null,
  };
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function DietForm({
  clientId = null,
  clientName = "",
  initialPlan = null,
  planId = null,
}: {
  /** Học viên đang được thiết kế thực đơn (gắn vào hồ sơ). */
  clientId?: string | null;
  /** Tên học viên — điền sẵn ô "Họ và tên". */
  clientName?: string;
  /** Thực đơn đã lưu để SỬA (điền sẵn form + bữa ăn). */
  initialPlan?: SharePlan | null;
  /** Id thực đơn đang sửa — có → lưu sẽ ghi đè (PATCH) thay vì tạo mới. */
  planId?: string | null;
}) {
  const [form, setForm] = useState<FormState>(() =>
    initialPlan ? planToForm(initialPlan) : makeInitialForm(clientName),
  );
  const [result, setResult] = useState<NutritionResult | null>(() =>
    initialPlan ? planToResult(initialPlan) : null,
  );
  const [errors, setErrors] = useState<FormErrors>({});

  // ── Thư viện món ăn dùng chung ──────────────────────────────────────────────
  // Giữ ở đây (không phải trong MealPlanSection) để nút trên header bấm được
  // ngay cả khi chưa bấm "Tính toán ngay" cho khách nào.
  const [customFoods, setCustomFoods] = useState<SavedFood[]>([]);
  const [showAddFood, setShowAddFood] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/foods")
      .then(r => (r.ok ? r.json() : null))
      .then(d => { if (!cancelled && d?.foods) setCustomFoods(d.foods as SavedFood[]); })
      .catch(() => {}); // thư viện lỗi không được chặn trình thiết kế
    return () => { cancelled = true; };
  }, []);

  // Macro editor state
  const [macroP, setMacroP] = useState(0);
  const [macroF, setMacroF] = useState(0);
  const [macroC, setMacroC] = useState(0);
  const [autoBalance, setAutoBalance] = useState(true);
  const [macroAlert, setMacroAlert] = useState("");

  // Sync macro inputs whenever a new result is calculated
  useEffect(() => {
    if (result) {
      setMacroP(result.protein);
      setMacroF(result.fat);
      setMacroC(result.carbs);
      setMacroAlert("");
    }
  }, [result]);

  function handleChange(
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (errors[name as keyof FormState]) {
      setErrors((prev) => ({ ...prev, [name]: undefined }));
    }
  }

  function setGoal(goal: WeightGoal) {
    setForm((prev) => ({
      ...prev,
      weightGoal: goal,
      goalInputMode: goal === "gain" ? "kg_to_gain" : "kg_to_lose",
      goalInputValue: "",
    }));
  }

  function setGoalMode(mode: GoalInputMode) {
    setForm((prev) => ({ ...prev, goalInputMode: mode, goalInputValue: "" }));
  }

  function handleMacroChange(field: "p" | "f" | "c", rawVal: string) {
    if (!result) return;
    const parsed = parseInt(rawVal, 10);
    if (isNaN(parsed) || parsed < 0) return;
    const val = parsed;
    setMacroAlert("");

    if (!autoBalance) {
      if (field === "p") setMacroP(val);
      else if (field === "f") setMacroF(val);
      else setMacroC(val);
      return;
    }

    const FAT_MIN = 40, CARB_MIN = 30;
    const der = result.der;

    if (field === "p") {
      const remaining = der - val * 4;
      if (remaining < FAT_MIN * 9 + CARB_MIN * 4) {
        setMacroAlert("Fat (40g) và Carb (30g) đã chạm ngưỡng tối thiểu cho sức khỏe tối ưu, không thể điều chỉnh thêm!");
        return;
      }
      setMacroP(val);
      const carbCals = remaining - macroF * 9;
      if (carbCals / 4 >= CARB_MIN) {
        setMacroC(Math.round(carbCals / 4));
      } else {
        setMacroC(CARB_MIN);
        setMacroF(Math.round((remaining - CARB_MIN * 4) / 9));
      }
    } else if (field === "f") {
      const remaining = der - val * 9;
      if (remaining < 0) return;
      setMacroF(val);
      const carbCals = remaining - macroP * 4;
      if (carbCals / 4 >= CARB_MIN) {
        setMacroC(Math.round(carbCals / 4));
      } else {
        setMacroC(CARB_MIN);
        setMacroP(Math.max(0, Math.round((remaining - CARB_MIN * 4) / 4)));
      }
    } else {
      const remaining = der - val * 4;
      if (remaining < 0) return;
      setMacroC(val);
      const fatCals = remaining - macroP * 4;
      if (fatCals / 9 >= FAT_MIN) {
        setMacroF(Math.round(fatCals / 9));
      } else {
        setMacroF(FAT_MIN);
        setMacroP(Math.max(0, Math.round((remaining - FAT_MIN * 9) / 4)));
      }
    }
  }

  function validate(): boolean {
    const next: FormErrors = {};
    if (!form.name.trim()) next.name = "Vui lòng nhập họ và tên";
    const h = parseFloat(form.height);
    if (!form.height || isNaN(h) || h < 100 || h > 250)
      next.height = "Chiều cao phải từ 100 – 250 cm";
    const w = parseFloat(form.weight);
    if (!form.weight || isNaN(w) || w < 30 || w > 300)
      next.weight = "Cân nặng phải từ 30 – 300 kg";
    const a = parseInt(form.age, 10);
    if (!form.age || isNaN(a) || a < 10 || a > 100)
      next.age = "Tuổi phải từ 10 – 100";
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  function handleCalculate() {
    if (!validate()) return;
    const h = parseFloat(form.height);
    const w = parseFloat(form.weight);
    const a = parseInt(form.age, 10);
    const bmr = calcBMR(form.bmrFormula, form.gender, w, h, a);
    const tdee = calcTDEE(bmr, form.activityLevel);
    const lossRate = LOSS_SPEED[form.lossSpeed].rate;
    const { der, weeklyLoss, weeklyGain } = calcDER(tdee, form.weightGoal, w, lossRate);
    const { protein, fat, carbs } = calcMacros(h, der);
    const roadmap = form.weightGoal === "lose"
      ? computeRoadmap(w, form.goalInputMode, form.goalInputValue, lossRate)
      : null;
    const gainRoadmap = form.weightGoal === "gain"
      ? computeGainRoadmap(w, form.goalInputMode, form.goalInputValue)
      : null;

    setResult({
      name: form.name.trim(),
      gender: form.gender,
      height: h,
      weight: w,
      age: a,
      likes: form.likes.trim(),
      dislikes: form.dislikes.trim(),
      bmrFormula: form.bmrFormula,
      activityLevel: form.activityLevel,
      weightGoal: form.weightGoal,
      bmr: Math.round(bmr),
      tdee: Math.round(tdee),
      der: Math.round(der),
      protein: Math.round(protein),
      fat,
      carbs: Math.round(carbs),
      weeklyLoss,
      totalToLose: roadmap?.totalToLose ?? null,
      weeksToGoal: roadmap?.weeksToGoal ?? null,
      daysToGoal: roadmap?.daysToGoal ?? null,
      monthsToGoal: roadmap?.monthsToGoal ?? null,
      weeklyGain,
      totalToGain: gainRoadmap?.totalToGain ?? null,
      weeksToGainGoal: gainRoadmap?.weeksToGoal ?? null,
      daysToGainGoal: gainRoadmap?.daysToGoal ?? null,
      monthsToGainGoal: gainRoadmap?.monthsToGoal ?? null,
    });
    setTimeout(() => {
      document.getElementById("result-card")?.scrollIntoView({ behavior: "smooth" });
    }, 50);
  }

  const liveRoadmap = (() => {
    if (form.weightGoal !== "lose") return null;
    const w = parseFloat(form.weight);
    if (isNaN(w) || w < 30) return null;
    return computeRoadmap(w, form.goalInputMode, form.goalInputValue, LOSS_SPEED[form.lossSpeed].rate);
  })();

  const liveGainRoadmap = (() => {
    if (form.weightGoal !== "gain") return null;
    const w = parseFloat(form.weight);
    if (isNaN(w) || w < 30) return null;
    return computeGainRoadmap(w, form.goalInputMode, form.goalInputValue);
  })();

  // Live calorie total: auto-balance always matches DER; manual mode uses edited macros
  const liveDer = result
    ? (autoBalance ? result.der : macroP * 4 + macroF * 9 + macroC * 4)
    : 0;

  return (
    <div className="max-w-2xl mx-auto px-1">

      {/* ── Header ── */}
      <header className="mb-6 pb-5 border-b border-ink/10 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber">
            Precision · Dinh dưỡng
          </p>
          <h1 className="mt-1 font-serif text-2xl md:text-3xl font-bold text-ink leading-tight">
            Thiết kế chế độ dinh dưỡng
          </h1>
          <p className="mt-1 text-sm text-ink/50">
            {clientId
              ? <>Đang thiết kế cho học viên <span className="font-semibold text-ink">{clientName}</span></>
              : "Máy tính dinh dưỡng chuyên sâu — tính DER, macro & lên thực đơn."}
          </p>
        </div>
        {/* Lối vào thư viện món ăn — luôn bấm được, không phụ thuộc đã tính toán hay chưa. */}
        <button
          type="button"
          onClick={() => setShowAddFood(true)}
          className="flex-shrink-0 px-3 py-2 rounded-xl text-xs font-semibold border border-ink/15 bg-white text-ink hover:border-amber hover:text-amber transition-colors"
        >
          🍲 Thư viện món ăn
        </button>
      </header>

      {showAddFood && (
        <AddFoodModal
          customFoods={customFoods}
          onClose={() => setShowAddFood(false)}
          onAdded={food => setCustomFoods(prev => [food, ...prev])}
          onDeleted={id => setCustomFoods(prev => prev.filter(f => f.id !== id))}
        />
      )}

      {/* ── Form Card ── */}
      <div className="bg-white rounded-2xl shadow-sm p-6 space-y-6 border border-ink/10">
        <section>
          <SectionTitle>Thông tin khách hàng</SectionTitle>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

            <div className="sm:col-span-2">
              <label htmlFor="name" className="dp-label">Họ và tên</label>
              <input id="name" type="text" name="name" value={form.name}
                onChange={handleChange} placeholder="Nguyễn Văn A"
                className={`dp-input ${errors.name ? "dp-input-error" : ""}`} />
              {errors.name && <p className="dp-error-msg">{errors.name}</p>}
            </div>

            <div>
              <label htmlFor="gender" className="dp-label">Giới tính</label>
              <select id="gender" name="gender" value={form.gender}
                onChange={handleChange} className="dp-input">
                <option value="male">Nam</option>
                <option value="female">Nữ</option>
              </select>
            </div>

            <div>
              <label htmlFor="age" className="dp-label">Tuổi</label>
              <input id="age" type="number" name="age" value={form.age}
                onChange={handleChange} placeholder="25" min={10} max={100}
                className={`dp-input ${errors.age ? "dp-input-error" : ""}`} />
              {errors.age && <p className="dp-error-msg">{errors.age}</p>}
            </div>

            <div>
              <label htmlFor="height" className="dp-label">Chiều cao (cm)</label>
              <input id="height" type="number" name="height" value={form.height}
                onChange={handleChange} placeholder="170" min={100} max={250}
                className={`dp-input ${errors.height ? "dp-input-error" : ""}`} />
              {errors.height && <p className="dp-error-msg">{errors.height}</p>}
            </div>

            <div>
              <label htmlFor="weight" className="dp-label">Cân nặng (kg)</label>
              <input id="weight" type="number" name="weight" value={form.weight}
                onChange={handleChange} placeholder="65" min={30} max={300}
                className={`dp-input ${errors.weight ? "dp-input-error" : ""}`} />
              {errors.weight && <p className="dp-error-msg">{errors.weight}</p>}
            </div>

            <div>
              <label htmlFor="likes" className="dp-label">
                Thích ăn <span className="font-normal text-ink/35">(tuỳ chọn)</span>
              </label>
              <input id="likes" type="text" name="likes" value={form.likes}
                onChange={handleChange} placeholder="Cơm, thịt gà, rau xanh..."
                className="dp-input" />
            </div>

            <div>
              <label htmlFor="dislikes" className="dp-label">
                Ghét ăn <span className="font-normal text-ink/35">(tuỳ chọn)</span>
              </label>
              <input id="dislikes" type="text" name="dislikes" value={form.dislikes}
                onChange={handleChange} placeholder="Hải sản, cà tím..."
                className="dp-input" />
            </div>

          </div>
        </section>

        <hr className="border-ink/8" />

        <section>
          <SectionTitle>Công thức &amp; mục tiêu</SectionTitle>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

            <div>
              <label htmlFor="bmrFormula" className="dp-label">Công thức tính BMR</label>
              <select id="bmrFormula" name="bmrFormula" value={form.bmrFormula}
                onChange={handleChange} className="dp-input">
                {(Object.keys(FORMULA_LABEL) as BmrFormula[]).map((f) => (
                  <option key={f} value={f}>{FORMULA_LABEL[f]}</option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="activityLevel" className="dp-label">Mức độ vận động / Bước chân</label>
              <select id="activityLevel" name="activityLevel" value={form.activityLevel}
                onChange={handleChange} className="dp-input">
                {(Object.keys(ACTIVITY_LABEL) as ActivityLevel[]).map((l) => (
                  <option key={l} value={l}>{ACTIVITY_LABEL[l]}</option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <p className="dp-label">Mục tiêu cân nặng</p>
              <div className="grid grid-cols-3 gap-2">
                {(["lose", "maintain", "gain"] as WeightGoal[]).map((g) => (
                  <SegBtn key={g} active={form.weightGoal === g} onClick={() => setGoal(g)}>
                    {GOAL_LABEL[g]}
                  </SegBtn>
                ))}
              </div>
            </div>

            {/* ── Goal roadmap inputs — only when "lose" ── */}
            {form.weightGoal === "lose" && (
              <div className="sm:col-span-2 space-y-3">
                <div>
                  <p className="dp-label">Tốc độ giảm cân</p>
                  <div className="grid grid-cols-3 gap-2">
                    {(["slow", "medium", "fast"] as LossSpeed[]).map((speed) => (
                      <SegBtn key={speed} subtle active={form.lossSpeed === speed}
                        onClick={() => setForm((prev) => ({ ...prev, lossSpeed: speed }))}>
                        <span className="flex flex-col items-center leading-tight">
                          {LOSS_SPEED[speed].label}
                          <span className="text-xs font-medium opacity-70 font-mono">
                            {LOSS_SPEED[speed].percent}/tuần
                          </span>
                        </span>
                      </SegBtn>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="dp-label">Nhập mục tiêu theo</p>
                  <div className="grid grid-cols-2 gap-2">
                    {(["kg_to_lose", "target_weight"] as GoalInputMode[]).map((mode) => (
                      <SegBtn key={mode} subtle active={form.goalInputMode === mode}
                        onClick={() => setGoalMode(mode)}>
                        {mode === "kg_to_lose" ? "Số cân muốn giảm" : "Cân nặng mục tiêu"}
                      </SegBtn>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="goalInputValue" className="dp-label">
                    {form.goalInputMode === "kg_to_lose" ? "Số cân muốn giảm (kg)" : "Cân nặng mục tiêu (kg)"}
                  </label>
                  <div className="relative">
                    <input id="goalInputValue" type="number" name="goalInputValue"
                      value={form.goalInputValue} onChange={handleChange}
                      placeholder={form.goalInputMode === "kg_to_lose" ? "Ví dụ: 5" : "Ví dụ: 60"}
                      min={form.goalInputMode === "target_weight" ? 30 : 0.5} step={0.1}
                      className="dp-input pr-11" />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink/40 pointer-events-none">kg</span>
                  </div>
                </div>
              </div>
            )}

            {/* ── Goal roadmap inputs — only when "gain" ── */}
            {form.weightGoal === "gain" && (
              <div className="sm:col-span-2 space-y-3">
                <div>
                  <p className="dp-label">Nhập mục tiêu theo</p>
                  <div className="grid grid-cols-2 gap-2">
                    {(["kg_to_gain", "target_weight"] as GoalInputMode[]).map((mode) => (
                      <SegBtn key={mode} subtle active={form.goalInputMode === mode}
                        onClick={() => setGoalMode(mode)}>
                        {mode === "kg_to_gain" ? "Số cân muốn tăng" : "Cân nặng mục tiêu"}
                      </SegBtn>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="goalInputValue" className="dp-label">
                    {form.goalInputMode === "kg_to_gain" ? "Số cân muốn tăng (kg)" : "Cân nặng mục tiêu (kg)"}
                  </label>
                  <div className="relative">
                    <input id="goalInputValue" type="number" name="goalInputValue"
                      value={form.goalInputValue} onChange={handleChange}
                      placeholder={form.goalInputMode === "kg_to_gain" ? "Ví dụ: 5" : "Ví dụ: 75"}
                      min={form.goalInputMode === "target_weight" ? 30 : 0.5} step={0.1}
                      className="dp-input pr-11" />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink/40 pointer-events-none">kg</span>
                  </div>
                </div>
              </div>
            )}

          </div>
        </section>

        <button
          type="button"
          onClick={handleCalculate}
          className="w-full py-3.5 rounded-xl font-bold text-base tracking-wide bg-ink text-paper transition-all hover:bg-ink/90 active:scale-[0.98]"
        >
          Tính toán ngay
        </button>
      </div>

      {/* ── Result Card ── */}
      {result && (
        <div id="result-card" className="mt-6 bg-white rounded-2xl shadow-sm p-6 border border-ink/10">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-lg font-bold text-ink">{result.name}</h2>
              <p className="text-xs mt-0.5 text-ink/45 font-mono">
                {result.gender === "male" ? "Nam" : "Nữ"} · {result.age} tuổi · {result.height} cm · {result.weight} kg
              </p>
            </div>
            <span className="text-xs font-semibold px-3 py-1 rounded-full border border-slate/20 bg-slate/8 text-slate">
              {GOAL_LABEL[result.weightGoal]}
            </span>
          </div>

          <div className="rounded-xl px-4 py-2.5 mb-3 flex items-center justify-between bg-ink/3">
            <span className="text-xs font-semibold uppercase tracking-wider text-ink/40">
              BMR ({FORMULA_LABEL[result.bmrFormula]})
            </span>
            <span className="text-sm font-bold text-ink font-mono tabular-nums">
              {result.bmr.toLocaleString("vi-VN")} kcal
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            <StatBox label="TDEE" value={`${result.tdee.toLocaleString("vi-VN")} kcal`} sub="Năng lượng duy trì" />
            <StatBox label="DER — Mục tiêu" value={`${liveDer.toLocaleString("vi-VN")} kcal`} sub="Calo cần nạp mỗi ngày" highlight />
          </div>

          {/* ── Macro Editor ── */}
          <div className="mb-4">
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-ink/35">Macro (g)</p>
              <button type="button" onClick={() => { setAutoBalance((v) => !v); setMacroAlert(""); }}
                className="flex items-center gap-2 focus:outline-none" aria-label="Tự động chỉnh macro">
                <span className="text-xs font-medium text-ink/50">Tự động chỉnh</span>
                <span className="relative inline-flex items-center w-9 h-5 rounded-full transition-colors duration-200"
                  style={{ background: autoBalance ? "#14110E" : "rgba(20,17,14,0.2)" }}>
                  <span className="absolute w-4 h-4 bg-white rounded-full shadow transition-all duration-200"
                    style={{ left: autoBalance ? "18px" : "2px" }} />
                </span>
              </button>
            </div>

            {macroAlert && (
              <div className="mb-2 rounded-xl px-3 py-2 text-xs font-medium flex items-start gap-2 bg-danger/6 border border-danger/20 text-danger">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="shrink-0 mt-0.5">
                  <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
                {macroAlert}
              </div>
            )}

            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <MacroInput label="Đạm" value={macroP} onChange={(v) => handleMacroChange("p", v)} />
              <MacroInput label="Béo" value={macroF} onChange={(v) => handleMacroChange("f", v)} />
              <MacroInput label="Tinh bột" value={macroC} onChange={(v) => handleMacroChange("c", v)} />
            </div>

            {!autoBalance && (
              <div className="mt-2 flex items-center justify-between px-3 py-2 rounded-xl bg-ink/3">
                <span className="text-xs font-semibold text-ink/45">Tổng Calo thực nhập</span>
                <span className="text-sm font-bold text-ink font-mono tabular-nums">
                  {(macroP * 4 + macroF * 9 + macroC * 4).toLocaleString("vi-VN")} kcal
                </span>
              </div>
            )}
          </div>

          {liveRoadmap ? (
            <RoadmapNote title="Lộ trình giảm cân">
              Dự kiến cần khoảng <Em>{liveRoadmap.daysToGoal} ngày</Em> (tương ứng khoảng{" "}
              <Em>{liveRoadmap.weeksToGoal} tuần</Em> hoặc <Em>{liveRoadmap.monthsToGoal} tháng</Em>)
              để giảm cân đạt mục tiêu với tốc độ {LOSS_SPEED[form.lossSpeed].percent}/tuần.
            </RoadmapNote>
          ) : liveGainRoadmap ? (
            <RoadmapNote title="Lộ trình tăng cân">
              Dự kiến cần khoảng <Em>{liveGainRoadmap.daysToGoal} ngày</Em> (tương ứng khoảng{" "}
              <Em>{liveGainRoadmap.weeksToGoal} tuần</Em> hoặc <Em>{liveGainRoadmap.monthsToGoal} tháng</Em>)
              để tăng cân đạt mục tiêu với tốc độ an toàn 0.5%/tuần.
            </RoadmapNote>
          ) : result.weeklyLoss !== null ? (
            <div className="rounded-xl px-4 py-3 text-sm bg-slate/5 border border-slate/15 text-ink">
              <span className="font-semibold text-slate">Dự kiến:</span>{" "}
              Với mức thâm hụt này, khách có thể giảm khoảng{" "}
              <span className="font-bold font-mono">{result.weeklyLoss.toFixed(2)} kg</span> trong 1 tuần.
            </div>
          ) : result.weeklyGain !== null ? (
            <div className="rounded-xl px-4 py-3 text-sm bg-slate/5 border border-slate/15 text-ink">
              <span className="font-semibold text-slate">Dự kiến:</span>{" "}
              Với mức thặng dư này, khách có thể tăng khoảng{" "}
              <span className="font-bold font-mono">{result.weeklyGain.toFixed(2)} kg</span> trong 1 tuần.
            </div>
          ) : null}
        </div>
      )}

      {/* ── Meal Plan Section (Bước 3) ── */}
      {result && (
        <MealPlanSection
          result={result}
          liveProtein={macroP}
          liveFat={macroF}
          liveCarbs={macroC}
          liveDer={liveDer}
          clientId={clientId}
          planId={planId}
          initialDays={initialPlan?.days ?? null}
          customFoods={customFoods}
        />
      )}

    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-xs font-semibold uppercase tracking-widest mb-4 text-ink/35">
      {children}
    </h2>
  );
}

/** Segmented control button — active = ink fill (solid) or amber-tint (subtle). */
function SegBtn({
  active, subtle = false, onClick, children,
}: {
  active: boolean; subtle?: boolean; onClick: () => void; children: React.ReactNode;
}) {
  const base = "py-2.5 rounded-xl text-sm font-semibold transition-all active:scale-[0.98] w-full";
  const cls = active
    ? subtle
      ? "border border-amber/40 bg-amber/8 text-amber"
      : "border border-ink bg-ink text-paper"
    : "border border-ink/15 bg-white text-ink/65 hover:text-ink";
  return (
    <button type="button" onClick={onClick} className={`${base} ${cls}`}>
      {children}
    </button>
  );
}

function StatBox({ label, value, sub, highlight = false }: {
  label: string; value: string; sub: string; highlight?: boolean;
}) {
  return (
    <div className={`rounded-xl p-4 ${highlight ? "bg-ink text-paper" : "bg-ink/4 text-ink"}`}>
      <p className={`text-xs font-semibold uppercase tracking-wider ${highlight ? "text-paper/65" : "text-ink/45"}`}>
        {label}
      </p>
      <p className="text-2xl font-bold mt-1 leading-none font-mono tabular-nums">{value}</p>
      <p className={`text-xs mt-1 ${highlight ? "text-paper/55" : "text-ink/40"}`}>{sub}</p>
    </div>
  );
}

function MacroInput({ label, value, onChange }: {
  label: string; value: number; onChange: (val: string) => void;
}) {
  return (
    <div className="rounded-xl p-3 text-center bg-ink/4">
      <p className="text-xs font-semibold uppercase tracking-wider mb-1.5 text-ink/50">{label}</p>
      <input
        type="number" value={value} min={0}
        onChange={(e) => onChange(e.target.value)}
        className="w-full text-center font-bold text-xl leading-none bg-transparent border-0 outline-none p-0 m-0 text-ink font-mono tabular-nums"
        style={{ appearance: "none", WebkitAppearance: "none", MozAppearance: "textfield" }}
      />
      <p className="text-xs font-semibold mt-1 text-ink/40 font-mono">g</p>
    </div>
  );
}

/** Amber inline highlight — used sparingly for the key roadmap figures. */
function Em({ children }: { children: React.ReactNode }) {
  return <span className="font-bold font-mono text-amber">{children}</span>;
}

function RoadmapNote({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl p-4 bg-white border border-ink/10">
      <p className="text-xs font-bold uppercase tracking-widest mb-2 text-amber">{title}</p>
      <p className="text-sm leading-relaxed text-ink/70">{children}</p>
    </div>
  );
}
