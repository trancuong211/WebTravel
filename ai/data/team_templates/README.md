# Hướng dẫn nhập dữ liệu nhóm tự thu (`origin=team`)

Hướng dẫn này dành cho người không rành lập trình. Làm lần lượt từ trên xuống dưới, mỗi bước chỉ cần mở file CSV bằng Excel (hoặc Notepad) rồi chạy lệnh bằng cách sao chép – dán vào cửa sổ lệnh.

## Nguyên tắc bắt buộc

- Chỉ nhập dữ liệu thật do nhóm tự thu: địa điểm Hà Nội thật, đánh giá do người thật viết, người viết đã đồng ý cho sử dụng. Không tự bịa địa điểm, đánh giá, truy vấn hay gán nhãn thay người khác.
- Không nhập tên, email, số điện thoại, địa chỉ nhà, tài khoản mạng xã hội hoặc thông tin nhận dạng của bất kỳ ai. Script sẽ tự bỏ dòng có email/số điện thoại trong nội dung đánh giá.
- Không sửa, xóa hay ghi đè thư mục `ai/data/synthetic_demo/` (bản sao lưu dữ liệu tổng hợp).
- Không gửi file dữ liệu thô lên dịch vụ bên ngoài.
- `ai/data/team/` đã được đưa vào `.gitignore`, không commit dữ liệu nhập tay trong thư mục này.
- Giấy phép dữ liệu nhóm tự thu vẫn ghi `unknown` cho đến khi nhóm có quyết định chính thức.

## Chuẩn bị

1. Cài Python 3.11 trở lên. Kiểm tra bằng cách mở PowerShell và gõ:
   ```powershell
   python --version
   ```
2. Mở PowerShell tại thư mục gốc của dự án (thư mục chứa `AGENTS.md`, `ai`, `web`, `docs`). Mọi lệnh bên dưới đều chạy tại thư mục này.
3. Ba file khung đã có sẵn trong `ai/data/team/`:
   - `places.csv` – danh sách địa điểm
   - `form_responses.csv` – phản hồi đánh giá nhập tay
   - `queries.csv` – truy vấn tìm kiếm

   Nếu chưa có, sao chép từ thư mục mẫu `ai/data/team_templates/` (không ghi đè file đang có dữ liệu).
4. Khi sửa CSV bằng Excel, lưu lại bằng định dạng **CSV UTF-8 (Comma delimited)** để không mất dấu tiếng Việt. Nếu Excel tự đổi định dạng, có thể sửa bằng Notepad và lưu với Encoding UTF-8.

## Bước 1: Nhập địa điểm vào `ai/data/team/places.csv`

Mở `ai/data/team/places.csv`, mỗi dòng là một địa điểm Hà Nội thật (mục tiêu 30–50 địa điểm). Các cột:

| Cột | Cách điền |
|---|---|
| `id` | Số hoặc mã riêng cho từng địa điểm, không trùng, ví dụ `1`, `2`, `3` |
| `name` | Tên địa điểm thật, không trùng nhau |
| `description` | Mô tả ngắn do nhóm tự viết, dựa trên thông tin thực tế |
| `tags` | Ít nhất một thẻ, phân cách bằng dấu `;`, chỉ dùng các thẻ hợp lệ bên dưới |
| `price_min`, `price_max` | Tùy chọn. Giá VNĐ, số nguyên không âm, điền cả hai hoặc để trống cả hai; `0` là miễn phí; `price_min <= price_max`. Chưa có thông tin giá thì để trống cả hai, không tự bịa |
| `source` | Quy ước `team:place:<id>`, ví dụ `team:place:1` |
| `license` | `unknown` nếu nhóm chưa chốt giấy phép |
| `origin` | Luôn là `team` |
| `created_at` | Ngày tạo dòng, dạng `2026-12-26` |

Các thẻ hợp lệ (chỉ dùng đúng các slug này):

`di-tich`, `bao-tang`, `tam-linh`, `thien-nhien`, `am-thuc`, `ca-phe`, `lang-nghe`, `gia-dinh`, `check-in`, `ve-dem`, `mua-sam`, `nghe-thuat`, `kien-truc`, `ngoai-troi`, `pho-co`, `luu-tru`.

Thẻ `luu-tru` có tên hiển thị **Lưu trú**.

Dạng dòng (phần trong ngoặc là chỗ bạn tự điền, chỉ minh họa cấu trúc, không phải dữ liệu mẫu để chép):

```text
1,<tên địa điểm thật>,<mô tả thật>,di-tich;pho-co,,,team:place:1,unknown,team,2026-12-26
```

