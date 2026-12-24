# Kế hoạch: Sửa chia tập, đồng bộ PhoBERT và chuẩn bị đánh giá bằng dữ liệu thật

Ngày lập: 2026-12-21
Phạm vi: TASK-006, TASK-007, TASK-010, TASK-012
Trạng thái: **chờ người duyệt — chưa sửa code**

Nguyên tắc: `docs/ai-spec.md` là nguồn sự thật; không sửa tập test/dữ liệu test hiện có; không bịa dữ liệu hay chỉ số; mọi thay đổi giữ provenance (`origin`, ngày tạo, mục trong `ai/data/SOURCES.md`); dữ liệu hạn chế không commit, không gửi dịch vụ ngoài.

## Quyết định cần duyệt trước khi bắt đầu

- **D1 — Tokenizer PhoBERT:** khuyến nghị **Phương án A**: làm đúng `docs/ai-spec.md` (VnCoreNLP + tối đa 256 token). Máy hiện có `pyvi` nhưng **chưa có Java và `py_vncorenlp`**, nên cần cài JDK 11+ và `py_vncorenlp`, tải model VnCoreNLP vào thư mục nội bộ (không commit). Nếu chọn **Phương án B** (dùng `pyvi` + 256 token), phải được duyệt sửa `docs/ai-spec.md` cho khớp vì tài liệu đang ghi VnCoreNLP.
- **D2 — Dữ liệu hoạt động khi có dữ liệu team:** sao lưu bộ tổng hợp hiện tại sang thư mục riêng (đề xuất `ai/data/synthetic_demo/`) rồi mới thay `ai/data/places.csv` và `ai/data/reviews.csv` bằng dữ liệu team. Thêm chặn ghi đè vào `web/backend/scripts/generate-demo-data.js` để `npm run data:demo` không vô tình ghi đè dữ liệu thật.
- **D3 — Giấy phép dữ liệu team:** nhóm phải chốt giá trị `license` cho dữ liệu tự thu và ghi vào `ai/data/SOURCES.md`; nếu chưa rõ ghi `unknown`, không tự điền.

---

## Giai đoạn 1 — Sửa bước chia tập (ưu tiên 1)

### Task 1.1 — Viết test trước cho quy tắc chia tập

Tạo file mới `ai/tests/test_split_rules.py` (không sửa test hiện có), dùng thư mục tạm, gồm các test:

1. **Chỉ team:** 10 địa điểm `origin=team` → chia 70/15/15, seed 42; không địa điểm nào ở hai tập; mọi dòng trong `places_test.csv` và `reviews_test.csv` có `origin=team`.
2. **Trộn team + public + synthetic:**
   - review `public` có `place_id` rỗng được giữ lại, nằm trong `reviews_train.csv` với `place_id=""`;
   - địa điểm/review `public` và `synthetic` chỉ có ở train;
   - `val`/`test` chỉ chứa `origin=team`;
   - báo cáo có `origin_counts` theo tập và số review public không có `place_id`.
3. **Chạy lại không đổi tập test team:** `split_ids.json` cũ có test team thì giữ nguyên; id team mới chỉ thêm vào train; id synthetic cũ trong test bị loại khỏi test.
4. **Dữ liệu lỗi:** review `team` hoặc `synthetic` thiếu `place_id` bị loại kèm cảnh báo; review `public` thiếu `place_id` hợp lệ và vào train.
5. **`train_eval.load_splits`:** review public không có `place_id` vẫn có mặt trong `reviews_train`.

Lệnh kiểm tra: `cd ai && pytest tests/test_split_rules.py` (kỳ vọng fail trước khi sửa code).

### Task 1.2 — Sửa `ai/scripts/prepare_data.py`

- `validate_and_clean`:
  - cho phép `place_id` rỗng **chỉ khi** `origin=public`; với `team`/`synthetic` vẫn bắt buộc và phải có trong `places.csv`;
  - giữ các kiểm tra `origin`, `source`, `license`, `label`, khử trùng lặp hiện có.
- Hàm chia tập mới:
  - tách địa điểm theo `origin`: `team` chia 70/15/15 seed 42, cùng địa điểm nằm một tập;
  - nếu đã có `split_ids.json`: giữ `train`/`val`/`test` của các id team hợp lệ; id team mới thêm vào train; loại mọi id không phải team khỏi `val`/`test`;
  - địa điểm `public`/`synthetic` chỉ vào train;
  - review: review không phải `team` hoặc có `place_id` rỗng chỉ vào train; review `team` đi theo tập của `place_id`;
  - kiểm tra trước khi ghi: không trùng địa điểm giữa các tập, `origin=team` cho toàn bộ `val`/`test` (khi có dữ liệu); nếu không đạt thì dừng mã 2 và không ghi.
