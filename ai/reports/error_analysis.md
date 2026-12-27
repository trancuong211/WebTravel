# Phân tích lỗi mô hình phân loại

Nguồn số liệu: `ai/reports/metrics.json` (sinh lúc 2026-12-27T12:19:36.328583+00:00).

Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00

> **Cảnh báo về dữ liệu:** Bộ dữ liệu hiện tại là **dữ liệu tổng hợp do nhóm tự soạn** (`source=seed-demo:*`, `license=CC0-1.0`, `annotator=synthetic-demo`), chưa được hai người gán nhãn độc lập và chưa đạt kiểm định Cohen's kappa. Vì vậy mọi chỉ số dưới đây chỉ dùng cho train, validation/test và báo cáo kỹ thuật, **không đại diện cho dữ liệu du lịch thực tế** và không được trình bày như kết quả chính thức trên người dùng thật.

> **Nguồn dữ liệu:** `origin=synthetic`.
> **Ngày tạo:** 2026-12-27T12:19:36.328583+00:00.
> **Cảnh báo:** Kết quả từ dữ liệu tổng hợp chỉ dùng cho train, validation/test và báo cáo kỹ thuật; phải ghi rõ nguồn synthetic, không được trình bày như dữ liệu người dùng thật hay kết quả chính thức trên người dùng thật.

- Tập test: 42 đánh giá / 8 địa điểm; train 168 đánh giá / 30 địa điểm; val 30 đánh giá / 6 địa điểm.
- 3 seed: 42, 43, 44; báo cáo trung bình ± độ lệch chuẩn (ddof=0).
- Trạng thái PhoBERT: `trained` — đã chạy

## Tóm tắt chỉ số

### 1. Cảm xúc

| Mô hình | Macro-F1 | Accuracy | F1 positive | F1 neutral | F1 negative | Thời gian (ms/câu) |
|---|---|---|---|---|---|---|
| TF-IDF + Logistic Regression | 1.000 ± 0.000 | 1.000 ± 0.000 | 1.000 ± 0.000 | 1.000 ± 0.000 | 1.000 ± 0.000 | 0.609 ± 0.138 |
| TF-IDF + Linear SVM | 1.000 ± 0.000 | 1.000 ± 0.000 | 1.000 ± 0.000 | 1.000 ± 0.000 | 1.000 ± 0.000 | 0.676 ± 0.011 |
| PhoBERT (vinai/phobert-base) | 1.000 ± 0.000 | 1.000 ± 0.000 | 1.000 ± 0.000 | 1.000 ± 0.000 | 1.000 ± 0.000 | 1.094 ± 0.048 |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00*

#### Ma trận nhầm lẫn (seed 42, hàng = nhãn đúng, cột = dự đoán)

**TF-IDF + Logistic Regression**

| Thực \ Dự đoán | negative | neutral | positive |
|---|---|---|---|
| negative | 7 | 0 | 0 |
| neutral | 0 | 7 | 0 |
| positive | 0 | 0 | 28 |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00*

**TF-IDF + Linear SVM**

| Thực \ Dự đoán | negative | neutral | positive |
|---|---|---|---|
| negative | 7 | 0 | 0 |
| neutral | 0 | 7 | 0 |
| positive | 0 | 0 | 28 |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00*

**PhoBERT (vinai/phobert-base)**

| Thực \ Dự đoán | negative | neutral | positive |
|---|---|---|---|
| negative | 7 | 0 | 0 |
| neutral | 0 | 7 | 0 |
| positive | 0 | 0 | 28 |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00*

### 2. Thẻ đa nhãn

| Mô hình | Macro-F1 | Micro-F1 | Micro Precision | Micro Recall | Exact match | Thời gian (ms/địa điểm) |
|---|---|---|---|---|---|---|
| TF-IDF + Logistic Regression (OvR) | 0.348 ± 0.000 | 0.621 ± 0.000 | 0.562 ± 0.000 | 0.692 ± 0.000 | 0.125 ± 0.000 | 2.251 ± 0.498 |
| TF-IDF + Linear SVM (OvR) | 0.325 ± 0.000 | 0.571 ± 0.000 | 0.486 ± 0.000 | 0.692 ± 0.000 | 0.000 ± 0.000 | 2.521 ± 0.267 |
| PhoBERT (vinai/phobert-base, multi-label) | 0.224 ± 0.014 | 0.378 ± 0.026 | 0.267 ± 0.027 | 0.654 ± 0.031 | 0.000 ± 0.000 | 9.369 ± 0.218 |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00*

#### F1 từng thẻ (seed 42)

