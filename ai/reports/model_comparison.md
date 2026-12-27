# Bảng so sánh mô hình phân loại

Sinh lúc 2026-12-27T12:19:36.328583+00:00. Dữ liệu: **demo tổng hợp** (origin=synthetic), không phải dữ liệu thực tế.

Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:19:36.328583+00:00

> **Nguồn dữ liệu:** `origin=synthetic`.
> **Ngày tạo:** 2026-12-27T12:19:36.328583+00:00.
> **Cảnh báo:** Kết quả từ dữ liệu tổng hợp chỉ dùng cho train, validation/test và báo cáo kỹ thuật; phải ghi rõ nguồn synthetic, không được trình bày như dữ liệu người dùng thật hay kết quả chính thức trên người dùng thật.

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


Ghi chú: số liệu đầy đủ theo từng seed nằm trong `ai/reports/metrics.json`; phân tích lỗi trong `ai/reports/error_analysis.md`.
