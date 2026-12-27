# Đặc tả AI

## Dữ liệu (`ai/data/`)

### File và cột
- `places.csv`: id,name,description,tags (phân cách bằng `;`),source,license,origin; có thể có thêm cột tùy chọn `price_min`, `price_max` (VNĐ, số nguyên không âm, phải có đủ cả hai hoặc để trống cả hai, `price_min <= price_max`)
- `reviews.csv`: id,place_id,text,label (positive|neutral|negative),source,license,annotator,origin
- `origin` nhận một trong ba giá trị: `team` (nhóm tự thu), `public` (bộ công khai), `synthetic` (tổng hợp).

### Nguồn dữ liệu, theo thứ tự ưu tiên
1. **Nhóm tự thu (nguồn chính, và là toàn bộ tập test chính thức trên người dùng thật).** Đánh giá về địa điểm Hà Nội, thu qua biểu mẫu có lời đồng ý sử dụng, không thu thông tin cá nhân. Chủ động thu thêm đánh giá trung tính và tiêu cực; mỗi lớp nên chiếm tối thiểu 20%. Mục tiêu đề xuất: 1.000–2.000 đánh giá. Nhóm thống nhất lại con số này với giảng viên.
2. **Bộ công khai bổ trợ (tùy chọn).**
   - UIT-VSFC (phản hồi sinh viên, lệch miền): giấy phép trên Hugging Face ghi là chưa rõ. Chỉ dùng nội bộ cho nghiên cứu, ghi nguyên "unknown" vào `license`, không đăng lại.
   - VLSP 2018 ABSA (nhà hàng, khách sạn): chỉ dùng sau khi nhóm đã ký VLSP Corpus User Agreement. Điều khoản: chỉ nghiên cứu, không dùng trong hệ thống thương mại, không phân phối lại kể cả bản đã chỉnh sửa, công trình công bố phải trích dẫn VLSP.
   - Dữ liệu công khai chỉ đưa vào tập train. Phần còn lại dùng làm phép thử chuyển miền riêng (xem `docs/evaluation.md`).
3. **Dữ liệu tổng hợp (gồm đánh giá tự tạo).** Được phép dùng cho train, validation/test và báo cáo kỹ thuật; phải ghi rõ `origin=synthetic`, nguồn tạo và ngày tạo, không được trình bày như dữ liệu người dùng thật hay kết quả chính thức trên người dùng thật.

### Quy tắc
- Mỗi nguồn có một mục trong `ai/data/SOURCES.md` gồm: tên, nơi tải, ngày tải, người tải, điều khoản chép nguyên văn, cách trích dẫn. Chưa có mục thì không nạp dữ liệu.
- Dữ liệu có điều khoản hạn chế (VLSP, VSFC) nằm trong `data/raw/` và các file dẫn xuất, không commit, không đưa vào `seed:demo`, không gửi lên dịch vụ bên ngoài (gồm agent đám mây, Colab) khi nhóm chưa xác nhận điều khoản cho phép.
- Dữ liệu tổng hợp: script huấn luyện và đánh giá phải in cảnh báo rõ ràng và dừng nếu gặp `origin=synthetic`, trừ khi có cờ `--allow-synthetic`. Được phép dùng cho train, validation/test và báo cáo kỹ thuật; báo cáo phải ghi rõ `origin=synthetic`, nguồn tạo và ngày tạo, không được trình bày như dữ liệu người dùng thật hay kết quả chính thức trên người dùng thật.
- Mọi file dữ liệu, bảng số liệu và báo cáo ghi rõ nguồn dữ liệu (`origin`) và ngày tạo.
- Không cào dịch vụ cấm thu thập (ví dụ Google Maps). Xóa thông tin cá nhân.

### Gộp nhãn khi nguồn công khai gán theo khía cạnh
- Toàn khía cạnh tích cực → positive; toàn tiêu cực → negative; chỉ trung tính → neutral.
- Vừa tích cực vừa tiêu cực → loại khỏi tập và báo cáo số lượng bị loại.

### Gán nhãn và chia tập
- Gán thử 200 mẫu bằng hai người độc lập, Cohen's kappa ≥ 0,7 mới gán đại trà. Dưới 0,7 thì họp, sửa hướng dẫn rồi gán lại một lô mới.
- Dữ liệu `team`: chia 70/15/15, seed 42, cùng một địa điểm nằm trong cùng một tập. Dữ liệu `public` không có `place_id`, để trống, chỉ vào train. Dữ liệu tổng hợp (`synthetic`) được phép chia train/validation/test riêng cho báo cáo kỹ thuật: nếu không có `team`, `synthetic` được chia 70/15/15 (seed 42) theo địa điểm; nếu có `team`, `val`/`test` chỉ chứa `team` còn `synthetic` chỉ vào `train` để không trộn vào tập test chính thức trên người dùng thật. Lưu danh sách id từng tập; không đổi tập test đã chốt.

## Phân loại
- Cơ sở: TF-IDF + Logistic Regression và SVM (One-vs-Rest cho thẻ).
- Chính: `vinai/phobert-base`, tách từ bằng VnCoreNLP, tối đa 256 token.
- Thẻ: đa nhãn, sigmoid + BCE; ngưỡng chọn trên validation.
- Cảm xúc: 3 lớp, softmax, trọng số lớp nếu lệch.
- Báo cáo Macro-F1, Micro-F1 (thẻ), ma trận nhầm lẫn (cảm xúc), thời gian suy luận; 3 seed, trung bình ± độ lệch chuẩn.
- Mục tiêu đề xuất: Macro-F1 cảm xúc ≥ 0,80, thẻ ≥ 0,70. Đây là mục tiêu tham khảo; với dữ liệu nhỏ, nhóm thống nhất lại với giảng viên. Không đạt thì báo cáo đúng kết quả và khoảng dao động giữa các seed.

## Embedding
`intfloat/multilingual-e5-base` (768 chiều). Thêm tiền tố `query: ` hoặc `passage: `, chuẩn hóa L2.
Văn bản địa điểm: tên + mô tả + tên thẻ.

## Xếp hạng (tính trong Node)
score = 0,5·sim + 0,2·tag + 0,2·senti + 0,1·near
- sim: cosine, cắt về [0,1]
- tag: Jaccard giữa hai tập thẻ (với tìm kiếm: thẻ dự đoán từ câu truy vấn)
- senti: (tổng giá trị + 5) / (n + 10), positive=1, neutral=0,5, negative=0; bỏ đánh giá ẩn
- near: 1 / (1 + km/5)
- Không có vị trí: bỏ near, chia ba trọng số còn lại cho 0,9
- Chỉ trả địa điểm approved, không gồm chính nó, tối đa 10

## Quy tắc mock
Script huấn luyện và đánh giá dừng nếu `AI_MOCK=1`. Không báo cáo số liệu từ mock.

## Giải thích gợi ý
Mỗi kết quả của `/similar` và `/search` kèm:
```json
"explain": {"similarity": 0.82, "tag_overlap": 0.5, "shared_tags": ["di-tich","pho-co"],
            "sentiment": 0.74, "distance_km": 1.3, "score": 0.76}
```
`distance_km` là null khi không có vị trí. Khi fallback, các trường không tính được là null. Giao diện hiển thị thành một câu ngắn bằng tiếng Việt.

## Đánh giá
Xem `docs/evaluation.md`.

Đánh giá: Precision@5 và NDCG@5 trên 50–100 truy vấn; mục tiêu Precision@5 ≥ 0,7.
