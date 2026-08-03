import { requireStaff } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/server'
import { FOODS } from '@/lib/nutrition/foods-data'
import {
  getCustomFoods,
  validateFoodInput,
  rowToFoodItem,
  FOOD_COLUMNS,
  type FoodInput,
} from '@/lib/nutrition/foods-db'

export const dynamic = 'force-dynamic'

/**
 * GET /api/foods
 * Danh sách món tự thêm (dùng chung cho cả app) để client gộp vào ô tìm nguyên liệu.
 */
export async function GET() {
  try {
    await requireStaff()
  } catch {
    return Response.json({ error: 'Forbidden' }, { status: 403 })
  }

  const foods = await getCustomFoods()
  return Response.json({ foods })
}

/**
 * POST /api/foods
 * Body: FoodInput (từ kết quả Gemini hoặc form nhập tay)
 * Thêm một món mới vào thư viện chung.
 */
export async function POST(request: Request) {
  let profile
  try {
    profile = await requireStaff()
  } catch {
    return Response.json({ error: 'Forbidden' }, { status: 403 })
  }

  let body: FoodInput
  try {
    body = (await request.json()) as FoodInput
  } catch {
    return Response.json({ error: 'Dữ liệu không hợp lệ' }, { status: 400 })
  }

  const result = validateFoodInput(body)
  if ('error' in result) {
    return Response.json({ error: result.error }, { status: 400 })
  }
  const food = result.food

  // Trùng tên với món gốc trong code → chặn (không được ghi đè món hệ thống).
  const nameLower = food.name.toLowerCase()
  if (FOODS.some(f => f.name.trim().toLowerCase() === nameLower)) {
    return Response.json(
      { error: 'Món này đã có sẵn trong thư viện mặc định' },
      { status: 409 },
    )
  }

  // Ghi qua service-role sau khi đã requireStaff — giống /api/nutrition/plans.
  // Lý do: SQL is_staff() chỉ tính admin/coach, còn requireStaff() cho phép cả
  // tài khoản Trải nghiệm còn hiệu lực; nếu ghi bằng client thường thì HLV trial
  // sẽ bị RLS chặn im lặng. created_by vẫn đặt = chính người gọi nên quyền sở
  // hữu (và policy xoá) vẫn chuẩn.
  const db = createAdminClient()
  const { data, error } = await db
    .from('custom_foods')
    .insert({
      name:           food.name,
      name_en:        food.nameEn,
      calories:       food.calories,
      protein:        food.protein,
      fat:            food.fat,
      carbs:          food.carbs,
      fiber:          food.fiber,
      unit:           food.unit,
      grams_per_unit: food.gramsPerUnit,
      tag:            food.tag,
      created_by:     profile.id,
    })
    .select(FOOD_COLUMNS)
    .single()

  if (error) {
    // 23505 = vi phạm unique index custom_foods_name_key (đã có món cùng tên).
    if (error.code === '23505') {
      return Response.json(
        { error: 'Đã có món khác cùng tên trong thư viện' },
        { status: 409 },
      )
    }
    return Response.json(
      { error: 'Không lưu được món ăn, vui lòng thử lại' },
      { status: 500 },
    )
  }

  return Response.json({ ok: true, food: rowToFoodItem(data) })
}
