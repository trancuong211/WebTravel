# Kiến trúc

React → Node API (`/api`) → PostgreSQL + pgvector
Node API → FastAPI (nội bộ, không mở ra ngoài)

- Node giữ toàn bộ nghiệp vụ, phân quyền, lọc và xếp hạng. FastAPI chỉ chạy mô hình, không truy cập database.
- Xác thực bằng JWT trong cookie httpOnly, SameSite=Lax.
- Gọi AI có timeout 5 giây. Đánh giá chưa phân tích có `sentiment = NULL` và được xử lý lại sau.
- Embedding tính lại khi tên, mô tả hoặc thẻ thay đổi.
- Khoảng cách tính bằng công thức haversine.
- Tìm theo từ khóa dùng `unaccent` và `pg_trgm` để khớp tiếng Việt không dấu; đây cũng là phương án dự phòng khi AI lỗi.
- Kết quả similar và search kèm đối tượng `explain` (xem `docs/ai-spec.md`).
- Schema thay đổi qua migration (node-pg-migrate). Migration đầu tiên được tạo từ `docs/database.sql`.

Quy ước phản hồi: `docs/api-conventions.md`. Quyết định chi tiết: `docs/decisions.md`.

## API nội bộ của FastAPI
| Endpoint | Vào | Ra |
|---|---|---|
| POST /predict/tags | `{"text": str}` | `{"tags": [{"slug": str, "score": float}]}` |
| POST /predict/sentiment | `{"text": str}` | `{"label": "positive|neutral|negative", "score": float}` |
| POST /embed | `{"text": str, "kind": "query|passage"}` | `{"vector": [768 số]}` |
| GET /health | | `{"status": "ok"}` |

Mọi endpoint, trừ `/health`, yêu cầu header `X-Internal-Key`.

Khi `AI_MOCK=1`, FastAPI trả kết quả giả cố định kèm header `X-AI-Mock: 1`. Chỉ dùng khi phát triển và test.