- Đầu ra giữ nguyên tên file: `places_{train,val,test}.csv`, `reviews_{train,val,test}.csv`, `split_ids.json`, `split_ids.meta.json`, `split_report.json`.
- Bổ sung vào báo cáo/meta: `origin_counts` từng tập, `test_origins`, `public_without_place_id`; ghi ngày tạo và cảnh báo synthetic hiện có.
- Cập nhật `train_eval.load_splits` đọc trực tiếp các file `splits/*.csv` (để review public không có `place_id` không bị mất) và kiểm tra tập test rỗng/không toàn team trước khi huấn luyện.

### Task 1.3 — Cập nhật tài liệu và chạy kiểm tra

- Cập nhật `ai/data/README.md`, `README.md` mục 4.1: nêu rõ team chia 70/15/15; public/synthetic chỉ train; test chỉ team; dữ liệu tổng hợp không dùng để chạy đánh giá.
- Chạy `cd ai && pytest` — toàn bộ test cũ và mới phải pass.
- Chạy `python ai/scripts/prepare_data.py` trên dữ liệu hiện tại để xác nhận: toàn bộ dữ liệu synthetic chỉ vào train, `val`/`test` rỗng; không sửa tay dữ liệu test cũ.

---

## Giai đoạn 2 — Đồng bộ PhoBERT và ngưỡng từng thẻ (ưu tiên 1)

### Task 2.1 — Tạo module dùng chung cho văn bản PhoBERT

Tạo `ai/app/phobert_text.py`:

- `PHOBERT_MAX_LENGTH = 256`.
- `segment_texts(texts: list[str]) -> list[str]` dùng đúng tokenizer đã chọn ở D1:
  - Phương án A: `py_vncorenlp.VnCoreNLP` với thư mục model lấy từ biến `VNCORENLP_DIR` (mặc định nội bộ `ai/models/vncorenlp`); nạp một lần, có khóa luôn; lỗi thiếu Java/model trả thông báo tiếng Việt rõ ràng.
  - Phương án B: `pyvi.ViTokenizer.tokenize`.
- Thêm gói tương ứng vào `ai/requirements-ml.txt` (`py_vncorenlp` hoặc `pyvi`); cập nhật README phần cài đặt PhoBERT (và yêu cầu JDK nếu chọn A).

### Task 2.2 — Sửa `ai/scripts/train_eval.py`

- Bỏ hằng số `MAX_LENGTH = 128` và hàm tách từ cục bộ; import `PHOBERT_MAX_LENGTH`, `segment_texts` từ module chung.
- Dùng `PHOBERT_MAX_LENGTH` và `segment_texts` cho **cả** cảm xúc và thẻ, ở cả lúc mã hóa train/val/test.
- `phobert_available_reason` kiểm tra đủ `torch`, `transformers`, gói tách từ và model tách từ; thiếu thì trả `unavailable` để mô hình cơ sở vẫn chạy, không làm sập script.
- Lưu `thresholds.json` gồm `labels`, `thresholds`, và metadata tách từ/độ dài tối đa; lưu model + tokenizer như hiện tại.
- Sửa chữ trong báo cáo để không hard-code "demo tổng hợp": `dataset_note`, `build_model_comparison_markdown`, `build_error_analysis_markdown` chỉ ghi cảnh báo synthetic khi origin là `synthetic`/`mixed`; với `team` ghi rõ nguồn dữ liệu team và ngày tạo, giữ provenance ở mọi bảng.

### Task 2.3 — Sửa `ai/app/models.py` khi suy luận PhoBERT

- Với PhoBERT thẻ và cảm xúc:
  - gọi `segment_texts([text])` trước khi tokenizer;
  - dùng `max_length=PHOBERT_MAX_LENGTH` (256);
  - lỗi tách từ/model → `ModelUnavailable` (API trả 503, ứng dụng vẫn hoạt động).
- Với thẻ PhoBERT:
  - đọc `thresholds.json` cạnh thư mục model, ánh xạ ngưỡng theo **tên thẻ** (không theo vị trí mù quáng);
  - dùng ngưỡng từng thẻ khi lọc kết quả; chỉ dùng `AI_TAG_THRESHOLD`/0,5 khi file ngưỡng không có hoặc thiếu thẻ;
  - đọc `id2label` an toàn với khóa int/string.
- Giữ nguyên đường dự phòng joblib và kiểm tra ngưỡng từng thẻ của bundle hiện có.

### Task 2.4 — Test PhoBERT không cần tải mô hình thật

Tạo `ai/tests/test_phobert_inference.py`:

