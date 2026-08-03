-- =============================================================================
-- 015_add_body_weights.sql
-- "Cân nặng" — theo dõi tiến độ cân nặng của học viên (vẽ biểu đồ).
--
-- Model:
--   • Mỗi dòng = một lần cân (một ngày) của một học viên.
--   • HLV nhập trong hồ sơ học viên; UNIQUE(profile_id, recorded_on) → mỗi ngày
--     một số (upsert ghi đè khi nhập lại cùng ngày).
--   • Đường "mục tiêu" trên biểu đồ lấy từ thực đơn đã lưu (client.targetWeight),
--     không lưu ở đây.
--
-- Quyền đọc: admin, người nhập (created_by), chính học viên, hoặc HLV đã tạo học
-- viên đó. Ghi đi qua service-role sau khi API đã requireStaff + kiểm sở hữu.
--
-- Chạy MỘT LẦN trong Supabase SQL editor.
-- =============================================================================

CREATE TABLE IF NOT EXISTS body_weights (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id   UUID NOT NULL REFERENCES profiles (id) ON DELETE CASCADE,
  recorded_on  DATE NOT NULL,
  weight_kg    NUMERIC(5,1) NOT NULL,
  note         TEXT,
  created_by   UUID REFERENCES profiles (id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (profile_id, recorded_on)
);

CREATE INDEX IF NOT EXISTS body_weights_profile_idx
  ON body_weights (profile_id, recorded_on);

ALTER TABLE body_weights ENABLE ROW LEVEL SECURITY;

-- Đọc: admin, học viên xem của mình, hoặc HLV xem học viên do mình tạo / mình nhập.
DROP POLICY IF EXISTS "Read own or coached body weights" ON body_weights;
CREATE POLICY "Read own or coached body weights"
  ON body_weights FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR profile_id = auth.uid()
    OR created_by = auth.uid()
    OR profile_id IN (SELECT id FROM profiles WHERE created_by = auth.uid())
  );

-- Ghi: admin, hoặc staff nhập cho học viên do mình tạo.
DROP POLICY IF EXISTS "Staff insert body weights" ON body_weights;
CREATE POLICY "Staff insert body weights"
  ON body_weights FOR INSERT TO authenticated
  WITH CHECK (
    public.is_admin()
    OR (public.is_staff() AND profile_id IN (SELECT id FROM profiles WHERE created_by = auth.uid()))
  );

DROP POLICY IF EXISTS "Owner or admin update body weights" ON body_weights;
CREATE POLICY "Owner or admin update body weights"
  ON body_weights FOR UPDATE TO authenticated
  USING (public.is_admin() OR created_by = auth.uid())
  WITH CHECK (public.is_admin() OR created_by = auth.uid());

DROP POLICY IF EXISTS "Owner or admin delete body weights" ON body_weights;
CREATE POLICY "Owner or admin delete body weights"
  ON body_weights FOR DELETE TO authenticated
  USING (public.is_admin() OR created_by = auth.uid());
