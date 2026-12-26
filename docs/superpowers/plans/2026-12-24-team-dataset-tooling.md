# Bộ công cụ tạo dữ liệu AI tự thu (`origin=team`) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chuẩn bị mẫu CSV và script nhập/chọn mẫu/kiểm tra để nhóm tự tạo tập dữ liệu `origin=team` đúng quy tắc `docs/ai-spec.md`, không dùng dữ liệu ngoài.

**Architecture:** Thêm thư mục mẫu dữ liệu và một script Python độc lập `ai/scripts/team_data.py` với ba lệnh: chuyển phản hồi biểu mẫu thành bản nháp đánh giá, tạo 200 mẫu gán nhãn thử, kiểm tra bộ dữ liệu team trước khi khóa split. Script chỉ ghi vào thư mục làm việc/nơi được chỉ định, không tự đụng dữ liệu tổng hợp.

**Tech Stack:** Python 3.11+, thư viện chuẩn, pytest.

**Spec:** `docs/superpowers/specs/2026-12-24-self-collected-ai-dataset-design.md`

## Global Constraints

- Chỉ dùng dữ liệu `origin=team`; không dùng bộ công khai hay `synthetic` để huấn luyện/đánh giá chính thức.
- Mỗi dòng có `source`, `license`, `origin`, `created_at`; giấy phép chưa chốt ghi nguyên `unknown`.
- Không thu thập PII; phát hiện email/số điện thoại trong văn bản và từ chối dòng đó.
- Quy mô đã chốt: 30–50 địa điểm, 1.000–2.000 đánh giá (mỗi lớp ≥ 20%), 50–100 truy vấn, 200 mẫu gán nhãn thử.
- Không ghi đè dữ liệu tổng hợp trong `ai/data/` hoặc bản sao lưu `ai/data/synthetic_demo/`.
- Thông báo lỗi bằng tiếng Việt; tên biến/hàm/cột bằng tiếng Anh.
- Không sửa test hiện có; test mới dùng thư mục tạm.

## Review Focus

- Phản hồi biểu mẫu trùng địa điểm do khác dấu/hoa thường/khoảng trắng: phải ghép đúng hoặc báo `unknown_place`, không tự đoán.
- Dòng thiếu hoặc sai `consent`: phải bị loại và đếm vào báo cáo, không đưa vào bản nháp.
- Dữ liệu đầu vào có `origin=synthetic` hoặc `public`: script phải từ chối, không ghi đầu ra.
- Ghi đè đích đã tồn tại khi không có `--force`: phải dừng mã 2 và giữ nguyên file cũ.
- Tọa độ truy vấn chỉ có một trong hai `lat`/`lng` hoặc ngoài miền: phải báo lỗi kiểm tra.

---

### Task 1: Mẫu CSV và hướng dẫn thu dữ liệu team

**Files:**
- Create: `ai/data/team_templates/README.md`
- Create: `ai/data/team_templates/places.template.csv`
- Create: `ai/data/team_templates/reviews.template.csv`
- Create: `ai/data/team_templates/queries.template.csv`
- Create: `ai/data/team_templates/form_responses.template.csv`
- Test: `ai/tests/test_team_data.py`

**Interfaces:**
- Produces: các file header CSV khớp hằng số cột trong `team_data.py`.

- [ ] **Step 1: Viết test kiểm tra header mẫu CSV**

```python
def test_templates_header_khop_voi_script():
    templates = Path(__file__).resolve().parents[1] / "data" / "team_templates"
    assert read_header(templates / "places.template.csv") == team_data.PLACE_FIELDS
    assert read_header(templates / "reviews.template.csv") == team_data.REVIEW_FIELDS
    assert read_header(templates / "queries.template.csv") == team_data.QUERY_FIELDS
    assert read_header(templates / "form_responses.template.csv") == team_data.FORM_FIELDS
```

- [ ] **Step 2: Chạy test để xác nhận fail**

Run: `cd ai && python -m pytest tests/test_team_data.py::test_templates_header_khop_voi_script -q`
Expected: FAIL vì chưa có `team_data`/file mẫu.

- [ ] **Step 3: Tạo các file mẫu và README hướng dẫn**

Tạo 4 file CSV chỉ có dòng header đúng cột; README mô tả quy trình sao chép vào `ai/data/team/`, điền dữ liệu, chạy script, không nhập PII, giấy phép `unknown` khi chưa chốt.

- [ ] **Step 4: Chạy test để xác nhận pass**

