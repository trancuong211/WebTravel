# Bảng so sánh mô hình phân loại

> **Nguồn dữ liệu:** `origin=synthetic` — dữ liệu tổng hợp.
> **Ngày tạo:** 2026-12-19 (UTC).
> **Cảnh báo:** Kết quả chỉ để kiểm tra pipeline, không dùng làm kết quả báo cáo/đánh giá.

Sinh lúc 2026-12-19T14:00:36.278366+00:00. Dữ liệu: **demo tổng hợp**, không phải dữ liệu thực tế.

## 1. Cảm xúc

| Mô hình | Macro-F1 | Accuracy | F1 positive | F1 neutral | F1 negative | Thời gian (ms/câu) |
|---|---|---|---|---|---|---|
| TF-IDF + Logistic Regression | 1.000 ± 0.000 | 1.000 ± 0.000 | 1.000 ± 0.000 | 1.000 ± 0.000 | 1.000 ± 0.000 | 0.227 ± 0.090 |
| TF-IDF + Linear SVM | 1.000 ± 0.000 | 1.000 ± 0.000 | 1.000 ± 0.000 | 1.000 ± 0.000 | 1.000 ± 0.000 | 0.206 ± 0.076 |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-19T14:00:36.278366+00:00*



> PhoBERT cảm xúc: **chưa có số liệu** (unavailable: Không tải được vinai/phobert-base: You are trying to access a gated repo.).

### Ma trận nhầm lẫn (seed 42, hàng = nhãn đúng, cột = dự đoán)

**TF-IDF + Logistic Regression**

| Thực \ Dự đoán | negative | neutral | positive |
|---|---|---|---|
| negative | 7 | 0 | 0 |
| neutral | 0 | 7 | 0 |
| positive | 0 | 0 | 28 |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-19T14:00:36.278366+00:00*


**TF-IDF + Linear SVM**

| Thực \ Dự đoán | negative | neutral | positive |
|---|---|---|---|
| negative | 7 | 0 | 0 |
| neutral | 0 | 7 | 0 |
| positive | 0 | 0 | 28 |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-19T14:00:36.278366+00:00*


## 2. Thẻ đa nhãn (15 thẻ)

| Mô hình | Macro-F1 | Micro-F1 | Micro Precision | Micro Recall | Exact match | Thời gian (ms/địa điểm) |
|---|---|---|---|---|---|---|
| TF-IDF + Logistic Regression (OvR) | 0.348 ± 0.000 | 0.621 ± 0.000 | 0.562 ± 0.000 | 0.692 ± 0.000 | 0.125 ± 0.000 | 0.743 ± 0.219 |
| TF-IDF + Linear SVM (OvR) | 0.325 ± 0.000 | 0.571 ± 0.000 | 0.486 ± 0.000 | 0.692 ± 0.000 | 0.000 ± 0.000 | 0.654 ± 0.183 |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-19T14:00:36.278366+00:00*


> PhoBERT thẻ: **chưa có số liệu** (unavailable).

### F1 từng thẻ (seed 42)

| Thẻ | TF-IDF + Logistic Regression (OvR) F1 | TF-IDF + Linear SVM (OvR) F1 | Số mẫu test |
|---|---|---|---|
| am-thuc | 0.000 | 0.000 | 0 |
| bao-tang | 0.667 | 0.667 | 2 |
| ca-phe | 0.000 | 0.000 | 1 |
| check-in | 0.333 | 0.333 | 1 |
| di-tich | 1.000 | 1.000 | 3 |
| gia-dinh | 1.000 | 1.000 | 2 |
| kien-truc | 0.667 | 0.667 | 4 |
| lang-nghe | 0.000 | 0.000 | 1 |
| mua-sam | 0.000 | 0.000 | 0 |
| nghe-thuat | 0.000 | 0.000 | 0 |
| ngoai-troi | 0.800 | 0.667 | 4 |
| pho-co | 0.000 | 0.000 | 1 |
| tam-linh | 0.750 | 0.545 | 3 |
| thien-nhien | 0.000 | 0.000 | 4 |
| ve-dem | 0.000 | 0.000 | 0 |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-19T14:00:36.278366+00:00*



Ghi chú: số liệu đầy đủ theo từng seed nằm trong `ai/reports/metrics.json`; phân tích lỗi trong `ai/reports/error_analysis.md`.