Lưu file lại. Không xóa dòng tiêu đề.

## Bước 2: Nhập đánh giá vào `ai/data/team/form_responses.csv`

Mở `ai/data/team/form_responses.csv`, mỗi dòng là một phản hồi của một người thật đã đồng ý sử dụng. Các cột:

| Cột | Cách điền |
|---|---|
| `response_id` | Mã riêng cho từng phản hồi, không trùng, ví dụ `R001`, `R002` |
| `place_name` | Tên địa điểm, phải khớp với một dòng trong `places.csv` (không phân biệt dấu/hoa thường vẫn ghép được) |
| `text` | Nguyên văn nội dung đánh giá của người viết, không tự sửa hay tự thêm |
| `consent` | Ghi `Tôi đồng ý và muốn tiếp tục trả lời.` (hoặc `true` / `Có`) nếu người đó đồng ý. Dòng ghi câu từ chối hoặc để trống sẽ bị loại |
| `created_at` | Ngày nhập, dạng `2026-12-26` |

Lưu ý:

- Chỉ nhập đánh giá của người đã thực sự đồng ý; nếu không chắc, để trống hoặc ghi câu từ chối để script loại dòng đó.
- Nếu nội dung đánh giá có dấu phẩy, dùng Excel để lưu để Excel tự đặt ngoặc kép đúng cách. Không xuống dòng giữa một ô đánh giá nếu không cần thiết.
- Không nhập email, số điện thoại hay thông tin cá nhân khác.

Sau khi lưu file, chạy lệnh chuyển phản hồi thành bản nháp đánh giá (chưa gán nhãn):

```powershell
python ai/scripts/team_data.py import-reviews `
  --places ai/data/team/places.csv `
  --responses ai/data/team/form_responses.csv `
  --out ai/data/team/reviews_draft.csv `
  --license unknown
```

Kết quả in ra cho biết đã nhập bao nhiêu dòng và bỏ qua bao nhiêu dòng (không đồng ý, địa điểm lạ, có thông tin cá nhân, trùng lặp, thiếu dữ liệu). Nếu file `reviews_draft.csv` đã tồn tại, script sẽ dừng để tránh ghi đè; chỉ thêm `--force` khi chắc chắn muốn tạo lại bản nháp.

## Bước 3: Gán nhãn thử và kiểm tra độ đồng thuận

### 3.1. Tạo 200 mẫu gán nhãn thử

Lưu bản thử vào thư mục `ai/data/team/` để không đụng file cũ:

```powershell
python ai/scripts/team_data.py make-annotation `
  --input ai/data/team/reviews_draft.csv `
  --out ai/data/team/annotation_pilot.csv `
  --count 200 --seed 42
