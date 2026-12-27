# Nguồn dữ liệu

Mỗi nguồn một mục. Chưa có mục thì chưa nạp dữ liệu. Điều khoản chép nguyên văn, không tóm tắt. Chỗ chưa biết ghi `unknown`.

## <tên nguồn>
- origin: team | public | synthetic
- Nơi tải: <địa chỉ trang>
- Ngày tải: <ngày>
- Người tải: <tên>
- Cách lấy: <tải trực tiếp / ký thỏa thuận / nhóm tự thu>
- Điều khoản (nguyên văn): <dán vào đây>
- Cách trích dẫn: <chép vào đây>
- Hạn chế: <ví dụ: chỉ nghiên cứu, không commit, không phân phối lại>
- File thỏa thuận đã ký (nếu có): <đường dẫn nội bộ, không commit>

## synthetic-demo
- origin: synthetic
- Nơi tải: nội bộ (dữ liệu tự soạn, không lấy từ dịch vụ ngoài)
- Ngày tải: 2026-12-19
- Người tải: nhóm
- Cách lấy: nhóm tự soạn
- Điều khoản (nguyên văn): CC0-1.0 (theo metadata hiện có trong `web/backend/data/demo.json` và `ai/data/README.md`)
- Cách trích dẫn: Dữ liệu demo tổng hợp của nhóm, không trích dẫn như dữ liệu thực tế
- Hạn chế: Dữ liệu tổng hợp được phép dùng cho train, validation/test và báo cáo kỹ thuật; báo cáo phải ghi rõ nguồn synthetic và ngày tạo, không được trình bày như dữ liệu người dùng thật hay kết quả chính thức trên người dùng thật
- File thỏa thuận đã ký (nếu có): không có

## nhóm tự thu
- origin: team
- Giấy phép: unknown (nhóm chưa chốt; cập nhật khi có quyết định)
- Nơi tải: nội bộ (file CSV nhập tay, không qua dịch vụ bên ngoài)
- Ngày tải: 2026-12-26
- Người tải: Cường
- Cách lấy: nhóm nhập tay đánh giá của người đã đồng ý sử dụng vào file CSV nội bộ
- Điều khoản (nguyên văn): Tôi đã đọc và hiểu mục đích của hoạt động thu thập đánh giá này. Tôi tự nguyện đồng ý cho phép nhóm thực hiện đồ án sử dụng nội dung đánh giá của tôi (đã ẩn danh, không có thông tin cá nhân) để xây dựng, kiểm thử và đánh giá mô hình AI về phân loại cảm xúc và thẻ cho các địa điểm du lịch Hà Nội. Tôi hiểu rằng mình không cần cung cấp tên, email, số điện thoại hay thông tin nhận dạng cá nhân nào; dữ liệu chỉ được dùng cho mục đích học tập/nghiên cứu trong đồ án, không dùng cho mục đích thương mại và chỉ được báo cáo dưới dạng tổng hợp hoặc trích dẫn ẩn danh. Tôi có thể dừng trả lời bất cứ lúc nào trước khi gửi; sau khi gửi, vì dữ liệu không chứa thông tin nhận dạng nên nhóm không thể xác định để xóa riêng một câu trả lời.
- Cách trích dẫn: Dữ liệu khảo sát do nhóm tự thu, trích dẫn ẩn danh trong báo cáo đồ án
- Hạn chế: Chỉ dùng cho mục đích học tập/nghiên cứu của đồ án; không dùng cho mục đích thương mại; không đăng lại nguyên văn câu trả lời
- File thỏa thuận đã ký (nếu có): không có; lời đồng ý được tích hợp trong biểu mẫu
