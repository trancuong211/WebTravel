# Bản sao lưu dữ liệu demo tổng hợp

- Ngày sao lưu: 2026-12-21 (UTC)
- Nguồn gốc: `origin=synthetic` (dữ liệu demo tổng hợp do nhóm tự soạn, không phải dữ liệu người dùng thật)
- Lý do: giữ bản sao lưu trước khi thay `ai/data/places.csv`, `reviews.csv`, `queries.csv` bằng dữ liệu nhóm tự thu (`origin=team`).
- Gồm: `places.csv`, `reviews.csv`, `queries.csv`, `annotation/reviews_to_label.csv`, `splits/` (bản split cũ của dữ liệu tổng hợp), `api-demo.json` (bản sao `web/backend/data/demo.json`).
- Lưu ý: Dữ liệu tổng hợp được phép dùng cho train, validation/test và báo cáo kỹ thuật; báo cáo phải ghi rõ nguồn synthetic và ngày tạo, không được trình bày như dữ liệu người dùng thật hay kết quả chính thức trên người dùng thật. Các script huấn luyện/đánh giá vẫn yêu cầu `--allow-synthetic` khi gặp dữ liệu này.
