# Tỷ lệ chấp nhận thẻ AI

Sinh lúc 2026-12-19T14:14:23.760Z bởi `web/backend/scripts/tag-acceptance.js`.

## Nguồn và quy ước

- Đọc trực tiếp bảng `tag_suggestions` trong PostgreSQL tại thời điểm chạy.
- `accepted = TRUE`: chủ địa điểm chọn thẻ AI đã gợi ý; `FALSE`: không chọn; `NULL`: chưa lưu/gửi duyệt sau lần gợi ý gần nhất (không tính vào mẫu số).
- Tỷ lệ chấp nhận = `accepted / (accepted + rejected)`; tính chung và theo từng thẻ.
- **Lưu ý dữ liệu:** mọi bản ghi hiện có trong DB đều được tính, kể cả dữ liệu demo/kiểm thử. Chỉ diễn giải là hành vi người dùng thật khi DB chứa dữ liệu sản xuất thực tế.

## Tổng hợp

| Chỉ số | Giá trị |
|---|---|
| Tổng số gợi ý đã ghi | 0 |
| Đã có quyết định (chọn + không chọn) | 0 |
| Chọn (accepted = TRUE) | 0 |
| Không chọn (accepted = FALSE) | 0 |
| Chưa có quyết định (accepted IS NULL) | 0 |
| **Tỷ lệ chấp nhận chung** | **chưa có dữ liệu** |

## Theo từng thẻ

Chưa có bản ghi `tag_suggestions` nào trong cơ sở dữ liệu.

**Chưa có tỷ lệ chấp nhận** vì chưa có bản ghi nào được chủ địa điểm lưu/gửi duyệt sau khi gợi ý thẻ.

