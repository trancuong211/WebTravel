# Du lịch Hà Nội tích hợp AI

Website kết nối du khách, chủ địa điểm và quản trị viên với các địa điểm du lịch Hà Nội.
Hệ thống gồm 2 phần chính: `web/` (backend và giao diện) và `ai/`:

- `web/frontend/`: React + Vite, giao diện tiếng Việt, responsive (dùng được từ 360px).
- `web/backend/`: Node.js 22 + Express + PostgreSQL 16 (pgvector), xử lý nghiệp vụ và phân quyền.
- `ai/`: Python 3.11 + FastAPI, dịch vụ nội bộ phân loại thẻ/cảm xúc và tạo embedding.

> Dịch vụ AI lỗi hoặc tắt thì website vẫn hoạt động: tìm kiếm chuyển sang từ khóa,
> gợi ý thẻ chuyển sang chọn thủ công, đánh giá vẫn được lưu với `sentiment = NULL`
> và tác vụ nền sẽ phân tích lại khi AI hoạt động trở lại.

## 1. Yêu cầu

- Docker Desktop (hoặc Docker Engine + Docker Compose v2).
- Khi chạy lệnh trực tiếp trên máy (không bắt buộc nếu chỉ dùng Docker):
  - Node.js 22 và npm.
  - Python 3.11+ và pip (cho phần `ai/` và các script đánh giá; dùng chung môi trường ảo `ai/.venv`).

## 2. Cài đặt và chạy nhanh bằng Docker

Từ thư mục gốc dự án:

```powershell
# Windows PowerShell
Copy-Item .env.example .env
docker compose up --build -d
```

```bash
# macOS / Linux
cp .env.example .env
docker compose up --build -d
```

Chờ các container khỏe mạnh (khoảng 10–30 giây ở lần đầu):

```bash
docker compose ps
```

- Giao diện web: <http://localhost:5173>
- API (kiểm tra sức khỏe): <http://localhost:3000/api/health>
- PostgreSQL được publish ở `localhost:5432` để chạy migrate/seed từ máy host.

### 2.1. Áp dụng migration

```bash
cd web/backend
npm install
npm run migrate
```

### 2.2. Tạo tài khoản quản trị và nạp dữ liệu demo

```bash
# đang ở thư mục web/backend/
npm run seed:admin
npm run seed:demo
```

- `seed:admin` tạo/cập nhật tài khoản quản trị theo `ADMIN_EMAIL` / `ADMIN_PASSWORD` trong `.env`.
- `seed:demo` nạp **44 địa điểm demo tổng hợp** (38 đã duyệt, 2 chờ duyệt, 1 bị từ chối,
  1 bản nháp) kèm ảnh, mô tả, thẻ và 240 đánh giá tổng hợp. Chạy lại lệnh không nhân đôi
  dữ liệu (đã kiểm chứng: lần đầu tạo 44 địa điểm, lần sau tạo 0).
- `SEED_EMBEDDINGS=0` trong `.env` nếu muốn bỏ qua tạo embedding demo khi không chạy AI.

Tài khoản demo (mật khẩu lấy từ `.env`):

| Vai trò | Email | Mật khẩu mặc định |
|---|---|---|
| Quản trị viên | `admin@example.com` | `DoiMatKhau123` |
| Chủ địa điểm demo | xem `web/backend/data/demo.json` (`users[].email`) | `DemoMatKhau123` |
| Du khách demo | xem `web/backend/data/demo.json` (`users[].email`) | `DemoMatKhau123` |

### 2.3. Dừng hệ thống

```bash
docker compose down
# Xóa cả dữ liệu DB (volume) nếu muốn làm lại từ đầu:
docker compose down -v
```

## 3. Chạy test và build

### 3.1. Môi trường ảo cho AI

Các lệnh cài đặt, test, huấn luyện và chạy dịch vụ AI dùng chung môi trường ảo `ai/.venv`
(Windows PowerShell):

```powershell
cd ai
python -m venv .venv   # chỉ chạy lần đầu nếu chưa có .venv
.\.venv\Scripts\Activate.ps1
```

Sau khi kích hoạt, `python`, `pip`, `pytest` và `uvicorn` đều trỏ vào `ai/.venv`.

### 3.2. Chạy test và build

Các lệnh dưới đây chạy trên máy host, cần PostgreSQL của Docker đang chạy và đã migrate
(`DATABASE_URL` trong `.env` trỏ tới `localhost:5432`):

