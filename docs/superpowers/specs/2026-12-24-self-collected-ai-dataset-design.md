# Thiết kế: Bộ dữ liệu AI tự thu (`origin=team`)

Ngày lập: 2026-12-24
Trạng thái: **đã duyệt ngày 2026-12-24 — chưa thay dữ liệu chính thức**
Phạm vi: phần dữ liệu của TASK-006, TASK-007, TASK-011, TASK-012

## 1. Mục tiêu

Xây bộ dữ liệu thật do nhóm tự thu hoàn toàn (`origin=team`) để huấn luyện, kiểm thử và đánh giá AI, không dùng bất kỳ bộ dữ liệu công khai bên ngoài nào. Dữ liệu tổng hợp hiện tại chỉ giữ làm bản chạy thử pipeline.

## 2. Ngoài phạm vi

- Không dùng UIT-VSFC, VLSP 2018 ABSA hoặc nguồn công khai khác.
- Không cào dữ liệu từ dịch vụ mạng xã hội/bản đồ.
- Không dùng dữ liệu `synthetic` trong huấn luyện, test hoặc báo cáo chính thức.
- Không sửa mã mô hình/API ngoài phần cần thiết để nạp dữ liệu `team`.
- Không thêm tính năng thanh toán, chatbot hay đa ngôn ngữ.

## 3. Phương án đã cân nhắc

- **A. Chỉ dùng dữ liệu nhóm tự thu (`team`)** — chọn.
- **B. Team + bộ công khai** — loại vì người dùng không muốn dùng dữ liệu bên ngoài.
- **C. Chỉ dùng dữ liệu tổng hợp** — loại vì không phải dữ liệu người thật, chỉ kiểm tra code.

## 4. Dữ liệu cần tạo

| File / nơi lưu | Cột chính | Quy mô đề xuất | Ghi chú |
|---|---|---|---|
| `ai/data/places.csv` | `id, name, description, tags, source, license, origin, created_at` | 30–50 địa điểm Hà Nội thật | Thẻ dùng đúng các slug trong `docs/database.sql` (15 slug ban đầu và `luu-tru`); tài liệu không quy định số tối thiểu nên cần thống nhất với giảng viên |
| `ai/data/reviews.csv` | `id, place_id, text, label, source, license, annotator, origin, created_at` | 1.000–2.000 đánh giá | Thu qua biểu mẫu có lời đồng ý, không PII; mỗi lớp positive/neutral/negative tối thiểu 20%; `place_id` trỏ tới địa điểm `team` |
| `ai/data/annotation/reviews_to_label.csv` | `id, text, label_annotator_a, label_annotator_b, note, origin, created_at` | 200 mẫu thử | Hai người gán độc lập; Cohen's kappa ≥ 0,7 mới gán đại trà |
| `ai/data/queries.csv` | `id, text, lat, lng, origin, created_at` | 50–100 truy vấn | Tự soạn đa dạng; một phần có `lat/lng`, phần còn lại để trống |
| `ai/data/evaluation/` | Scoring sheet, `hidden_mapping.json` | Theo truy vấn | Sinh từ địa điểm/truy vấn thật; hai người chấm mù 0/1/2 |
| `tag_suggestions` (DB) | Hành động thật của chủ địa điểm | Khi có người dùng thật | Dùng cho báo cáo tỷ lệ chấp nhận thẻ AI |

## 5. Quy trình thực hiện

1. **Chốt quyết định với người dùng/giảng viên:** số địa điểm, quy mô đánh giá, giấy phép dữ liệu `team`, người gán nhãn và thời hạn.
2. **Lập danh sách địa điểm `team`:** nhóm tự viết tên, mô tả, thẻ; ghi `source` thống nhất (ví dụ `team:place:<id>`), `license` theo quyết định của nhóm (chưa chốt thì ghi `unknown`), `origin=team`, `created_at`.
3. **Thu đánh giá:** dùng `ai/data/collection_form.md`, có lời đồng ý sử dụng, không thu thông tin cá nhân; lưu phản hồi thô trong thư mục bị ignore (`data/raw/team/`) và làm sạch trước khi đưa vào CSV chính thức.
4. **Gán nhãn thử:** lấy 200 mẫu thật, hai người gán độc lập theo `ai/data/annotation/README.md`; chạy `python ai/scripts/compute_kappa.py`; nếu kappa dưới 0,7 thì sửa hướng dẫn và làm lại lô mới.
5. **Gán nhãn đại trà:** điền `label` và `annotator` cho đánh giá `team`; bảo đảm mỗi lớp tối thiểu 20%.
6. **Thu truy vấn:** tự soạn 50–100 truy vấn vào `queries.csv`, có `origin=team`, `created_at`; một phần có tọa độ.
7. **Khóa chia tập:** chạy `python ai/scripts/prepare_data.py --freeze` khi đã có đủ địa điểm và đánh giá `team`; chia 70/15/15 theo `place_id`, seed 42; `val`/`test` chỉ chứa `team`.
8. **Huấn luyện và đánh giá:** dùng split đã khóa để chạy `ai/scripts/train_eval.py`; sau đó tổ chức chấm ablation, khảo sát 5–10 người và thu dữ liệu chấp nhận thẻ thật.

## 6. Quy tắc provenance và an toàn dữ liệu

- Mọi dòng có `source`, `license`, `origin=team`, `created_at`.
- Cập nhật mục `nhóm tự thu` trong `ai/data/SOURCES.md` (hiện `license` đang để `unknown`, không tự điền khi chưa có quyết định).
- Không đưa thông tin cá nhân vào dữ liệu; kiểm tra và xóa trước khi ghi CSV chính thức.
- Không ghi đè dữ liệu tổng hợp đã sao lưu trong `ai/data/synthetic_demo/`; không đưa `synthetic` vào split/báo cáo chính thức.
- Không gửi dữ liệu thô lên dịch vụ bên ngoài khi chưa được phép.

## 7. Tiêu chí hoàn thành

- `places.csv`, `reviews.csv`, `queries.csv` là dữ liệu thật `origin=team`, đủ cột bắt buộc.
- 200 mẫu gán nhãn thử có đủ hai nhãn độc lập và Cohen's kappa ≥ 0,7.
- `prepare_data.py --freeze` ghi split thành công, `val`/`test` không rỗng và chỉ chứa `team`.
- `train_eval.py` chạy được bằng dữ liệu thật, báo cáo ghi rõ `origin=team` và ngày tạo; không có số liệu từ `synthetic`.
- `pytest` của AI và `npm test` của backend vẫn pass; không commit dữ liệu thô chứa PII.

## 8. Quyết định đã chốt ngày 2026-12-24

- Giấy phép dữ liệu nhóm tự thu: tạm ghi `unknown` cho đến khi nhóm có quyết định chính thức; không tự điền giấy phép khác.
- Quy mô: 30–50 địa điểm, 1.000–2.000 đánh giá (mỗi lớp tối thiểu 20%), 50–100 truy vấn, 200 mẫu gán nhãn thử; mỗi người chấm ablation chấm theo `docs/evaluation.md`.
- Nhân lực: xác nhận có đủ hai người gán nhãn độc lập, hai người chấm ablation và 5–10 người tham gia khảo sát.
- Cách nhập liệu: dùng mẫu CSV trong `ai/data/team_templates/` và script `ai/scripts/team_data.py` để chuyển phản hồi biểu mẫu, tạo mẫu gán nhãn thử và kiểm tra dữ liệu team trước khi khóa split.