| Thẻ | TF-IDF + Logistic Regression (OvR) F1 | TF-IDF + Linear SVM (OvR) F1 | PhoBERT (vinai/phobert-base, multi-label) F1 | Số mẫu test |
|---|---|---|---|---|
| am-thuc | 0.000 | 0.000 | 0.000 | 0 |
| bao-tang | 0.667 | 0.667 | 0.000 | 2 |
| ca-phe | 0.000 | 0.000 | 0.222 | 1 |
| check-in | 0.333 | 0.333 | 0.222 | 1 |
| di-tich | 1.000 | 1.000 | 0.545 | 3 |
| gia-dinh | 1.000 | 1.000 | 0.444 | 2 |
| kien-truc | 0.667 | 0.667 | 0.667 | 4 |
| lang-nghe | 0.000 | 0.000 | 0.000 | 1 |
| mua-sam | 0.000 | 0.000 | 0.000 | 0 |
| nghe-thuat | 0.000 | 0.000 | 0.000 | 0 |
| ngoai-troi | 0.800 | 0.667 | 0.545 | 4 |
| pho-co | 0.000 | 0.000 | 0.222 | 1 |
| tam-linh | 0.750 | 0.545 | 0.545 | 3 |
| thien-nhien | 0.000 | 0.000 | 0.000 | 4 |
| ve-dem | 0.000 | 0.000 | 0.000 | 0 |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00*


## 1. Nhóm lỗi cảm xúc kèm số lượng và ví dụ

### TF-IDF + Logistic Regression

Tổng số câu sai trên tập test: **0 / 42**.

| Nhóm lỗi | Số câu | Ví dụ |
|---|---|---|
| phủ định | 0 | — |
| mỉa mai | 0 | — |
| vừa khen vừa chê | 0 | — |
| câu ngắn | 0 | — |
| không dấu | 0 | — |
| tiếng lóng | 0 | — |
| khác | 0 | — |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00*

### TF-IDF + Linear SVM

Tổng số câu sai trên tập test: **0 / 42**.

| Nhóm lỗi | Số câu | Ví dụ |
|---|---|---|
| phủ định | 0 | — |
| mỉa mai | 0 | — |
| vừa khen vừa chê | 0 | — |
| câu ngắn | 0 | — |
| không dấu | 0 | — |
| tiếng lóng | 0 | — |
| khác | 0 | — |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00*

### PhoBERT (vinai/phobert-base)

Tổng số câu sai trên tập test: **0 / 42**.

| Nhóm lỗi | Số câu | Ví dụ |
|---|---|---|
| phủ định | 0 | — |
| mỉa mai | 0 | — |
| vừa khen vừa chê | 0 | — |
| câu ngắn | 0 | — |
| không dấu | 0 | — |
| tiếng lóng | 0 | — |
| khác | 0 | — |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00*

* Lưu ý về nhóm lỗi: chỉ có 42 câu trong tập test. Yêu cầu 50–100 câu sai chỉ có thể đáp ứng khi bộ dữ liệu thật đủ lớn; ở dữ liệu tổng hợp này số câu sai ít hơn và không được bịa thêm để đủ chỉ tiêu. Các nhóm không xuất hiện được ghi 0.

### Chia điểm theo độ dài, dấu tiếng Việt và nguồn dữ liệu (seed 42)

**TF-IDF + Logistic Regression**

| Chiều | Nhóm | Đúng / Tổng | Accuracy |
|---|---|---|---|
| Độ dài | ngắn (<=8 từ) | 0 / 0 | — |
| Độ dài | trung bình (9-20 từ) | 5 / 5 | 1.000 |
| Độ dài | dài (>20 từ) | 37 / 37 | 1.000 |
| Dấu | có dấu | 42 / 42 | 1.000 |
| Dấu | không dấu | 0 / 0 | — |
| Nguồn | seed-demo (nhóm tự soạn) | 42 / 42 | 1.000 |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00*

**TF-IDF + Linear SVM**

| Chiều | Nhóm | Đúng / Tổng | Accuracy |
|---|---|---|---|
| Độ dài | ngắn (<=8 từ) | 0 / 0 | — |
| Độ dài | trung bình (9-20 từ) | 5 / 5 | 1.000 |
| Độ dài | dài (>20 từ) | 37 / 37 | 1.000 |
| Dấu | có dấu | 42 / 42 | 1.000 |
| Dấu | không dấu | 0 / 0 | — |
| Nguồn | seed-demo (nhóm tự soạn) | 42 / 42 | 1.000 |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00*

**PhoBERT (vinai/phobert-base)**