```bash
# Test API (Vitest + Supertest, dùng DB thật)
cd web/backend && npm test

# Build giao diện web (kiểm tra biên dịch)
cd web/frontend && npm run build
```

```powershell
# Test dịch vụ AI (pytest)
cd ai
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pytest
```

Ghi chú:

- `web/backend` test dùng chung DB với dữ liệu demo; các test tự tạo dữ liệu riêng và dọn sạch sau khi chạy.
- `ai` test chạy ở chế độ `AI_MOCK=1`; test mô hình thật (`tests/test_real_models.py`) cần các
  bundle trong `ai/artifacts/baseline/` và sẽ tự bỏ qua nếu chưa huấn luyện.
- Test đầu cuối ba vai trò nằm ở `web/backend/tests/e2e-flow.test.js` (du khách, chủ địa điểm, quản trị viên).

## 4. Dữ liệu và đánh giá AI

### 4.1. Chuẩn bị dữ liệu

```bash
# Sinh lại CSV cho AI từ web/backend/data/demo.json (44 địa điểm, 240 đánh giá, 60 truy vấn)
cd web/backend
npm run data:demo     # tự dừng nếu places.csv/reviews.csv hiện tại không phải origin=synthetic
```

```powershell
# Từ thư mục gốc dự án
cd ai
.\.venv\Scripts\Activate.ps1
python scripts/prepare_data.py            # chỉ ghi split ra thư mục tạm, không đụng ai/data/splits/
python scripts/prepare_data.py --freeze   # ghi split chính thức vào ai/data/splits/
```

Quy tắc chia tập (`docs/ai-spec.md`):
- Nếu có địa điểm `origin=team`: chỉ `team` được chia 70/15/15 (seed 42, theo địa điểm); `val`/`test` chỉ chứa `team`, còn `synthetic`/`public` chỉ vào `train`.
- Nếu không có `team`: `synthetic` được chia 70/15/15 (seed 42, theo địa điểm); `val`/`test` chỉ chứa `synthetic`, còn `public` chỉ vào `train`. Không trộn `synthetic` vào tập test chính thức trên người dùng thật.
- Review `public` được để trống `place_id` và vẫn nằm trong `train`.
- Review khác track gắn `place_id` của địa điểm thuộc `val`/`test` bị loại (ghi vào `issues`) để không rò rỉ địa điểm vào `train`.
- Chạy lại giữ split cũ của track hiện tại, lọc ID cũ không hợp lệ, ID mới của track chỉ thêm vào `train`.
- Nếu `val` hoặc `test` rỗng (ví dụ chỉ có `public` hoặc quá ít `team`), script dừng rõ ràng và không ghi split.
- Mặc định chỉ ghi split ra thư mục tạm; cần `--freeze` để ghi split chính thức vào `ai/data/splits/`.
  Khi đã có split chính thức (meta `frozen: true`), `train_eval.py` (kể cả không có `--freeze`) đọc đúng split đó
  và không ghi đè; `train_eval.py --freeze` sẽ ghi/freeze split chính thức rồi dùng split đó.
- Khi đọc split đã freeze, `train_eval.py` in cảnh báo kèm số lượng nếu dữ liệu nguồn có dòng chưa nằm trong split.
- Freeze lại sau khi có dữ liệu mới: các dòng trong `val`/`test` giữ nguyên; địa điểm mới của track vào `train`;
  review mới của địa điểm đã nằm ở `val`/`test` không được thêm vào `val`/`test` và không đưa vào `train` (ghi vào `issues`).

Dữ liệu demo là **dữ liệu tổng hợp tự soạn** (`source=seed-demo:*`, `license=CC0-1.0`,
`annotator=synthetic-demo`, `origin=synthetic`), không lấy từ Google Maps và không phải dữ liệu người dùng thật.
Bản sao lưu đầy đủ nằm ở `ai/data/synthetic_demo/`; trước khi thay bằng dữ liệu thật phải sao lưu đầy đủ.
`npm run data:demo` có chặn ghi đè nếu dữ liệu hiện tại chứa origin khác `synthetic` (chỉ bỏ qua khi thực sự muốn bằng `--force`).
Xem chi tiết và hướng dẫn gán nhãn tại `ai/data/README.md`, `ai/data/annotation/README.md`.

### 4.2. Huấn luyện và đánh giá mô hình phân loại

