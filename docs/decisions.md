# Quyết định thiết kế

Các điểm đã chốt để agent không tự đoán. Muốn đổi thì hỏi người trước.

| # | Vấn đề | Quyết định |
|---|---|---|
| 1 | Cấu trúc phản hồi | Theo `docs/api-conventions.md` |
| 2 | Ghi `tag_suggestions` | Owner tạo nháp trước nên `place_id` bắt buộc khi gợi ý thẻ. Mỗi lần gợi ý ghi đè điểm và đặt lại `accepted = NULL`. Khi owner gửi duyệt, đặt `accepted` theo thẻ cuối cùng so với lần gợi ý gần nhất. Không giữ lịch sử |
| 3 | Xử lý lại sentiment NULL | Node chạy tác vụ nền khi khởi động và mỗi 5 phút, lấy tối đa 50 đánh giá chưa có cảm xúc, ẩn hay không đều xử lý |
| 4 | `/similar` khi AI lỗi | `/similar` không gọi AI, chỉ dùng embedding đã lưu. Nếu địa điểm chưa có embedding thì trả địa điểm cùng thẻ nhiều nhất, `fallback: true`. `/search` lỗi AI thì tìm theo từ khóa, `fallback: true`. Khi fallback, `explain` chỉ có các trường tính được, trường khác là null |
| 5 | Quyền xem và đánh giá | Thêm `GET /api/owner/places/{id}` và `GET /api/admin/places/{id}` xem mọi trạng thái. Đánh giá và đặt chỗ chỉ áp dụng cho địa điểm `approved`. Không bắt buộc đã đặt chỗ mới được đánh giá (ghi vào phần hạn chế) |
| 6 | Đặt chỗ | Không giới hạn sức chứa. `completed` cập nhật khi đọc danh sách: `confirmed` có `visit_date` trước hôm nay thì thành `completed`. Owner chỉ xử lý yêu cầu `pending`, không từ chối yêu cầu đã `confirmed` |
| 7 | Tham số | `limit` mặc định 20, tối đa 50; `tag` nhận nhiều slug cách nhau bằng dấu phẩy, khớp bất kỳ thẻ nào; `/api/search` thiếu `q` hoặc rỗng trả 400; `/api/admin/places` mặc định `status=pending`, `/api/admin/users` lọc được theo `role` |
| 8 | Seed | 15 thẻ ban đầu nằm trong migration đầu tiên (dữ liệu tham chiếu); thẻ `luu-tru` thêm bằng migration mới. `seed:demo` chỉ nạp người dùng, địa điểm, đánh giá demo, chạy lại không nhân đôi (khóa theo `source`). Admin tạo bằng `seed:admin` từ biến môi trường |
| 9 | AI_MOCK | Chỉ dùng khi phát triển và test. Mock trả header `X-AI-Mock: 1`. Script huấn luyện và đánh giá phải dừng nếu `AI_MOCK=1`. Không báo cáo số liệu từ mock |
| 10 | Bảo mật | JWT sống 7 ngày. Chỉ nhận thay đổi dữ liệu với `Content-Type: application/json` (cùng SameSite=Lax chống CSRF). Giới hạn đăng nhập 10 lần mỗi 15 phút cho mỗi IP và email. Mật khẩu từ 8 ký tự, có chữ và số. Tối đa 10 URL ảnh, chỉ http(s), mỗi URL tối đa 500 ký tự. Node gọi FastAPI kèm header `X-Internal-Key` lấy từ `.env`, FastAPI không mở cổng ra ngoài. Bật helmet và CORS chỉ cho địa chỉ web |
| 11 | Thẻ mới do admin thêm | Dùng thủ công được, AI không dự đoán thẻ này. FastAPI trả thẻ nào không còn trong bảng `tags` thì Node bỏ qua. Ghi vào phần hạn chế |
| 12 | Múi giờ | Database lưu thời gian UTC. "Hôm nay" tính theo `Asia/Ho_Chi_Minh`: `(now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date`. `visit_date` chỉ có ngày, không có giờ |
| 13 | Nguồn dữ liệu cảm xúc | Nguồn chính và toàn bộ tập test chính thức trên người dùng thật là đánh giá nhóm tự thu. Dữ liệu tổng hợp được phép dùng cho train, validation/test và báo cáo kỹ thuật theo mục 16. VSFC và VLSP chỉ là dữ liệu bổ trợ cho train, VLSP chỉ dùng sau khi ký thỏa thuận. Chi tiết trong `docs/ai-spec.md` |
| 14 | Dữ liệu hạn chế | Không commit, không đưa vào demo, không gửi lên dịch vụ ngoài khi chưa xác nhận điều khoản. Giấy phép chưa rõ ghi `unknown` |
| 15 | Giá địa điểm | Trường tùy chọn `price_min`, `price_max` (VNĐ, số nguyên không âm, cùng có hoặc cùng null, `price_min <= price_max`). Lọc theo khoảng giao nhau và loại địa điểm chưa có giá; sắp xếp theo giá ưu tiên hơn khoảng cách, địa điểm chưa có giá xếp cuối. Khi sửa, bỏ cả hai trường giá thì giữ nguyên, gửi cả hai null thì xóa |
| 16 | Dữ liệu tổng hợp | Được phép tự tạo đánh giá/dữ liệu tổng hợp (`origin=synthetic`) để train, validation/test và báo cáo kỹ thuật. Bắt buộc ghi rõ nguồn synthetic và ngày tạo; không được trình bày như dữ liệu người dùng thật hoặc kết quả chính thức trên người dùng thật. Nếu không có `team`, `synthetic` được chia 70/15/15 (seed 42) theo địa điểm; nếu có `team`, `val`/`test` chỉ chứa `team` và `synthetic` chỉ vào `train` |
