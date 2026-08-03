import { requireStaff } from '@/lib/auth'
import {
  FOOD_TAGS,
  FOOD_TAG_LABELS,
  validateFoodInput,
  type CleanFood,
} from '@/lib/nutrition/foods-db'

export const dynamic = 'force-dynamic'

// ─── Gemini config ────────────────────────────────────────────────────────────
// Giữ độc lập với route sinh thực đơn (/api/nutrition/gemini) để hai tính năng
// không ảnh hưởng lẫn nhau khi cần chỉnh model/budget riêng.

const API_KEYS: string[] = process.env.GEMINI_API_KEYS
  ? process.env.GEMINI_API_KEYS.split(',').map(k => k.trim()).filter(Boolean)
  : []

// Model đọc từ env để đổi không cần sửa code — chính vì Google có thể khoá model
// bất cứ lúc nào (xem chú thích về key bên dưới).
const MODEL = process.env.GEMINI_LOOKUP_MODEL?.trim() || 'gemini-2.5-flash'

const GEMINI_URL =
  `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`

// 429/500/503 = quá tải hoặc hết quota tạm thời → key khác có thể qua.
// 403/404 = KEY NÀY không có quyền dùng model. Quyền truy cập model gắn theo
// từng key: key đời cũ (AIzaSy...) còn được dùng gemini-2.5-flash, còn key đời
// mới (AQ...) bị Google trả 404 "no longer available to new users". Vì vậy 404
// cũng phải xoay sang key kế tiếp thay vì throw ngay, nếu không chỉ cần key đầu
// tiên trong danh sách là key mới thì hỏng cả lượt tra dù các key sau vẫn dùng được.
function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 500 || status === 503
    || status === 403 || status === 404
}