Run: `cd ai && python -m pytest tests/test_team_data.py::test_templates_header_khop_voi_script -q`
Expected: PASS.

---

### Task 2: Script `ai/scripts/team_data.py`

**Files:**
- Create: `ai/scripts/team_data.py`
- Test: `ai/tests/test_team_data.py`

**Interfaces:**
- Consumes: mẫu CSV ở Task 1.
- Produces:
  - `PLACE_FIELDS`, `REVIEW_FIELDS`, `QUERY_FIELDS`, `FORM_FIELDS`, `ANNOTATION_FIELDS`, `ALLOWED_TAGS`, `ALLOWED_LABELS`.
  - `normalize_key(text: str) -> str`
  - `load_team_places(path: Path) -> list[dict[str, str]]`
  - `import_responses(places_path: Path, responses_path: Path, out_path: Path, license_value: str = "unknown", created_at: str | None = None) -> dict[str, object]`
  - `make_annotation_sample(input_path: Path, out_path: Path, count: int = 200, seed: int = 42, created_at: str | None = None) -> dict[str, object]`
  - `check_team_data(data_dir: Path, sources_path: Path | None = None) -> tuple[list[str], dict[str, object]]`
  - CLI: `python ai/scripts/team_data.py import-reviews|make-annotation|check ...`; trả mã 2 khi lỗi/thiếu `--force`.

- [ ] **Step 1: Viết các test hành vi**

Bao gồm:
1. `import_responses` ghép tên địa điểm không dấu/khác hoa thường, bỏ dòng không đồng ý, địa điểm lạ, PII, trùng lặp; kiểm tra cột đầu ra, `origin=team`, `label`/`annotator` rỗng, `license=unknown`.
2. `load_team_places` từ chối file có `origin` khác `team` hoặc thẻ ngoài danh sách slug hợp lệ (15 slug ban đầu và `luu-tru`).
3. `make_annotation_sample` tạo đúng số mẫu, cột annotation, nhãn trống, `origin=team`, tất định theo seed; từ chối dữ liệu synthetic và từ chối khi không đủ mẫu.
4. `check_team_data` pass với bộ 30 địa điểm + 1.000 đánh giá cân bằng + 50 truy vấn (một nửa có tọa độ) và báo lỗi khi thiếu lớp, có synthetic, truy vấn thiếu một tọa độ hoặc PII.
5. CLI không ghi đè file đích nếu thiếu `--force`; có `--force` thì ghi.

- [ ] **Step 2: Chạy test để xác nhận fail**

Run: `cd ai && python -m pytest tests/test_team_data.py -q`
Expected: FAIL với `ModuleNotFoundError` hoặc thiếu hàm.

- [ ] **Step 3: Cài đặt `team_data.py` tối thiểu cho test pass**

Dùng `argparse` với 3 subcommand; ghi CSV UTF-8; in báo cáo tiếng Việt; dùng `provenance.ensure_sources_covered` cho `origin=team`; không ghi file khi có lỗi đầu vào.

- [ ] **Step 4: Chạy test để xác nhận pass**

Run: `cd ai && python -m pytest tests/test_team_data.py -q`
Expected: PASS toàn bộ.

- [ ] **Step 5: Commit**

```bash
git add ai/data/team_templates ai/scripts/team_data.py ai/tests/test_team_data.py
git commit -m "feat: add team dataset collection tooling"
```

### Task 3: Cập nhật tài liệu và kiểm tra toàn bộ

**Files:**
- Modify: `ai/data/README.md`
- Modify: `docs/superpowers/specs/2026-12-24-self-collected-ai-dataset-design.md`

- [ ] **Step 1: Cập nhật README dữ liệu AI**

Thêm mục hướng dẫn dùng `team_templates/` và `team_data.py`; nhắc không đụng `synthetic_demo/`.

- [ ] **Step 2: Cập nhật trạng thái thiết kế**

Ghi ngày duyệt 2026-12-24 và các quyết định đã chốt (quy mô, giấy phép tạm `unknown`, nhân lực, dùng mẫu CSV + script).

- [ ] **Step 3: Chạy toàn bộ test AI**

Run: `cd ai && python -m pytest -q`
Expected: toàn bộ test pass (75 test cũ + test mới).

- [ ] **Step 4: Commit**

```bash
git add ai/data/README.md docs/superpowers/specs/2026-12-24-self-collected-ai-dataset-design.md
git commit -m "docs: document team dataset collection workflow"
```
