# Yêu cầu

## Chức năng
| Mã | Vai trò | Yêu cầu |
|---|---|---|
| FR-01 | Tất cả | Đăng ký (tourist, owner), đăng nhập bằng email và mật khẩu (từ 8 ký tự). Admin tạo bằng script seed |
| FR-02 | Owner | Tạo, sửa địa điểm và ảnh (URL); gửi duyệt |
| FR-03 | Owner | Nhận thẻ gợi ý từ mô tả, tự chọn thẻ cuối cùng |
| FR-04 | Admin | Duyệt hoặc từ chối (kèm lý do) địa điểm |
| FR-05 | Admin | Khóa tài khoản, quản lý thẻ, ẩn đánh giá, xem thống kê |
| FR-06 | Khách | Xem và lọc địa điểm đã duyệt theo từ khóa, thẻ, khoảng cách, khoảng giá; sắp xếp theo giá |
| FR-07 | Khách | Tìm bằng câu mô tả tự nhiên |
| FR-08 | Khách | Xem địa điểm tương tự |
| FR-09 | Tourist | Đánh giá 1–5 sao kèm nhận xét; mỗi người một đánh giá cho một địa điểm |
| FR-10 | Hệ thống | Phân tích cảm xúc đánh giá sau khi lưu |
| FR-11 | Tourist | Gửi, theo dõi, hủy yêu cầu đặt chỗ |
| FR-12 | Owner | Xác nhận hoặc từ chối yêu cầu của địa điểm mình |
| FR-13 | Khách | Xem lý do một địa điểm được gợi ý (độ tương đồng, thẻ chung, cảm xúc, khoảng cách) |

## Quy tắc nghiệp vụ
- Địa điểm: draft → pending → approved hoặc rejected. Sửa mô tả địa điểm đã duyệt thì quay về pending.
- Giá địa điểm (VNĐ): `price_min`, `price_max` là số nguyên không âm, gửi cùng nhau hoặc cùng bỏ trống; nếu có thì `price_min <= price_max`; `0` nghĩa là miễn phí. Lọc theo khoảng giá giao nhau, bỏ địa điểm chưa có giá. Sắp xếp `price_asc` theo `price_min`, `price_desc` theo `price_max`, địa điểm chưa có giá xếp cuối và ưu tiên hơn sắp xếp theo khoảng cách. Giao diện hiển thị “Chưa có thông tin giá” khi thiếu; “Miễn phí” khi cả hai bằng 0; một mức `50.000 ₫` khi hai giá bằng nhau; khoảng `100.000 – 200.000 ₫` khi hai giá khác nhau; cận dưới 0 hiển thị “Miễn phí – … ₫”. Bộ lọc giá có thể chỉ gửi `price_min`, chỉ gửi `price_max` hoặc gửi cả hai; nếu gửi cả hai thì `price_min <= price_max`.
- Đặt chỗ: pending → confirmed hoặc rejected. Tourist hủy được khi pending hoặc confirmed. Confirmed đã qua ngày đến thì thành completed.
- Ngày đến không được ở quá khứ (giờ Việt Nam). Số khách từ 1 đến 50.
- Lỗi AI không được chặn việc lưu địa điểm hay đánh giá. Khi AI không sẵn sàng, giao diện hiện thông báo nhẹ và tìm kiếm quay về lọc theo từ khóa.
- Mỗi lần gợi ý thẻ được ghi vào `tag_suggestions`; khi owner lưu hoặc gửi duyệt, cập nhật `accepted` theo thẻ được chọn.

- Tourist không cần đã đặt chỗ mới được đánh giá. Đây là hạn chế đã biết.
- Admin thêm thẻ mới thì AI không dự đoán thẻ đó. Đây là hạn chế đã biết.

## Phi chức năng
- Bảo mật theo `docs/decisions.md` mục 10.
- Tìm kiếm phản hồi dưới 2 giây với 500 địa điểm.
- Giao diện dùng được từ màn hình rộng 360px.
- Chỉ lấy vị trí khi người dùng đồng ý.

## Ngoài phạm vi
Thanh toán, ứng dụng di động riêng, đa ngôn ngữ, chatbot.