async function callGemini(prompt: string, systemInstruction: string): Promise<string> {
  if (API_KEYS.length === 0) {
    throw new Error('Chưa cấu hình GEMINI_API_KEYS trong .env.local')
  }
  let lastStatus = 0
  for (let i = 0; i < API_KEYS.length; i++) {
    const key = API_KEYS[i]
    let response: Response
    try {
      response = await fetch(`${GEMINI_URL}?key=${key}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemInstruction }] },
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.3,
            // Model 2.5 mặc định "suy nghĩ" trước khi trả lời và thought token ĂN VÀO
            // maxOutputTokens → với budget nhỏ, JSON bị cắt giữa dòng và parse lỗi
            // 100% lượt tra cứu. Tra cứu dinh dưỡng không cần suy luận nhiều bước nên
            // tắt hẳn thinking: nhanh hơn, rẻ hơn và luôn đủ chỗ cho 6 kết quả.
            thinkingConfig: { thinkingBudget: 0 },
            maxOutputTokens: 2048,
          },
        }),
      })
    } catch {
      continue // key/mạng lỗi → thử key kế tiếp
    }
    if (isRetryableStatus(response.status)) {
      lastStatus = response.status
      continue
    }
    if (!response.ok) {
      const bodyText = await response.text()
      throw new Error(`Gemini API lỗi HTTP ${response.status}: ${bodyText}`)
    }
    const data = (await response.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[]
    }
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text
    if (!text) throw new Error('Gemini không trả về nội dung hợp lệ')
    return text
  }
  // 404/403 ở đây nghĩa là KHÔNG key nào có quyền dùng model — báo rõ để khỏi
  // mất công đi tìm quota, vì cách sửa hoàn toàn khác (đổi key hoặc đổi model).
  if (lastStatus === 404 || lastStatus === 403) {
    throw new Error(
      `Không key nào có quyền dùng model "${MODEL}". Dùng API key đời cũ (AIzaSy...) ` +
      `hoặc đặt GEMINI_LOOKUP_MODEL sang model khác trong .env.local.`,
    )
  }
  throw new Error(
    `Tất cả ${API_KEYS.length} key đều không khả dụng (lỗi cuối: HTTP ${lastStatus}). Thử lại sau.`,
  )
}

/** Gemini đôi khi bọc JSON trong ```json … ``` dù đã yêu cầu responseMimeType. */
function stripFence(raw: string): string {
  let s = raw.trim()
  if (s.startsWith('```')) {
    s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
  }
  return s
}

const TAG_GUIDE = FOOD_TAGS.map(t => `"${t}" (${FOOD_TAG_LABELS[t]})`).join(', ')

const SYSTEM_INSTRUCTION = `Bạn là chuyên gia dinh dưỡng kiêm cơ sở dữ liệu thực phẩm Việt Nam.
Người dùng nhập tên/mô tả một món ăn hoặc nguyên liệu. Hãy trả về danh sách tối đa 6 thực phẩm PHÙ HỢP NHẤT (ưu tiên món phổ biến ở Việt Nam), mỗi món kèm chỉ số dinh dưỡng TRÊN 100g phần ăn được.

QUY TẮC:
- Chỉ số là số thực dương, tính trên 100g (đồ uống tính trên 100ml). Ước lượng hợp lý theo dữ liệu dinh dưỡng chuẩn.
- "tag" PHẢI là đúng một trong: ${TAG_GUIDE}.
- "name": tên tiếng Việt. "nameEn": tên tiếng Anh (nếu có).
- Với thực phẩm đếm theo quả/cái (vd trứng, chuối) mới điền "unit" (đơn vị tiếng Việt như "quả", "cái") và "gramsPerUnit" (khối lượng trung bình 1 đơn vị, gram). Còn lại BỎ TRỐNG 2 trường này.
- Nếu không tìm ra món phù hợp, trả về mảng rỗng.

Trả về DUY NHẤT JSON đúng cấu trúc:
{"results":[{"name":"...","nameEn":"...","calories":0,"protein":0,"fat":0,"carbs":0,"fiber":0,"tag":"...","unit":null,"gramsPerUnit":null}]}`

/**
 * POST /api/foods/lookup
 * Body: { query: string }
 * Tra cứu dinh dưỡng /100g bằng Gemini. Không ghi gì xuống DB — chỉ trả kết quả
 * đã lọc qua đúng bộ quy tắc dùng lúc lưu, để người dùng chọn rồi mới POST /api/foods.
 */
export async function POST(request: Request) {
  try {
    await requireStaff()
  } catch {
    return Response.json({ error: 'Forbidden' }, { status: 403 })
  }

  let query = ''
  try {
    const body = (await request.json()) as { query?: unknown }
    query = typeof body.query === 'string' ? body.query.trim() : ''
  } catch {
    return Response.json({ error: 'Dữ liệu không hợp lệ' }, { status: 400 })
  }
  if (!query) {
    return Response.json({ error: 'Vui lòng nhập tên món cần tra cứu' }, { status: 400 })
  }
  if (query.length > 120) {
    return Response.json({ error: 'Từ khoá quá dài' }, { status: 400 })
  }

  try {
    const raw = await callGemini(`Tra cứu dinh dưỡng cho: "${query}"`, SYSTEM_INSTRUCTION)
    let parsed: unknown
    try {
      parsed = JSON.parse(stripFence(raw))
    } catch {
      return Response.json(
        { error: 'Không đọc được kết quả từ AI, vui lòng thử lại' },
        { status: 502 },
      )
    }

    const rawResults = Array.isArray((parsed as { results?: unknown })?.results)
      ? (parsed as { results: unknown[] }).results
      : []

    // Chỉ giữ kết quả hợp lệ (validate bằng cùng bộ quy tắc lúc lưu).
    const results: CleanFood[] = []
    for (const item of rawResults) {
      if (!item || typeof item !== 'object') continue
      const v = validateFoodInput(item as Record<string, unknown>)
      if ('food' in v) results.push(v.food)
      if (results.length >= 6) break
    }

    return Response.json({ results })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Lỗi không xác định khi tra cứu'
    return Response.json({ error: message }, { status: 500 })
  }
}
