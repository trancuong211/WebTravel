# Dữ liệu AI

## Tệp và nguồn
- `places.csv`: 44 địa điểm demo do nhóm tự soạn (`source=seed-demo:place:*`, `license=CC0-1.0`, `origin=synthetic`).
- `reviews.csv`: 240 đánh giá tổng hợp do nhóm tự soạn theo mẫu câu, gán nhãn cảm xúc `positive|neutral|negative` (`annotator=synthetic-demo`, `license=CC0-1.0`, `origin=synthetic`).
- `queries.csv`: 60 truy vấn tự soạn `id,text,lat,lng,origin,created_at` (một nửa có vị trí, `origin=synthetic`).
- `annotation/reviews_to_label.csv`: 200 mẫu chờ hai người gán nhãn thủ công.
- `synthetic_demo/`: bản sao lưu đầy đủ dữ liệu demo tổng hợp (ngày 2026-12-21) trước khi thay bằng dữ liệu nhóm tự thu (`origin=team`).

**Lưu ý trung thực:** dữ liệu hiện tại là dữ liệu tổng hợp phục vụ demo/kiểm thử quy trình, không phải dữ liệu người dùng thật và chưa được hai người gán nhãn độc lập. Dữ liệu tổng hợp (gồm đánh giá tự tạo, `origin=synthetic`) được phép dùng cho train, validation/test và báo cáo kỹ thuật; báo cáo phải ghi rõ nguồn synthetic, không đại diện cho dữ liệu thực tế và không được trình bày như kết quả chính thức trên người dùng thật. Không có dữ liệu nào lấy từ Google Maps.

## Chạy làm sạch và chia tập
```bash
python ai/scripts/prepare_data.py            # chỉ ghi thư mục tạm, không đụng ai/data/splits/
python ai/scripts/prepare_data.py --freeze   # ghi split chính thức vào ai/data/splits/
```
- Không có `--freeze`, script ghi split ra thư mục tạm (kể cả khi truyền `--out-dir ai/data/splits`) và không đụng `ai/data/splits/`. `train_eval.py` không có `--freeze` cũng chỉ dùng split tạm; nếu đã có split chính thức (`frozen: true` trong `split_ids.meta.json`) thì đọc đúng split đó.
- Kiểm tra mỗi dòng có `source`, `license`, `origin`; khử trùng lặp theo tên + mô tả địa điểm và theo `(place_id, text)` của đánh giá.
- Nếu có địa điểm `origin=team`, chỉ `team` được chia 70/15/15 theo `place_id`, seed 42; `val`/`test` chỉ chứa `team`; `public`/`synthetic` chỉ vào `train`.
- Nếu không có `team`, `synthetic` được chia 70/15/15 theo `place_id`, seed 42; `val`/`test` chỉ chứa `synthetic`; `public` chỉ vào `train`. Không trộn `synthetic` vào tập test chính thức trên người dùng thật.
- Review `public` được để trống `place_id` và vẫn nằm trong `train`.
- Review khác track gắn `place_id` của địa điểm thuộc `val`/`test` bị loại (ghi vào `issues`) để không rò rỉ địa điểm vào `train`.
- Địa điểm và đánh giá của track chỉ nằm trong một tập. Khi chạy lại, split cũ (có cả val và test) của track hiện tại được giữ; ID không hợp lệ bị lọc bỏ, ID mới của track chỉ thêm vào `train`. Review mới của địa điểm đã nằm ở `val`/`test` khi freeze lại không được thêm vào tập và không đưa vào `train`.
- Khi đọc split đã freeze, `train_eval.py` in cảnh báo kèm số lượng nếu dữ liệu nguồn có dòng chưa nằm trong split.
- Nếu `val` hoặc `test` rỗng (ví dụ dữ liệu chỉ có `public` hoặc quá ít `team`), script dừng mã 2, báo rõ lý do và không ghi split. Split chính thức chưa được khóa.
- `train_eval.py` vẫn yêu cầu `--allow-synthetic` khi gặp `origin=synthetic`; kết quả chỉ dùng cho train/validation/test và báo cáo kỹ thuật, phải ghi rõ nguồn synthetic và ngày tạo.

## Gán nhãn thủ công (chưa hoàn tất)
1. Mở `annotation/reviews_to_label.csv`, mỗi người gán nhãn độc lập điền `label_annotator_a` hoặc `label_annotator_b` (không xem cột của người kia).
2. Nhãn hợp lệ: `positive`, `neutral`, `negative`. Quy ước trong `annotation/README.md`.
3. Tính độ đồng thuận:
   ```bash
   python ai/scripts/compute_kappa.py
   ```
4. Chỉ dùng dữ liệu gán nhãn cho báo cáo chính thức khi đủ 200 mẫu và Cohen's kappa >= 0,7.

## Thu dữ liệu nhóm tự thu (chưa có dữ liệu thật)

Dùng `team_templates/` và `ai/scripts/team_data.py` để tạo dữ liệu `origin=team`; xem hướng dẫn chi tiết trong `team_templates/README.md`. Quy trình tóm tắt:

```bash
python ai/scripts/team_data.py import-reviews \
  --places ai/data/team/places.csv \
  --responses ai/data/team/form_responses.csv \
  --out ai/data/team/reviews_draft.csv
python ai/scripts/team_data.py make-annotation \
  --input ai/data/team/reviews_draft.csv \
  --out ai/data/annotation/reviews_to_label.csv \
  --count 200 --seed 42
python ai/scripts/team_data.py check --data-dir ai/data/team
```

Script chỉ nhận `origin=team`, bỏ phản hồi không đồng ý/địa điểm lạ/trùng lặp/có email hoặc số điện thoại, và từ chối ghi đè nếu thiếu `--force`. Không đụng tới `synthetic_demo/`; chỉ thay dữ liệu chính thức sau khi `check` báo `OK`.
