# Du lịch Hà Nội tích hợp AI: hướng dẫn cho agent

Website kết nối du khách và địa điểm du lịch Hà Nội. Ba vai trò: du khách (tourist), chủ địa điểm (owner), quản trị viên (admin).

## Đọc trước khi làm
1. `docs/tasks/README.md` và file task được giao
2. `docs/decisions.md` và `docs/api-conventions.md` (các quyết định đã chốt)
3. `docs/requirements.md`, `docs/architecture.md`
4. Tùy task: `docs/database.sql`, `docs/openapi.yaml`, `docs/ai-spec.md`, `docs/evaluation.md`

## Cấu trúc và công nghệ
- `web/`: backend và giao diện website
  - `web/frontend/`: React + Vite (JavaScript)
  - `web/backend/`: Node.js 22 + Express, `pg`, test bằng Vitest + Supertest
- `ai/`: Python 3.11 + FastAPI, test bằng pytest
- `docs/`, `data/`: tài liệu và dữ liệu hạn chế dùng chung
- PostgreSQL 16 + pgvector, chạy bằng Docker Compose

## Lệnh (TASK-001 phải làm cho các lệnh này chạy được)
- Khởi động: `docker compose up --build`
- Áp dụng migration: `cd web/backend && npm run migrate`
- Nạp dữ liệu demo: `cd web/backend && npm run seed:demo`
- Test API: `cd web/backend && npm test`
- Test web: `cd web/frontend && npm run build`
- Test AI: `cd ai && pytest`

## Quy trình mỗi task
1. Đọc task, nêu kế hoạch ngắn và chờ người duyệt.
2. Chỉ làm đúng phạm vi task. Viết test cho từng tiêu chí hoàn thành.
3. Chạy test, báo cáo kết quả thật, nêu phần chưa làm được.

## Quy tắc
- `docs/database.sql` và `docs/openapi.yaml` là nguồn sự thật. Muốn đổi thì hỏi người trước, rồi sửa tài liệu cùng code.
- Mọi thay đổi schema là một file migration mới trong `web/backend/migrations/` (node-pg-migrate), không sửa migration đã chạy. Sau đó cập nhật `docs/database.sql` cho khớp.
- Dịch vụ AI lỗi hay tắt thì ứng dụng vẫn chạy bình thường.
- SQL luôn dùng tham số, không ghép chuỗi.
- Mật khẩu băm bằng bcrypt. Bí mật đặt trong `.env`, không commit; cập nhật `.env.example`.
- Kiểm tra vai trò và quyền sở hữu ở backend, không chỉ ẩn nút trên giao diện.
- Giao diện và thông báo lỗi bằng tiếng Việt; tên biến, bảng, API bằng tiếng Anh.
- Không sửa tập test đã chốt, không bịa số liệu mô hình; được phép tạo dữ liệu tổng hợp (gồm đánh giá tự tạo) theo quy định tại `docs/ai-spec.md`, phải ghi rõ `origin=synthetic`.
- Dữ liệu: đọc `docs/ai-spec.md` mục Dữ liệu. Dữ liệu tổng hợp (`origin=synthetic`) được phép dùng cho train, validation/test và báo cáo kỹ thuật; báo cáo phải ghi rõ nguồn synthetic, không được trình bày như dữ liệu người dùng thật hay kết quả chính thức trên người dùng thật. Dữ liệu có điều khoản hạn chế (VLSP, VSFC) không commit, không đưa vào dữ liệu demo, không gửi lên dịch vụ ngoài. Chưa có mục trong `ai/data/SOURCES.md` thì không nạp dữ liệu.
- Thiếu điều khoản giấy phép thì ghi `unknown` và hỏi người, không tự điền.
- Mọi file dữ liệu, bảng số liệu và báo cáo phải ghi rõ nguồn (thật hay tổng hợp) và ngày tạo; script huấn luyện và đánh giá phải in cảnh báo rõ ràng và dừng nếu dữ liệu đầu vào là tổng hợp, trừ khi có cờ `--allow-synthetic`.
- Không tự thêm thanh toán, chatbot, đa ngôn ngữ.
- Thiếu thông tin thì hỏi, không tự đoán.