```

Nếu file đích đã tồn tại, script dừng; đổi tên file đích (ví dụ `annotation_pilot_2.csv`) hoặc chỉ thêm `--force` khi thực sự muốn ghi đè.

### 3.2. Hai người gán nhãn độc lập

Mở `ai/data/team/annotation_pilot.csv`. Hai người gán nhãn **không xem kết quả của nhau**:

- Người A điền cột `label_annotator_a`.
- Người B điền cột `label_annotator_b`.
- Mỗi ô chỉ điền một trong ba nhãn: `positive`, `neutral`, `negative`.
- Quy tắc chi tiết: xem `ai/data/annotation/README.md`. Tóm tắt: `positive` = khen ngợi/tốt; `negative` = phàn nàn/thất vọng; `neutral` = mô tả bình thường hoặc khen chê cân bằng. Không sửa nội dung `text`; câu khó ghi chú vào `note`.
- Không bỏ trống nếu đã đọc; không tự động điền nhãn thay người khác.

Lưu file, sau đó tính mức đồng thuận:

```powershell
python ai/scripts/compute_kappa.py --input ai/data/team/annotation_pilot.csv
```

- Nếu kết quả báo `CHƯA ĐẠT` (kappa dưới 0,70) hoặc chưa đủ 200 dòng: họp lại, thống nhất cách gán rồi làm lô mới. Không dùng lô chưa đạt để gán đại trà.
- Nếu báo `ĐẠT`: giữ file làm bằng chứng. Khi nhóm muốn đặt đúng vị trí chính thức theo thiết kế, sao chép sang `ai/data/annotation/reviews_to_label.csv` (bản tổng hợp cũ đã có bản sao trong `ai/data/synthetic_demo/`, không sửa thư mục đó).

### 3.3. Gán nhãn toàn bộ đánh giá

Sao chép bản nháp thành file đánh giá đầy đủ cần nộp kiểm tra:

```powershell
Copy-Item ai/data/team/reviews_draft.csv ai/data/team/reviews.csv
```

Mở `ai/data/team/reviews.csv` và điền thủ công:

- `label`: một trong `positive`, `neutral`, `negative`.
- `annotator`: mã/tên người gán nhãn (người thật), ví dụ `nguoi-gan-1`.
- Không để trống các cột bắt buộc khác (`id`, `place_id`, `text`, `source`, `license`, `origin`, `created_at`). `origin` luôn là `team`, `license` giữ `unknown` nếu nhóm chưa chốt.
- Mục tiêu 1.000–2.000 đánh giá; mỗi nhãn `positive`, `neutral`, `negative` chiếm tối thiểu 20% tổng số.

## Bước 4: Nhập truy vấn vào `ai/data/team/queries.csv`

Mở `ai/data/team/queries.csv`, nhóm tự soạn 50–100 truy vấn tìm kiếm thật (không chép tự động từ nguồn khác). Các cột:

| Cột | Cách điền |
|---|---|
| `id` | Mã riêng từng truy vấn, không trùng |
| `text` | Nội dung truy vấn, ví dụ câu tìm kiếm của người dùng |
| `lat`, `lng` | Tùy chọn: kinh độ/vĩ độ nếu có, phải điền đủ cả hai hoặc để trống cả hai; ít nhất một truy vấn phải có tọa độ |
| `origin` | Luôn là `team` |
| `created_at` | Ngày tạo dòng, dạng `2026-12-26` |

Không nhập thông tin cá nhân vào truy vấn.

## Bước 5: Kiểm tra dữ liệu team

Chạy:

```powershell
python ai/scripts/team_data.py check --data-dir ai/data/team
```

- Nếu thấy `DỪNG: bộ dữ liệu team chưa sẵn sàng`: đọc từng dòng lỗi, sửa file tương ứng rồi chạy lại.
- Chỉ chuyển sang bước 6 khi thấy `OK: bộ dữ liệu team hợp lệ`.

## Bước 6: Đưa dữ liệu vào vị trí chính thức và khóa chia tập

Chỉ làm bước này sau khi `check` báo `OK`. Thao tác dưới đây thay ba file chính thức trong `ai/data/` bằng dữ liệu team; thư mục `ai/data/synthetic_demo/` vẫn giữ nguyên:

```powershell
Copy-Item ai/data/team/places.csv ai/data/places.csv -Force
Copy-Item ai/data/team/reviews.csv ai/data/reviews.csv -Force
Copy-Item ai/data/team/queries.csv ai/data/queries.csv -Force
```

Khóa chia tập 70/15/15 (seed 42):

```powershell
python ai/scripts/prepare_data.py --freeze
```

Đọc thông báo kết quả. Nếu script báo `val` hoặc `test` rỗng hoặc dừng do lỗi, không chạy tiếp bước 7 mà kiểm tra lại dữ liệu/lời báo lỗi.

## Bước 7: Chạy huấn luyện và đánh giá

Đảm bảo biến môi trường `AI_MOCK` không bật `1` (nếu bật, script sẽ dừng):

```powershell
Remove-Item Env:AI_MOCK -ErrorAction SilentlyContinue
```

Chạy:

```powershell
python ai/scripts/train_eval.py
```

- Nếu máy chưa cài thư viện PhoBERT hoặc muốn chạy nhanh mô hình cơ sở trước:

  ```powershell
  python ai/scripts/train_eval.py --no-phobert
  ```

- Kết quả được ghi trong thư mục `ai/reports/` và `ai/artifacts/`. Chỉ báo cáo chính thức trên người dùng thật khi dữ liệu nguồn là `origin=team`; dữ liệu tổng hợp chỉ dùng cho báo cáo kỹ thuật có ghi rõ `origin=synthetic`, không được trình bày như kết quả chính thức trên người dùng thật.
- Không gửi dữ liệu thô ra dịch vụ ngoài trong quá trình làm.

## Xử lý lỗi thường gặp

- **`python` không được nhận diện**: thử `py --version`; nếu dùng `py`, thay `python` bằng `py` trong các lệnh trên.
- **Tiếng Việt bị lỗi dấu**: lưu lại CSV bằng UTF-8 và giữ đúng dòng tiêu đề gốc.
- **Script báo file đích đã tồn tại**: kiểm tra lại có đúng muốn ghi đè không; nếu không, đổi tên file đầu ra, nếu có thì thêm `--force`.
- **`check` báo thiếu cột / trùng / sai thẻ / sai giá / sai nhãn**: sửa đúng dòng và cột được nêu tên trong thông báo rồi chạy lại `check`.
