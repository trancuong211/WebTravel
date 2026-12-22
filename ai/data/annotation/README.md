# Hướng dẫn gán nhãn cảm xúc đánh giá (dành cho người gán nhãn)

## Mục tiêu
Gán một trong ba nhãn cho mỗi đánh giá du lịch:
- `positive`: khen ngợi rõ ràng, trải nghiệm tốt, muốn quay lại/giới thiệu.
- `neutral`: chỉ mô tả, khen chê cân bằng, hoặc cảm xúc trung tính.
- `negative`: phàn nàn rõ ràng, thất vọng, trải nghiệm kém.

## Quy tắc
1. Chỉ dựa vào nội dung đánh giá, không suy đoán ngoài văn bản.
2. Mỗi đánh giá chỉ chọn **một** nhãn.
3. Câu vừa khen vừa chê: chọn theo cảm xúc chi phối; nếu ngang nhau chọn `neutral`.
4. Câu phủ định nhưng khen ("không hề tệ", "chẳng đáng thất vọng"): tính theo nghĩa thực tế.
5. Câu mỉa mai ("hay thật đấy" khi kể trải nghiệm tệ): gán theo ý phê phán.
6. Không sửa văn bản; không bỏ trống nếu đã đọc. Ghi chú vào cột `note` nếu câu khó.
7. Hai người gán nhãn độc lập, không trao đổi nhãn trước khi hoàn tất. Mỗi người điền cột riêng:
   - Người A: `label_annotator_a`
   - Người B: `label_annotator_b`
8. Sau khi xong, chạy `python ai/scripts/compute_kappa.py`. Chỉ chấp nhận dữ liệu khi đủ 200 dòng có cả hai nhãn và Cohen's kappa >= 0,7. Nếu dưới ngưỡng, họp thống nhất quy tắc rồi gán lại các dòng bất đồng.

## Trạng thái hiện tại
Tệp `reviews_to_label.csv` đã có 200 mẫu văn bản chờ gán nhãn; **hai cột nhãn đang để trống** vì cần người thật thực hiện. Không tự điền nhãn thay người gán nhãn.
