# Đánh giá mô hình và gợi ý

Mục đích: chứng minh từng thành phần có ích và hiểu mô hình sai ở đâu. Báo cáo đúng kết quả, kể cả khi không như kỳ vọng.

## 1. Phân loại (TASK-007)
- Chỉ số: Macro-F1, Micro-F1 (thẻ), F1 từng thẻ, ma trận nhầm lẫn (cảm xúc), thời gian suy luận. 3 seed, trung bình ± độ lệch chuẩn.
- Phân tích lỗi, lưu vào `ai/reports/error_analysis.md`:
  - 50–100 câu sai, xếp vào nhóm: phủ định, mỉa mai, vừa khen vừa chê, câu ngắn, không dấu, tiếng lóng.
  - Cặp thẻ hay nhầm nhau; ngưỡng từng thẻ có hợp lý không.
  - Chia điểm theo độ dài, có dấu hay không, nguồn dữ liệu (công khai hay nhóm gán).
  - Câu mô hình cơ sở đúng mà PhoBERT sai, và câu cả hai cùng sai (đối chiếu lại nhãn).
- Mục "mô hình không làm được gì" nêu giới hạn rõ ràng.

## 2. Gợi ý và tìm kiếm (TASK-011, 012)
Bộ truy vấn: 50–100 truy vấn đa dạng trong `ai/data/queries.csv` (id, text, lat, lng; lat/lng có thể trống). Có một phần truy vấn kèm vị trí.

Chấm điểm:
1. Với mỗi truy vấn, gộp top 10 của tất cả cấu hình, loại trùng, xáo thứ tự.
2. Hai người chấm mỗi kết quả 0, 1 hoặc 2, không biết kết quả đến từ cấu hình nào. Không dùng việc trùng thẻ làm tiêu chí.
3. Chia truy vấn hai nửa: nửa đầu chỉnh trọng số, nửa sau chỉ để báo cáo.

Cấu hình so sánh (ablation):
| Cấu hình | Ý nghĩa |
|---|---|
| A. TF-IDF theo từ khóa | Mốc cơ sở |
| B. Embedding | Giá trị của ngữ nghĩa |
| C. B + thẻ | Giá trị của thẻ |
| D. C + cảm xúc | Giá trị của đánh giá |
| E. D + khoảng cách | Giá trị của vị trí |

Chỉ số: Precision@5 (điểm ≥ 1 là phù hợp), NDCG@5. Mục tiêu Precision@5 ≥ 0,7 cho cấu hình đầy đủ. Nếu một tín hiệu không làm tăng chỉ số thì báo cáo và giảm trọng số.

Bổ sung: khảo sát 5–10 người, mỗi người so sánh danh sách của cấu hình B và E cho cùng truy vấn có vị trí và chọn danh sách họ thích hơn.

### Phép thử chuyển miền (nếu dùng dữ liệu công khai)
Huấn luyện chỉ trên dữ liệu `public`, đo trên tập test `team`, rồi so với mô hình huấn luyện trên `team`. Mức giảm điểm cho thấy ảnh hưởng của lệch miền. Báo cáo kèm tên bộ dữ liệu và miền của nó.

## 3. Thẻ AI so với thẻ chủ địa điểm chọn
Từ `tag_suggestions`: tỷ lệ chấp nhận chung và theo từng thẻ. Chỉ số này đo ích lợi thực tế của gợi ý thẻ, bổ sung cho F1.

## 4. Sản phẩm
- Bảng so sánh mô hình và bảng ablation
- `ai/reports/error_analysis.md` với số lượng và ví dụ từng nhóm lỗi
- Đoạn hạn chế và hướng cải thiện (thêm dữ liệu thẻ hiếm, chuẩn hóa không dấu...)
