# Quy ước API

- Mọi phản hồi là JSON. Lỗi: `{"error": "thông báo tiếng Việt"}` với mã 400, 401, 403, 404, 409, 429.
- Danh sách: `{"items": [...], "page": 1, "limit": 20, "total": 134}`.
- Thời gian trả về dạng ISO 8601 UTC; `visit_date` dạng `YYYY-MM-DD`.
- Không trả `password_hash`, `embedding` ra ngoài.

## Đối tượng
**User**: `id, email, full_name, role, is_active`

**PlaceSummary**: `id, name, address, latitude, longitude, thumbnail, tags[{slug,name}], avg_rating, review_count, distance_km|null`

**Place** (chi tiết): PlaceSummary + `description, images[url], status, reject_reason`. `status` và `reject_reason` chỉ trả cho owner của địa điểm và admin.

**Review**: `id, place_id, user{id,full_name}, rating, content, sentiment|null, created_at`

**Booking**: `id, place{id,name}, user{id,full_name}, visit_date, guests, note, status, created_at`

**RankedPlace**: PlaceSummary + `explain`, kết quả của `/similar` và `/search`, kèm `fallback` ở cấp ngoài cùng cùng với `items`.

**Explain**: `similarity|null, tag_overlap|null, shared_tags[], sentiment|null, distance_km|null, score|null`

**Stats** (`/api/admin/stats`): `users_by_role, places_by_status, bookings_by_status, reviews_by_sentiment`
