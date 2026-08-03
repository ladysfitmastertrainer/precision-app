-- =============================================================================
-- 017_add_custom_foods.sql
-- "Thư viện món ăn" — món do HLV/Quản trị tự thêm, dùng chung cho cả app.
--
-- Model:
--   • Món GỐC (526 món từ VTN_FCT_2007) vẫn nằm trong code tại
--     src/lib/nutrition/foods-data.ts — app khởi động không cần round-trip DB.
--   • Bảng này CHỈ chứa món tự thêm (custom). Client nạp lúc runtime rồi gộp
--     vào ô tìm nguyên liệu ở trình thiết kế thực đơn.
--   • Chỉ số dinh dưỡng luôn tính TRÊN 100g phần ăn được (đồ uống: 100ml).
--   • unit + grams_per_unit đi theo cặp, dùng cho món đếm theo quả/cái
--     (vd trứng: unit='quả', grams_per_unit=55).
--
-- Quyền:
--   • Đọc: mọi người đã đăng nhập (học viên cũng xem được thực đơn có món này).
--   • Thêm: staff tự đặt created_by = chính mình.
--   • Xoá: admin, hoặc chính người đã thêm.
--   Không có UPDATE — sửa món = xoá rồi thêm lại, giữ lịch sử đơn giản.
--
--   Lưu ý: API ghi qua service-role SAU KHI đã requireStaff() (giống
--   /api/nutrition/plans), vì SQL is_staff() chỉ tính admin/coach trong khi
--   requireStaff() cho phép cả tài khoản Trải nghiệm còn hiệu lực. Các policy
--   ghi dưới đây là lớp phòng vệ thứ hai cho client thường; quyền sở hữu khi
--   xoá được kiểm trực tiếp trong route DELETE /api/foods/[id].
--
-- Chạy MỘT LẦN trong Supabase SQL editor.
-- =============================================================================

CREATE TABLE IF NOT EXISTS custom_foods (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name           TEXT NOT NULL,
  name_en        TEXT,
  -- Macro trên 100g / 100ml.
  calories       DOUBLE PRECISION NOT NULL,
  protein        DOUBLE PRECISION NOT NULL,
  fat            DOUBLE PRECISION NOT NULL,
  carbs          DOUBLE PRECISION NOT NULL,
  fiber          DOUBLE PRECISION,
  -- Đơn vị đếm (vd 'quả') + khối lượng quy đổi 1 đơn vị (g). Đi theo cặp.
  unit           TEXT,
  grams_per_unit DOUBLE PRECISION,
  -- Nhóm thực phẩm, khớp type FoodTag trong foods-data.ts.
  tag            TEXT NOT NULL,
  created_by     UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Cặp unit/grams_per_unit phải cùng có hoặc cùng không.
  CONSTRAINT custom_foods_unit_pair CHECK (
    (unit IS NULL AND grams_per_unit IS NULL)
    OR (unit IS NOT NULL AND grams_per_unit IS NOT NULL AND grams_per_unit > 0)
  ),
  CONSTRAINT custom_foods_tag_valid CHECK (
    tag IN ('starch','protein','veggie','fruit','fat','dairy',
            'meal','junk','coffee','condiment','softdrink','beverage','alcohol')
  )
);

-- Chặn trùng tên bất kể hoa/thường hay khoảng trắng thừa.
CREATE UNIQUE INDEX IF NOT EXISTS custom_foods_name_key
  ON custom_foods (lower(btrim(name)));

-- Liệt kê thư viện, mới nhất trước.
CREATE INDEX IF NOT EXISTS custom_foods_created_idx
  ON custom_foods (created_at DESC);

-- ── Row-level security ────────────────────────────────────────────────────────
ALTER TABLE custom_foods ENABLE ROW LEVEL SECURITY;

-- Đọc: mọi tài khoản đã đăng nhập — thư viện là tài nguyên dùng chung.
DROP POLICY IF EXISTS "Anyone signed in can read custom foods" ON custom_foods;
CREATE POLICY "Anyone signed in can read custom foods"
  ON custom_foods FOR SELECT TO authenticated
  USING (true);

-- Thêm: staff, và phải tự nhận là người tạo.
DROP POLICY IF EXISTS "Staff insert custom foods" ON custom_foods;
CREATE POLICY "Staff insert custom foods"
  ON custom_foods FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() OR (public.is_staff() AND created_by = auth.uid()));

-- Xoá: admin hoặc chính người đã thêm.
DROP POLICY IF EXISTS "Owner or admin delete custom foods" ON custom_foods;
CREATE POLICY "Owner or admin delete custom foods"
  ON custom_foods FOR DELETE TO authenticated
  USING (public.is_admin() OR created_by = auth.uid());
