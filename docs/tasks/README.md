# Danh sách task

A: trưởng nhóm, backend · B: frontend, phân tích · C: AI và dữ liệu

Làm theo thứ tự phụ thuộc. Xong task thì đổi trạng thái thành ✅.

| Task | Tên | Người | Tuần | Phụ thuộc | Trạng thái |
|---|---|---|---|---|---|
| [001](001.md) | Khung dự án | A | 1–3 | Không | ✅ |
| [002](002.md) | Tài khoản và phân quyền | A | 4–6 | 001 | ✅ |
| [003](003.md) | Giao diện nền và đăng nhập | B | 4–6 | 002 | ✅ |
| [004](004.md) | Địa điểm và duyệt | A | 6–8 | 002 | ✅ |
| [005](005.md) | Giao diện địa điểm | B | 6–8 | 003, 004 | ✅ |
| [006](006.md) | Dữ liệu và gán nhãn | C | 3–8 | 001 | ⬜ |
| [007](007.md) | Mô hình cơ sở và PhoBERT | C | 8–11 | 006 | ⬜ |
| [008](008.md) | Đặt chỗ | A | 9–11 | 004 | ✅ |
| [009](009.md) | Đánh giá, đặt chỗ, quản trị trên web | B | 9–11 | 005, 008 | ✅ |
| [010](010.md) | Dịch vụ AI | C | 12 | 007 | ✅ |
| [011](011.md) | Gợi ý và tìm kiếm ngữ nghĩa | C | 12–13 | 010 | ✅ |
| [012](012.md) | Kiểm thử và triển khai | A, B, C | 14–16 | 009, 011 | ⬜ |

Ghi chú trạng thái:
- TASK-006: quy tắc `origin`, mục trong `ai/data/SOURCES.md`, script chặn dữ liệu tổng hợp khi thiếu cờ và kiểm tra không chứa dữ liệu hạn chế đã cập nhật; dữ liệu demo tổng hợp đã có split khóa. Chưa có dữ liệu `origin=team` thật nên mục "tập test chỉ chứa origin=team" chưa đạt; với phạm vi học tập/demo có thể dùng báo cáo kỹ thuật trên `origin=synthetic`, nhưng không đánh dấu ✅ cho yêu cầu dữ liệu thật.
- TASK-007: hai mô hình cơ sở TF-IDF + Logistic Regression, TF-IDF + Linear SVM và PhoBERT (`vinai/phobert-base`) đã huấn luyện/đánh giá trên cùng split tổng hợp đã khóa; báo cáo có nguồn dữ liệu, ngày tạo và cảnh báo synthetic. Đây là kết quả kỹ thuật phục vụ học tập/demo, không phải kết quả chính thức trên người dùng thật; chưa đánh dấu ✅ cho đến khi có đánh giá chính thức trên dữ liệu `origin=team` (hoặc có xác nhận phạm vi khác từ giảng viên).
- TASK-012: kịch bản ba vai trò (test `web/backend/tests/e2e-flow.test.js`) và hướng dẫn cài đặt (`README.md`) đã xong. Còn hai mục cần người thật: hai người chấm độc lập Precision@5/NDCG@5 cho ablation (bảng chấm đã xuất sẵn trong `ai/data/evaluation/`, báo cáo `ai/reports/ablation.md` đang chờ điểm) và tỷ lệ chấp nhận thẻ AI từ dữ liệu thao tác thật trong `tag_suggestions` (script và báo cáo đã có, hiện báo cáo ghi "chưa có dữ liệu" vì DB demo chưa có bản ghi nào).