Cần cài phụ thuộc ML (`ai/requirements-ml.txt`), trong đó có `py_vncorenlp` để tách từ PhoBERT.
Muốn chạy nhánh PhoBERT cần thêm **Java 11+** và model VnCoreNLP đặt trong `ai/models/vncorenlp`
(hoặc đặt biến môi trường `VNCORENLP_DIR`; không commit model). Có thể tải model bằng:

```powershell
cd ai
.\.venv\Scripts\Activate.ps1
python -c "import py_vncorenlp; py_vncorenlp.download_model(save_dir='models/vncorenlp')"
```

Chạy bằng một lệnh (dừng nếu `AI_MOCK=1`):

```powershell
cd ai
.\.venv\Scripts\Activate.ps1
pip install -r requirements-ml.txt
python scripts/train_eval.py
```

- PhoBERT dùng đúng `vinai/phobert-base`, tách từ VnCoreNLP và tối đa 256 token ở cả huấn luyện lẫn suy luận.
- Ngưỡng từng thẻ lưu trong `ai/artifacts/phobert_tags/thresholds.json` và được `app/models.py` áp dụng theo tên thẻ.
- Nếu thiếu `py_vncorenlp`/Java/model VnCoreNLP hoặc không tải được `vinai/phobert-base` thì PhoBERT báo `unavailable`,
  mô hình cơ sở vẫn chạy và không có số liệu bịa.
- Với dữ liệu hiện tại (`origin=synthetic`), cần thêm cờ `--allow-synthetic`:
  ```powershell
  python scripts/train_eval.py --allow-synthetic
  ```
  PhoBERT đã được huấn luyện trên GPU từ split tổng hợp đã khóa; artifact lưu ở
  `ai/artifacts/phobert_sentiment/` và `ai/artifacts/phobert_tags/` (không commit vì dung lượng lớn,
  sinh lại bằng lệnh trên).

Đầu ra:

- Mô hình cơ sở: `ai/artifacts/baseline/{sentiment,tags,sentiment_svm,tags_svm}.joblib`
- Mô hình PhoBERT (nếu tải được): `ai/artifacts/phobert_sentiment/`, `ai/artifacts/phobert_tags/`
- Báo cáo: `ai/reports/model_comparison.md`, `ai/reports/error_analysis.md`, `ai/reports/metrics.json`.
- Số liệu trong báo cáo hiện tại là trên **dữ liệu demo tổng hợp**, cỡ mẫu nhỏ; các chỉ số
  sentiment tuyệt đối 1.000 là do mẫu tổng hợp dễ tách, không đại diện dữ liệu thực tế.
- Dữ liệu tổng hợp (gồm đánh giá tự tạo, `origin=synthetic`) được phép dùng cho train, validation/test và báo cáo kỹ thuật; báo cáo phải ghi rõ nguồn synthetic, không được trình bày như dữ liệu người dùng thật hay kết quả chính thức trên người dùng thật.
- **Phạm vi sử dụng cho học tập/demo:** báo cáo trên dữ liệu tổng hợp được dùng làm kết quả kỹ thuật phục vụ học tập và minh họa quy trình; không dùng làm kết quả chính thức trên người dùng thật. Không cần thu dữ liệu `origin=team` nếu chỉ dùng cho mục đích này, nhưng báo cáo phải giữ rõ cảnh báo synthetic và nêu hạn chế.

### 4.3. Xuất bảng chấm điểm ablation A–E

```powershell
cd ai
.\.venv\Scripts\Activate.ps1
python scripts/ablation_eval.py     # dừng nếu AI_MOCK=1; cần mô hình trong ai/artifacts/baseline
```

Lệnh trên xuất:

- `ai/data/evaluation/scoring_sheet_annotator_a.csv`
- `ai/data/evaluation/scoring_sheet_annotator_b.csv`
- `ai/data/evaluation/hidden_mapping.json` (ánh xạ kín, không đưa cho người chấm)
- `ai/reports/ablation.md` (trạng thái chờ điểm)

Hai người chấm độc lập điền cột `score` (0/1/2) vào hai bảng, sau đó:

```powershell
cd ai
.\.venv\Scripts\Activate.ps1
python scripts/import_scores.py       # tính Precision@5, NDCG@5 trên nửa truy vấn sau
```