| Chiều | Nhóm | Đúng / Tổng | Accuracy |
|---|---|---|---|
| Độ dài | ngắn (<=8 từ) | 0 / 0 | — |
| Độ dài | trung bình (9-20 từ) | 5 / 5 | 1.000 |
| Độ dài | dài (>20 từ) | 37 / 37 | 1.000 |
| Dấu | có dấu | 42 / 42 | 1.000 |
| Dấu | không dấu | 0 / 0 | — |
| Nguồn | seed-demo (nhóm tự soạn) | 42 / 42 | 1.000 |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00*

### Cặp nhãn cảm xúc hay nhầm (seed 42)

- **TF-IDF + Logistic Regression**: không có
- **TF-IDF + Linear SVM**: không có
- **PhoBERT (vinai/phobert-base)**: không có

### PhoBERT so với mô hình cơ sở (seed 42)

Danh sách câu cần đối chiếu lại nhãn được so sánh tự động giữa PhoBERT và mô hình cơ sở:

- Xem `error_analysis` trong `ai/reports/metrics.json` để lấy danh sách id câu.

### Câu cả hai mô hình cơ sở cùng sai (cần người đối chiếu lại nhãn)

Không có câu nào cả LR và SVM cùng sai trên tập test.

## 2. Thẻ: cặp thẻ hay nhầm và ngưỡng từng thẻ

### TF-IDF + Logistic Regression (OvR)

- Macro-F1 ngưỡng 0,5 mặc định: 0.288; sau khi chỉnh ngưỡng trên val: 0.348 (thay đổi +0.060).
- Ngưỡng hợp lý (0,2 < ngưỡng < 0,8): am-thuc, ca-phe, check-in, di-tich, gia-dinh, kien-truc, mua-sam, ngoai-troi, pho-co, tam-linh. Ngưỡng lệch xa 0,5: không có; thẻ không có mẫu dương trong val (dùng 0,5): bao-tang, lang-nghe, nghe-thuat, thien-nhien, ve-dem. Ngưỡng chỉnh trên val rất nhỏ (6 địa điểm) nên dễ quá khớp; cần val lớn hơn.
- Cặp thẻ hay nhầm (bỏ sót → dự đoán nhầm):

| Bỏ sót | Dự đoán nhầm | Số lần |
|---|---|---|
| thien-nhien | kien-truc | 4 |
| thien-nhien | check-in | 2 |
| pho-co | check-in | 1 |
| pho-co | ngoai-troi | 1 |
| bao-tang | tam-linh | 1 |
| ca-phe | kien-truc | 1 |
| ca-phe | pho-co | 1 |
| ca-phe | tam-linh | 1 |
| thien-nhien | pho-co | 1 |
| thien-nhien | tam-linh | 1 |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00*

| Thẻ | Ngưỡng | F1 trên val (chỉnh) | F1 test | Số mẫu dương test | Ghi chú |
|---|---|---|---|---|---|
| am-thuc | 0.45 | 1.000 | 0.000 | 0 |  |
| bao-tang | 0.50 | — | 0.667 | 2 | không có mẫu dương trong val |
| ca-phe | 0.40 | 1.000 | 0.000 | 1 |  |
| check-in | 0.40 | 0.889 | 0.333 | 1 |  |
| di-tich | 0.45 | 1.000 | 1.000 | 3 |  |
| gia-dinh | 0.50 | 1.000 | 1.000 | 2 |  |
| kien-truc | 0.40 | 0.667 | 0.667 | 4 |  |
| lang-nghe | 0.50 | — | 0.000 | 1 | không có mẫu dương trong val |
| mua-sam | 0.40 | 1.000 | 0.000 | 0 |  |
| nghe-thuat | 0.50 | — | 0.000 | 0 | không có mẫu dương trong val |
| ngoai-troi | 0.40 | 0.889 | 0.800 | 4 |  |
| pho-co | 0.50 | 1.000 | 0.000 | 1 |  |
| tam-linh | 0.25 | 0.500 | 0.750 | 3 |  |
| thien-nhien | 0.50 | — | 0.000 | 4 | không có mẫu dương trong val |
| ve-dem | 0.50 | — | 0.000 | 0 | không có mẫu dương trong val |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00*

### TF-IDF + Linear SVM (OvR)

- Macro-F1 ngưỡng 0,5 mặc định: 0.322; sau khi chỉnh ngưỡng trên val: 0.325 (thay đổi +0.004).
- Ngưỡng hợp lý (0,2 < ngưỡng < 0,8): am-thuc, ca-phe, check-in, di-tich, gia-dinh, kien-truc, mua-sam, ngoai-troi, pho-co, tam-linh. Ngưỡng lệch xa 0,5: không có; thẻ không có mẫu dương trong val (dùng 0,5): bao-tang, lang-nghe, nghe-thuat, thien-nhien, ve-dem. Ngưỡng chỉnh trên val rất nhỏ (6 địa điểm) nên dễ quá khớp; cần val lớn hơn.
- Cặp thẻ hay nhầm (bỏ sót → dự đoán nhầm):

