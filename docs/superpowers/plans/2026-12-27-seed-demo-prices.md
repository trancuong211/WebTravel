# Điền giá demo cho chủ địa điểm Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Khi chạy lại `seed:demo`, các địa điểm demo đang trống giá được điền `price_min`/`price_max` từ `demo.json`, không ghi đè giá chủ địa điểm đã nhập.

**Architecture:** Thêm hàm thuần kiểm tra điều kiện điền giá trong `web/backend/scripts/seed-demo.js`; nhánh xử lý địa điểm đã tồn tại (theo `source`) cập nhật giá nếu cả hai cột đang `NULL` và dữ liệu demo có đủ cặp giá. Test riêng hàm điều kiện; kiểm chứng tích hợp bằng chạy `npm run seed:demo` và truy vấn DB.

**Tech Stack:** Node.js 22, pg, Vitest.

**Spec:** Kế hoạch ngắn đã được người dùng duyệt ngày 2026-12-27.

## Global Constraints

- Giá là số nguyên không âm VNĐ; cặp `NULL` hợp lệ; `price_min <= price_max`.
- Không ghi đè giá đã có trên DB.
- Không commit/push.

## Review Focus

- Chủ địa điểm đã sửa giá rồi chạy lại seed: giá phải giữ nguyên.
- Địa điểm demo có giá `0` (miễn phí): phải được điền, không bị coi là thiếu giá.
- Địa điểm demo không có thông tin giá (`null`): giữ nguyên `NULL`.

---

### Task 1: Điền giá demo còn thiếu khi seed lại

**Files:**
- Modify: `web/backend/scripts/seed-demo.js`
- Test: `web/backend/tests/seed-demo-price.test.js`

- [ ] **Step 1: Viết test thất bại** cho `needsDemoPriceUpdate(existing, demoPlace)` với 4 trường hợp: DB đang null + demo có giá (kể cả `0`) → `true`; DB đã có giá → `false`; demo null → `false`.
- [ ] **Step 2: Chạy test xác nhận thất bại** `npx vitest run tests/seed-demo-price.test.js`.
- [ ] **Step 3: Cài đặt** hàm và cập nhật `seed-demo.js` để `SELECT id, price_min, price_max`, điền giá cho địa điểm đã tồn tại khi điều kiện đúng, đếm và in vào log; export hàm, chỉ chạy `main` khi `require.main === module`.
- [ ] **Step 4: Chạy test xác nhận pass**.
- [ ] **Step 5: Chạy `npm run seed:demo`** và truy vấn DB xác nhận 42 địa điểm có giá, 2 địa điểm không có thông tin giá giữ `NULL`.
- [ ] **Step 6: Kiểm tra owner sửa giá** qua test API liên quan (`tests/places-price.test.js`) và kiểm tra DB sau khi cập nhật.