Khi chưa đủ 100% điểm của cả hai người, script chỉ ghi trạng thái "chưa đủ điểm" và
không bịa số liệu. Xem `docs/evaluation.md` để biết quy ước chấm.

### 4.4. Tỷ lệ chấp nhận thẻ AI

Khi đã có dữ liệu thao tác thật trong bảng `tag_suggestions`:

```bash
cd web/backend
npm run eval:tag-acceptance       # dừng nếu AI_MOCK=1
```

Báo cáo được ghi vào `ai/reports/tag_acceptance.md` và `ai/reports/tag_acceptance.json`
(tỷ lệ chung và theo từng thẻ). Nếu bảng chưa có bản ghi nào, báo cáo ghi rõ "chưa có dữ liệu".

## 5. Chạy dịch vụ AI thật (tùy chọn)

Mặc định Docker Compose chạy `ai` ở chế độ mock (`AI_MOCK=1` trong `.env`) vì image AI
chỉ cài phụ thuộc nhẹ. Để chạy mô hình thật trên máy:

```powershell
cd ai
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt -r requirements-ml.txt
python scripts/train_eval.py --allow-synthetic   # tạo bundle joblib trong ai/artifacts/baseline (dữ liệu tổng hợp)

$env:AI_MOCK="0"
$env:AI_INTERNAL_KEY="doi-thanh-khoa-noi-bo-bi-mat"
$env:AI_TAG_MODEL="C:\TTTN\ai\artifacts\baseline\tags.joblib"
$env:AI_SENTIMENT_MODEL="C:\TTTN\ai\artifacts\baseline\sentiment.joblib"
python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Sau đó chạy API trên máy với `AI_MOCK=0` và `AI_URL=http://localhost:8000`, hoặc trỏ
API Docker tới dịch vụ AI của bạn. Mô hình embedding mặc định là
`intfloat/multilingual-e5-base` (tải từ HuggingFace trong lần gọi đầu tiên; có thể đổi
bằng biến `AI_EMBEDDING_MODEL`). Nếu thiếu mô hình hoặc mô hình lỗi, dịch vụ AI trả 503
và ứng dụng tự chuyển sang các phương án dự phòng nêu trên.

Biến cấu hình xem tại `.env.example`.

## 6. Cấu trúc thư mục

```
web/        Web (backend và giao diện)
  frontend/ React + Vite, trang khách, chi tiết, đặt chỗ, chủ địa điểm, quản trị
  backend/  Express API, migration, script seed/migrate, test
    data/     demo.json (dữ liệu demo tổng hợp)
    migrations/
    scripts/
    src/      nghiệp vụ, route, job nền phân tích cảm xúc
    tests/
ai/         FastAPI service, dữ liệu và script đánh giá
  app/      endpoints /health, /predict/tags, /predict/sentiment, /embed
  data/     places.csv, reviews.csv, queries.csv, splits/, annotation/, evaluation/
  scripts/  prepare_data.py, train_eval.py, compute_kappa.py, ablation_eval.py, import_scores.py
  reports/  báo cáo sinh ra từ script
docs/       database.sql, openapi.yaml, decisions.md, requirements.md, tasks/
```

## 7. Tình trạng các phần cần con người thực hiện

Các phần sau cần người thật thực hiện và **chưa được hoàn thành trong môi trường tự động**;
báo cáo chỉ ở trạng thái chờ, không có số liệu bịa:

- Hai người gán nhãn độc lập và tính Cohen's kappa (xem `ai/data/annotation/README.md`, `ai/scripts/compute_kappa.py`).
- Khảo sát 5–10 người so sánh danh sách gợi ý B và E (mẫu ghi chú khảo sát chưa thực hiện).
- Chấm điểm thủ công Precision@5 / NDCG@5 cho ablation: bảng chấm đã xuất sẵn, chờ hai người chấm.
- Tỷ lệ chấp nhận thẻ AI chỉ có ý nghĩa khi có dữ liệu thao tác thật trong `tag_suggestions`.

Nếu đồ án chỉ dùng cho học tập và demo: có thể dừng ở kết quả huấn luyện/đánh giá trên dữ liệu
tổng hợp (`origin=synthetic`), miễn là báo cáo ghi rõ nguồn synthetic, ngày tạo và không trình bày
như kết quả chính thức trên người dùng thật. Các mục trên vẫn là việc cần người thật nếu muốn có
kết quả chính thức trên dữ liệu `origin=team`.