| Bỏ sót | Dự đoán nhầm | Số lần |
|---|---|---|
| thien-nhien | kien-truc | 4 |
| thien-nhien | tam-linh | 3 |
| thien-nhien | check-in | 2 |
| pho-co | check-in | 1 |
| pho-co | ngoai-troi | 1 |
| bao-tang | ngoai-troi | 1 |
| bao-tang | tam-linh | 1 |
| ca-phe | kien-truc | 1 |
| ca-phe | pho-co | 1 |
| ca-phe | tam-linh | 1 |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00*

| Thẻ | Ngưỡng | F1 trên val (chỉnh) | F1 test | Số mẫu dương test | Ghi chú |
|---|---|---|---|---|---|
| am-thuc | 0.45 | 1.000 | 0.000 | 0 |  |
| bao-tang | 0.50 | — | 0.667 | 2 | không có mẫu dương trong val |
| ca-phe | 0.45 | 1.000 | 0.000 | 1 |  |
| check-in | 0.40 | 0.889 | 0.333 | 1 |  |
| di-tich | 0.45 | 1.000 | 1.000 | 3 |  |
| gia-dinh | 0.50 | 1.000 | 1.000 | 2 |  |
| kien-truc | 0.35 | 0.750 | 0.667 | 4 |  |
| lang-nghe | 0.50 | — | 0.000 | 1 | không có mẫu dương trong val |
| mua-sam | 0.40 | 1.000 | 0.000 | 0 |  |
| nghe-thuat | 0.50 | — | 0.000 | 0 | không có mẫu dương trong val |
| ngoai-troi | 0.35 | 0.889 | 0.667 | 4 |  |
| pho-co | 0.50 | 1.000 | 0.000 | 1 |  |
| tam-linh | 0.30 | 0.400 | 0.545 | 3 |  |
| thien-nhien | 0.50 | — | 0.000 | 4 | không có mẫu dương trong val |
| ve-dem | 0.50 | — | 0.000 | 0 | không có mẫu dương trong val |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00*

## 3. Mô hình không làm được gì / hạn chế

- **Chưa có PhoBERT thật trong báo cáo này:** repo `vinai/phobert-base` trên Hugging Face đang gated; cần tài khoản được cấp quyền (hoặc token) mới tải được. Script đã hỗ trợ sẵn nhánh huấn luyện PhoBERT và tự chuyển sang báo cáo `unavailable` nếu không tải được, không bịa số liệu.
- **Không học được kiến thức thực tế về du lịch Hà Nội:** 30 địa điểm / 168 đánh giá train đều là dữ liệu tổng hợp theo mẫu câu; mô hình chỉ phản ánh quy luật của mẫu câu đó.
- **Điểm cảm xúc 1,000 không có giá trị thực tế:** các mẫu câu tổng hợp dùng chung cụm từ giữa train và test (rò rỉ mẫu câu), nên TF-IDF đạt hoàn hảo trên tập test tổng hợp; không được suy ra chất lượng trên đánh giá thật. Khi có dữ liệu thật, cần đánh giá lại.
- **Nhóm lỗi hiếm chưa đủ mẫu:** không có câu mỉa mai, tiếng lóng, câu không dấu trong tập test; các nhóm phủ định/vừa khen vừa chê có rất ít mẫu. Vì vậy chưa thể kết luận mô hình xử lý tốt các hiện tượng này.
- **Thẻ mới do admin thêm không được dự đoán:** từ vựng/thẻ của mô hình cố định theo tập train; admin thêm thẻ mới phải tự chọn tay (ghi trong docs/decisions.md #11).
- **Thẻ hiếm / mất cân bằng:** nhiều thẻ chỉ có 1–3 địa điểm dương trong train/test, F1 từng thẻ dao động mạnh và dễ bằng 0 nếu thẻ không xuất hiện trong train.
- **Chưa đạt kiểm định nhãn:** nhãn cảm xúc là nhãn tổng hợp, chưa có 200 mẫu hai người gán nhãn với Cohen's kappa ≥ 0,7; mọi kết luận về chất lượng nhãn là chưa xác nhận.
- **Không có số liệu trên dữ liệu người dùng thật:** sau khi có dữ liệu thật (có nguồn/giấy phép, đã gán nhãn kiểm định), cần chạy lại cùng một lệnh để có báo cáo chính thức.