- giả lập tokenizer/model để kiểm tra: văn bản đã được tách từ trước khi đưa vào tokenizer; `max_length == 256`; dùng ngưỡng riêng từng thẻ (ví dụ 0,2 và 0,8) và map đúng theo tên thẻ; thiếu file ngưỡng thì mặc định 0,5.
- kiểm tra lỗi tách từ được chuyển thành `ModelUnavailable`.
- kiểm tra `train_eval.PHOBERT_MAX_LENGTH == 256` và `requirements-ml.txt` có gói tách từ đã chọn.
- không gọi mạng, không tải `vinai/phobert-base` trong test.

### Task 2.5 — Sửa chữ báo cáo ablation theo origin

Trong `ai/scripts/ablation_eval.py` (và test mới `ai/tests/test_report_origin.py`):

- thay các câu hard-code "demo tổng hợp" trong `dataset_note` và báo cáo bằng nội dung theo `origin`: `synthetic`/`mixed` giữ cảnh báo hiện tại; `team` ghi dữ liệu team thật, kèm ngày tạo.
- test với summary/mapping `team` và `synthetic`; giữ nguyên các test provenance hiện có.

Kiểm tra chung giai đoạn 2: `cd ai && pytest`.

---

## Giai đoạn 3 — Thu dữ liệu thật và gán nhãn (người thật, TASK-006)

### Task 3.1 — Hoàn thiện nguồn và biểu mẫu

- Điền `Ngày tải` (ngày bắt đầu/kết thúc thu) và `Người tải` (tên thành viên thu) cho mục `## nhóm tự thu` trong `ai/data/SOURCES.md`; chốt `license` theo D3.
- Phát hành biểu mẫu theo `ai/data/collection_form.md`, kèm hướng dẫn `collection_guide.md`; dùng danh sách địa điểm có `place_id` để dễ gắn nhãn địa điểm.
- Chỉ thu qua biểu mẫu có lời đồng ý; không thu tên, email, số điện thoại, tài khoản mạng xã hội hoặc thông tin nhận dạng.

### Task 3.2 — Thu 1.000–2.000 đánh giá thật

- Thu đánh giá về địa điểm Hà Nội đã ghé thật; không sao chép mạng, không bịa, không dùng dữ liệu Google Maps.
- Theo dõi tiến độ theo lớp: mỗi lớp `positive`/`neutral`/`negative` chiếm tối thiểu 20%; chủ động thu thêm trung tính và tiêu cực nếu thiếu.
- Khử trùng lặp, xóa thông tin cá nhân trước khi đưa vào dữ liệu; lưu trữ có kiểm soát, không commit dữ liệu chưa được phép.

### Task 3.3 — Mô tả địa điểm `origin=team`

- Nhóm tự viết mô tả cho 30–50 địa điểm Hà Nội (không chép nguyên văn nguồn khác), gắn thẻ và kiểm tra lại; `source=team:place:<id>`, `origin=team`, `created_at` là ngày tạo thật.
- Không đổi nhãn `origin` của các mô tả synthetic hiện có thành `team`.

### Task 3.4 — Gán nhãn thử 200 mẫu thật

- Xuất 200 mẫu team thật vào `ai/data/annotation/reviews_to_label.csv` (hoặc file mới cùng cấu trúc), có `origin=team`, `created_at`, để trống cột nhãn.
- Hai người A/B gán độc lập, không trao đổi nhãn; điền `label_annotator_a`/`label_annotator_b`.
- Chạy `python ai/scripts/compute_kappa.py --input <file>` (không dùng `--allow-synthetic`); chỉ tiếp tục nếu đủ 200 mẫu và Cohen's kappa ≥ 0,7.
- Nếu dưới 0,7: họp, sửa hướng dẫn, gán lại một lô mới; ghi kết quả thật vào báo cáo, không tự điền nhãn.

### Task 3.5 — Gán nhãn phần còn lại và chuẩn bị bộ dữ liệu team

- Sau khi đạt kappa, gán nhãn toàn bộ đánh giá team; xử lý bất đồng bằng thảo luận và ghi nhãn cuối + người gán.
- Sao lưu dữ liệu synthetic hiện tại (D2), rồi đưa `places.csv`/`reviews.csv` team vào đường dẫn hoạt động; thêm chặn ghi đè vào `web/backend/scripts/generate-demo-data.js` nếu D2 được duyệt.
- Chạy `python ai/scripts/prepare_data.py`; xác nhận test chỉ team, không còn synthetic trong dữ liệu huấn luyện chính thức.

---

## Giai đoạn 4 — Tải lại PhoBERT và huấn luyện lại (TASK-007)

### Task 4.1 — Kiểm tra quyền tải PhoBERT

