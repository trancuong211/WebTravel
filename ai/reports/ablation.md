# Báo cáo ablation gợi ý và tìm kiếm

Sinh lúc 2026-12-27T12:30:12.736088+00:00 bởi `ai/scripts/ablation_eval.py`.

Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:30:12.736088+00:00

> **Nguồn dữ liệu:** `origin=synthetic`.
> **Ngày tạo:** 2026-12-27T12:30:12.736088+00:00.
> **Cảnh báo:** Kết quả từ dữ liệu tổng hợp chỉ dùng cho train, validation/test và báo cáo kỹ thuật; phải ghi rõ nguồn synthetic, không được trình bày như dữ liệu người dùng thật hay kết quả chính thức trên người dùng thật.

## Trạng thái

**Chưa có điểm người chấm.** Bảng chấm điểm mù đã được xuất; chưa thể tính Precision@5 / NDCG@5 cho tới khi hai người chấm điền điểm 0/1/2 vào hai tệp và chạy `python ai/scripts/import_scores.py`.

## Bộ truy vấn và tập dữ liệu

- Nguồn: `ai/data/queries.csv` — 60 truy vấn (30 truy vấn có vị trí), origin=synthetic.
- Địa điểm: `ai/data/places.csv` — 44 địa điểm; 40 địa điểm chỉ số cảm xúc khác 0,5 do có đánh giá.
- Nguồn dữ liệu: Dữ liệu demo tổng hợp (origin=synthetic) (ai/data/places.csv, reviews.csv, queries.csv); chỉ dùng cho train, validation/test và báo cáo kỹ thuật, không phải dữ liệu người dùng thật và không được trình bày như kết quả chính thức trên người dùng thật.
- Chia nửa: nửa đầu (chỉnh trọng số) gồm 30 truy vấn id 1–30; nửa sau (chỉ báo cáo) gồm 30 truy vấn id 31–60.
- **Dữ liệu demo tổng hợp (origin=synthetic)**, không phải dữ liệu người dùng thật; điểm người chấm cũng chưa có.

## Cấu hình và trọng số mặc định

| Cấu hình | Tín hiệu / trọng số (đã chuẩn hóa) |
|---|---|
| A. TF-IDF theo từ khóa | TF-IDF word (1–2 gram) cosine = 1,0 |
| B. Embedding | embedding `intfloat/multilingual-e5-base` cosine = 1,0 |
| C. B + thẻ | embedding 0,5/0,7 + Jaccard thẻ 0,2/0,7 |
| D. C + cảm xúc | embedding 0,5/0,9 + thẻ 0,2/0,9 + cảm xúc 0,2/0,9 |
| E. D + khoảng cách | embedding 0,5 + thẻ 0,2 + cảm xúc 0,2 + gần 0,1 (có vị trí); không có vị trí = D |

*Nguồn dữ liệu: origin=synthetic | Ngày tạo: 2026-12-27T12:30:12.736088+00:00*

Thẻ dự đoán cho truy vấn lấy từ mô hình cơ sở `ai/artifacts/baseline/tags.joblib` (TF-IDF + Logistic Regression).
Giá trị cảm xúc địa điểm = (tổng giá trị + 5)/(n + 10) từ nhãn cảm xúc trong `ai/data/reviews.csv`.
Tọa độ địa điểm đọc từ `web/backend/data/demo.json`.

## Bảng chấm điểm

- `ai/data/evaluation/scoring_sheet_annotator_a.csv` — người A chấm độc lập, điền cột `score` (0, 1 hoặc 2).
- `ai/data/evaluation/scoring_sheet_annotator_b.csv` — người B chấm độc lập, điền cột `score` (0, 1 hoặc 2).
- `ai/data/evaluation/hidden_mapping.json` — ánh xạ kín cấu hình/thứ hạng, **không đưa cho người chấm**.

Cách chấm: 0 = không liên quan; 1 = liên quan một phần/phù hợp; 2 = rất phù hợp. Không dùng việc trùng thẻ làm tiêu chí. Sau khi chấm xong chạy:

```bash
python ai/scripts/import_scores.py
```

Script sẽ tính Precision@5 (điểm trung bình hai người ≥ 1 là phù hợp), NDCG@5 và ghi đè báo cáo này trên **nửa truy vấn sau (chỉ báo cáo)**.
