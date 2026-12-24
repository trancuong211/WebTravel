# Mẫu dữ liệu nhóm tự thu (`origin=team`)

Thư mục này chỉ chứa file mẫu (header), không chứa dữ liệu thật. Quy trình:

1. Tạo thư mục làm việc `ai/data/team/` (không commit dữ liệu thô có thể chứa thông tin cá nhân).
2. Sao chép `places.template.csv` thành `ai/data/team/places.csv` rồi điền 30–50 địa điểm Hà Nội thật:
   - `tags` dùng đúng các slug: `di-tich`, `bao-tang`, `tam-linh`, `thien-nhien`, `am-thuc`, `ca-phe`, `lang-nghe`, `gia-dinh`, `check-in`, `ve-dem`, `mua-sam`, `nghe-thuat`, `kien-truc`, `ngoai-troi`, `pho-co`, phân cách bằng `;`.
   - `license` ghi `unknown` nếu nhóm chưa chốt giấy phép; `origin` luôn là `team`.
   - `source` dùng quy ước thống nhất, ví dụ `team:place:1`.
3. Sao chép `form_responses.template.csv` thành `ai/data/team/form_responses.csv` rồi điền phản hồi biểu mẫu đã có lời đồng ý:
   - `consent` ghi `true`/`Có` nếu người trả lời đã đồng ý; dòng không đồng ý sẽ bị bỏ.
   - `place_name` phải khớp tên trong `places.csv` (không phân biệt dấu/hoa thường vẫn ghép được).
   - Không nhập email, số điện thoại hay thông tin cá nhân; script sẽ từ chối dòng có email/số điện thoại.
4. Chạy chuyển phản hồi thành bản nháp đánh giá (chưa có nhãn):

   ```bash
   python ai/scripts/team_data.py import-reviews \
     --places ai/data/team/places.csv \
     --responses ai/data/team/form_responses.csv \
     --out ai/data/team/reviews_draft.csv \
     --license unknown
   ```

5. Tạo 200 mẫu gán nhãn thử để hai người gán độc lập:

   ```bash
   python ai/scripts/team_data.py make-annotation \
     --input ai/data/team/reviews_draft.csv \
     --out ai/data/annotation/reviews_to_label.csv \
     --count 200 --seed 42
   ```

   Nếu file đích đã tồn tại, script dừng; thêm `--force` khi thực sự muốn ghi đè.

6. Sau khi gán nhãn đại trà, hoàn thiện `ai/data/team/reviews.csv` (theo `reviews.template.csv`), `queries.csv` (theo `queries.template.csv`), rồi kiểm tra:

   ```bash
   python ai/scripts/team_data.py check --data-dir ai/data/team
   ```

   Chỉ chuyển sang `ai/data/` và chạy `prepare_data.py --freeze` khi lệnh kiểm tra báo `OK`. Luôn giữ nguyên bản sao lưu tổng hợp trong `ai/data/synthetic_demo/`.
