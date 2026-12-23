# Thiết kế 03: Mô hình dữ liệu và kiến trúc MVP

> **Trạng thái:** Đã implement bản đầu. Các lựa chọn ở mục 3 do người viết code tự quyết để làm tiếp, **chờ duyệt**\
> **Liên quan:** plan.md mục 3, 4, 9; thiết kế 01 và 02

## 1. Logical ERD

```mermaid
erDiagram
  UNIVERSITY ||--o{ CAMPUS : "có"
  UNIVERSITY ||--o{ PROGRAM : "tuyển sinh"
  UNIVERSITY ||--o{ SOURCE : "công bố qua"
  PROGRAM ||--|{ PROGRAM_NAME : "tên theo năm"
  PROGRAM ||--o{ PROGRAM_CODE : "mã theo năm"
  PROGRAM ||--o{ PROGRAM_RELATION : "tách, gộp, thay thế"
  PROGRAM ||--o{ RESULT : "có"
  METHOD ||--o{ RESULT : "phân biệt"
  ROUND ||--o{ RESULT : "phân biệt"
  CAMPUS |o--o{ RESULT : "phân biệt"
  RESULT ||--|{ RESULT_VERSION : "lịch sử"
  RESULT_VERSION ||--|{ SCORE_LINE : "tổ hợp + nhóm"
  RESULT_VERSION ||--|{ EVIDENCE : "căn cứ"
  DOCUMENT ||--o{ EVIDENCE : "là"
  SOURCE ||--o{ DOCUMENT : "cung cấp"
  SOURCE ||--o{ CRAWL_RUN : "được chạy"
  DOCUMENT ||--o{ STAGING_RECORD : "trích xuất thành"
  STAGING_RECORD }o--o| RESULT_VERSION : "đóng góp vào"
```

Schema vật lý: `apps/api/migrations/0001_init.sql`.

## 2. Từ điển khái niệm

| Khái niệm | Bảng | Ý nghĩa |
|---|---|---|
| Chương trình | `programs` | Danh tính nội bộ. Tên và mã nằm ở bảng riêng theo năm |
| Kết quả logic | `results` | Khóa 6 chiều, có unique index. `campus_id` trống là "không phân biệt cơ sở" |
| Phiên bản | `result_versions` | Nội dung kết quả tại một thời điểm và trạng thái vòng đời |
| Dòng tiêu chí | `score_lines` | Điểm theo tổ hợp và nhóm đối tượng, luôn kèm thang điểm |
| Bằng chứng | `version_evidence` | `direct`: tài liệu chứa nội dung; `inherited`: mang sang từ phiên bản trước |
| Bản ghi staging | `staging_records` | Một dòng crawler đọc được, giữ cả dữ liệu gốc và phần quản trị viên sửa |
| Nguồn | `sources` | Gắn với một trường, có cờ chính thức và quy tắc mặc định đã duyệt |

Hai trạng thái `Normalized`, `Matched`, `Ready` của thiết kế 01 là các bước trong một lần xử lý, không lưu riêng. Bản ghi hoặc đi hết đến `promoted`, hoặc dừng ở `needs_review` hay `unresolved` kèm lý do.

## 3. Các lựa chọn kỹ thuật chờ duyệt

| # | Lựa chọn | Lý do | Đánh đổi |
|---|---|---|---|
| T1 | Trang chi tiết gọi API từ trình duyệt, URL dạng `/chuong-trinh/<id>` | Dữ liệu hiện ngay sau khi xuất bản, không phải build lại | SEO yếu |
| T2 | Quản trị viên đăng nhập bằng Cloudflare Access; Worker tự xác minh JWT và đối chiếu bảng `admins` | Không phải tự lưu mật khẩu | Chỉ có một vai trò quản trị |
| T3 | Trang quản trị và `/admin/*` dùng chung tên miền | Không cần CORS cho cookie đăng nhập | Phải cấu hình Worker route trên tên miền quản trị |
| T4 | Quy tắc vòng đời đặt trong trigger của DB | Mọi đường ghi đều bị ràng buộc như nhau | Muốn sửa dữ liệu lịch sử phải có migration |
| T5 | Mỗi lần gọi xử lý tối đa 3 bản ghi, crawler gọi lặp lại | D1 miễn phí cho 50 truy vấn mỗi lần gọi Worker | Tài liệu lớn xử lý chậm hơn |
| T6 | Điểm lưu dạng số nguyên phần nghìn | So sánh chính xác, không lệch do số thực | Phải quy đổi khi hiển thị |
| T7 | Người dùng chỉ thấy link nguồn, không tải được bản lưu trong R2 | Chưa rõ quyền phát hành lại tài liệu của trường | Trường gỡ trang thì người dùng mất chỗ đối chiếu |
| T8 | Cảnh báo khi điểm lệch từ 10% thang điểm so với năm trước | Giúp phát hiện đọc nhầm cột | Ngưỡng tạm, chưa dựa trên dữ liệu thật |
| T9 | Giao diện dùng Vue 3 + Vite thay cho Next.js (đã duyệt ngày 23/12/2026) | Theo lựa chọn của chủ dự án; không dùng thư viện UI ngoài | SEO cần xử lý riêng nếu ưu tiên sau này |

## 4. Chưa làm trong bản này

- Nối hoặc tách lại danh tính chương trình bị ghép sai (thiết kế 02, mục 6).
- Phân loại vào ngành chuẩn hóa; trang so sánh nhiều chương trình.
- Nguồn chứa điểm của nhiều trường.
- OCR cho PDF scan. Tài liệu loại này được ghi lỗi `pdf_has_no_text_layer`.
- Màn hình thêm cơ sở và sửa phiên bản sai. API đã có, giao diện chưa có.

## 5. Rủi ro cần theo dõi

- Tra cứu dùng `LIKE` nên quét nhiều dòng. D1 miễn phí giới hạn số dòng đọc mỗi ngày và truy vấn sẽ lỗi khi vượt. Khi dữ liệu lớn cần chuyển sang FTS5 hoặc file chỉ mục tĩnh.
- Tên miền dạng `admin.uniscore.dominhtien.click` có hai cấp con. Cần kiểm tra chứng chỉ TLS khi cấu hình.