- Kiểm tra bằng tài khoản Hugging Face của nhóm (đăng nhập hoặc token đặt trong biến môi trường, không commit); thử tải `vinai/phobert-base`.
- Nếu vẫn bị chặn/401: ghi rõ `unavailable` như hiện tại, không bịa số liệu, báo nhóm kiểm tra quyền.
- Nếu tải được: cài `requirements-ml.txt` (và JDK/model VnCoreNLP nếu chọn A); chạy lại kiểm tra tách từ + tokenizer trước khi huấn luyện.

### Task 4.2 — Huấn luyện và xác minh

- Chạy `python ai/scripts/train_eval.py` **không** có `--allow-synthetic`; script phải chạy trên dữ liệu team, dừng nếu còn bất kỳ dòng synthetic nào.
- Xác minh: 3 seed LR/SVM và PhoBERT dùng cùng tập test team; báo cáo có Macro-F1, Micro-F1, F1 từng thẻ, ma trận nhầm lẫn, thời gian suy luận, nhóm lỗi; mọi bảng có `origin` và ngày tạo.
- Kiểm tra artifact PhoBERT: model/tokenizer + `thresholds.json`; gọi thử `/predict/tags`, `/predict/sentiment` với `AI_MOCK=0`, `AI_TAG_MODEL_DIR`, `AI_SENTIMENT_MODEL_DIR`; xác nhận ngưỡng từng thẻ được áp dụng.
- Cập nhật README/trạng thái task bằng kết quả thật; không đưa số liệu synthetic vào báo cáo chính thức.

---

## Giai đoạn 5 — Đánh giá TASK-012 bằng người thật

### Task 5.1 — Chấm ablation độc lập

- Chạy `python ai/scripts/ablation_eval.py` trên dữ liệu team và artifact mới (không `--allow-synthetic`).
- Hai người chấm điền `score` 0/1/2 vào hai bảng `scoring_sheet_annotator_{a,b}.csv`, không xem đáp án cấu hình.
- Chạy `python ai/scripts/import_scores.py`; báo cáo Precision@5, NDCG@5 trên nửa truy vấn chỉ để báo cáo; ghi rõ ngày tạo và origin.

### Task 5.2 — Khảo sát 5–10 người so sánh B và E

- Tạo mẫu khảo sát ẩn danh (ví dụ `ai/data/evaluation/survey_form.md`) và bảng ghi câu trả lời (người tham gia mã hóa, truy vấn, lựa chọn B/E/hòa, lý do ngắn, `created_at`, `origin=team`).
- Chạy khảo sát thật 5–10 người trên các truy vấn có vị trí; tổng hợp tỷ lệ lựa chọn vào báo cáo, không bịa câu trả lời.

### Task 5.3 — Đo tỷ lệ chấp nhận thẻ AI từ thao tác thật

- Chạy hệ thống thật với DB (PostgreSQL/Docker) và AI thật (`AI_MOCK=0`); để chủ địa điểm thật tạo/sửa địa điểm, nhận gợi ý thẻ và gửi duyệt để bảng `tag_suggestions` ghi nhận `accepted`.
- Chạy `cd web/backend && npm run eval:tag-acceptance`; xác nhận có bản ghi thật, không chạy bằng mock; ghi báo cáo `ai/reports/tag_acceptance.{md,json}` với origin/ngày tạo và theo từng thẻ.

### Task 5.4 — Chốt tài liệu

- Chỉ đánh dấu hoàn thành các mục trong `docs/tasks/006.md`, `007.md`, `012.md` và `docs/tasks/README.md` khi có bằng chứng thật (test output, báo cáo, dữ liệu).
- Ghi rõ phần còn hạn chế nếu PhoBERT vẫn không tải được hoặc chưa đủ người chấm/khảo sát.

## Thứ tự thực hiện

1. Duyệt D1–D3.
2. Làm Giai đoạn 1 và 2 (code + test) trước.
3. Song song: nhóm thu dữ liệu và gán nhãn thử 200 mẫu.
4. Có dữ liệu team đạt chuẩn → tải PhoBERT, huấn luyện lại.
5. Chạy đánh giá người thật TASK-012 và cập nhật tài liệu.

## Kiểm tra bắt buộc trước khi báo hoàn thành

- `cd ai && pytest` pass toàn bộ (gồm test mới về chia tập, PhoBERT, báo cáo).
- `python ai/scripts/prepare_data.py` cho test chỉ `origin=team`; review public thiếu `place_id` vào train.
- Không còn câu hard-code "demo tổng hợp" trong báo cáo khi chạy dữ liệu team.
- `python ai/scripts/train_eval.py` không dùng `--allow-synthetic` trên dữ liệu thật.
- Có kết quả thật cho kappa, ablation, khảo sát, `tag_acceptance`; nếu chưa có thì báo rõ chưa làm được.
