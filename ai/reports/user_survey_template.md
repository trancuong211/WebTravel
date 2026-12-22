# Mẫu khảo sát người dùng (chưa thực hiện)

> **Trạng thái:** mẫu biểu mẫu, **chưa có kết quả**. Cần 5–10 người thật thực hiện theo
> `docs/evaluation.md` mục 2. Không điền số liệu giả vào tệp này.

## Mục tiêu

So sánh danh sách gợi ý của cấu hình B (embedding) và cấu hình E (embedding + thẻ + cảm xúc
+ khoảng cách) cho cùng một truy vấn có vị trí, người tham gia không biết danh sách nào là B/E.

## Cách thực hiện

1. Chọn 5–10 truy vấn có `lat/lng` trong `ai/data/queries.csv`.
2. Với mỗi truy vấn, lấy top 5 của cấu hình B và E từ `ai/data/evaluation/hidden_mapping.json`
   (hoặc chạy lại `python ai/scripts/ablation_eval.py` khi `AI_MOCK=0`).
3. Hiển thị hai danh sách theo thứ tự ngẫu nhiên, ẩn tên cấu hình; chỉ hiện tên và mô tả địa điểm.
4. Người tham gia chọn danh sách họ thích hơn (B, E hoặc hòa) và ghi lý do ngắn.

## Phiếu ghi

| Người tham gia | Truy vấn | Danh sách bên trái (ẩn) | Danh sách bên phải (ẩn) | Chọn | Lý do ngắn |
|---|---|---|---|---|---|
|  |  |  |  |  |  |

## Tổng hợp (chỉ điền sau khi có phiếu thật)

- Số người tham gia: chưa có
- Số phiếu: chưa có
- Số người chọn B: chưa có
- Số người chọn E: chưa có
- Số người chọn hòa: chưa có
- Nhận xét định tính: chưa có
