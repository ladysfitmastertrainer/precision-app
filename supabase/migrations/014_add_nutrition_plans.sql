-- =============================================================================
-- 014_add_nutrition_plans.sql
-- "Thực đơn dinh dưỡng" — kế hoạch ăn do HLV thiết kế, gắn theo từng học viên.
--
-- Model:
--   • Mỗi dòng = một thực đơn (tối đa 7 ngày) cho một học viên (profile_id).
--   • data (jsonb) lưu nguyên payload SharePlan: thông số khách + các ngày
--     (aiMeals / manualFoods) — đủ để render lại cả trang xem & PDF.
--   • share_token: mã ngắn duy nhất để chia sẻ link công khai /n/<token>;
--     trang công khai đọc bằng service-role (bỏ qua RLS) nên khách không cần đăng nhập.
--   • profile_id có thể NULL khi HLV lưu nháp chưa gắn vào học viên cụ thể.
--
-- Quyền:
--   • Đọc: admin, người tạo (author_id), hoặc chính học viên (profile_id = self).
--   • Ghi: admin, hoặc staff là người tạo (author_id = self). (API ghi qua
--     service-role sau khi đã requireStaff, nên trial-HLV cũng lưu được.)
--
-- Chạy MỘT LẦN trong Supabase SQL editor (trên project MỚI dành cho app hợp nhất).
-- =============================================================================

CREATE TABLE IF NOT EXISTS nutrition_plans (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Học viên mà thực đơn này thuộc về (NULL = bản nháp chưa gắn khách).
  profile_id   UUID REFERENCES profiles(id) ON DELETE CASCADE,
  -- HLV đã tạo thực đơn.
  author_id    UUID REFERENCES profiles(id) ON DELETE SET NULL,
  title        TEXT,
  -- Payload SharePlan: { v, client {...}, days [...] }.
  data         JSONB NOT NULL,
  -- Mã link công khai, vd "nguyen-van-a-x7k2p9".
  share_token  TEXT UNIQUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Liệt kê thực đơn theo học viên, mới nhất trước.
CREATE INDEX IF NOT EXISTS nutrition_plans_profile_idx
  ON nutrition_plans (profile_id, created_at DESC);
-- Tra cứu nhanh theo link công khai.
CREATE INDEX IF NOT EXISTS nutrition_plans_token_idx
  ON nutrition_plans (share_token);

-- ── updated_at tự cập nhật ────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.set_nutrition_plans_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_nutrition_plans_updated_at ON nutrition_plans;
CREATE TRIGGER trg_nutrition_plans_updated_at
  BEFORE UPDATE ON nutrition_plans
  FOR EACH ROW EXECUTE FUNCTION public.set_nutrition_plans_updated_at();

-- ── Row-level security ────────────────────────────────────────────────────────
ALTER TABLE nutrition_plans ENABLE ROW LEVEL SECURITY;

-- Đọc: admin, người tạo, hoặc chính học viên sở hữu thực đơn.
DROP POLICY IF EXISTS "Read own or authored nutrition plans" ON nutrition_plans;
CREATE POLICY "Read own or authored nutrition plans"
  ON nutrition_plans FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR author_id = auth.uid()
    OR profile_id = auth.uid()
  );

-- Tạo: admin, hoặc staff tự đặt author_id = chính mình.
DROP POLICY IF EXISTS "Staff insert own nutrition plans" ON nutrition_plans;
CREATE POLICY "Staff insert own nutrition plans"
  ON nutrition_plans FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() OR (public.is_staff() AND author_id = auth.uid()));

-- Sửa: admin hoặc người tạo.
DROP POLICY IF EXISTS "Owner or admin update nutrition plans" ON nutrition_plans;
CREATE POLICY "Owner or admin update nutrition plans"
  ON nutrition_plans FOR UPDATE TO authenticated
  USING (public.is_admin() OR author_id = auth.uid())
  WITH CHECK (public.is_admin() OR author_id = auth.uid());

-- Xoá: admin hoặc người tạo.
DROP POLICY IF EXISTS "Owner or admin delete nutrition plans" ON nutrition_plans;
CREATE POLICY "Owner or admin delete nutrition plans"
  ON nutrition_plans FOR DELETE TO authenticated
  USING (public.is_admin() OR author_id = auth.uid());
