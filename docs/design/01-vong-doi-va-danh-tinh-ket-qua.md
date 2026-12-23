# Thiết kế 01: Vòng đời dữ liệu và danh tính "kết quả logic"

> **Trạng thái:** Đã duyệt ngày 23/12/2026, đã cập nhật vào plan.md\
> **Phạm vi:** Thiết kế nghiệp vụ (Giai đoạn 1), không gồm schema vật lý, API hay code\
> **Liên quan:** plan.md mục 4.3, 4.4, 4.5, 7, 8, 10

## 1. Các quyết định đã duyệt

| # | Quyết định | Hệ quả chính |
|---|---|---|
| Q1 | Tách vòng đời chung thành 3 vòng đời: tài liệu, bản ghi staging, phiên bản kết quả | Hết mâu thuẫn thứ tự giữa mục 4.4, 4.5 và 7 |
| Q2 | Kết quả logic được xác định bởi 6 chiều: chương trình, năm, phương thức, đợt, cơ sở, loại điểm | Có căn cứ để chống trùng và tạo phiên bản |
| Q3 | Tổ hợp môn và nhóm đối tượng là **dòng tiêu chí** trong phiên bản, không nằm trong khóa | Sửa điểm một tổ hợp sẽ tạo phiên bản mới cho cả kết quả |
| Q4 | Điểm sàn được lưu thành kết quả riêng, nhưng MVP chưa hiển thị công khai | Điểm sàn không thể ghi đè hoặc lẫn vào điểm chuẩn |
| Q5 | Trong MVP, quản trị viên xác minh 100% phiên bản, được duyệt theo lô từng tài liệu | Chưa cần chốt ngưỡng tự động xác minh |

## 2. Vòng đời dữ liệu

### 2.1. Vấn đề trong plan ban đầu

- Mục 4.5 đặt `Validated` trước `Matched`; mục 4.4 và 7.1 đặt ghép nối trước kiểm tra.
- Mục 7.1 đưa dữ liệu vào staging sau khi ghép; mục 7.3 lại phát hiện mơ hồ từ bản ghi đã ở staging.

Nguyên nhân là một chuỗi trạng thái đang mô tả ba đối tượng khác nhau. Một PDF có thể sinh ra hàng trăm bản ghi, mỗi bản ghi có tiến độ riêng, nên không thể dùng chung một trạng thái.

### 2.2. Ba vòng đời

**A. Tài liệu nguồn**

`Discovered → Collected → Extracted`

- Lỗi: `CollectFailed` (không tải được), `ExtractFailed` (không đọc được hoặc bảng vỡ; chuyển nhập tay hoặc OCR).

**B. Bản ghi staging**

`Extracted → Normalized → [K1] → Matched → [K2] → Ready → Promoted`

- Nhánh phụ: `NeedsReview` (chờ quản trị viên), `Unresolved` (chưa đủ căn cứ, giữ lại), `Rejected` (loại, có lý do).
- `Promoted` nghĩa là bản ghi đã tạo phiên bản ứng viên, hoặc đã được gắn làm bằng chứng cho phiên bản có sẵn.
- Nhiều bản ghi staging có thể cùng góp dòng tiêu chí vào một phiên bản.

**C. Phiên bản kết quả**

`Candidate → Verified → Published → Superseded`

- Nhánh phụ: `Rejected` (không đạt xác minh), `Withdrawn` (đã xuất bản nhưng phải gỡ vì sai).

**Staging là vùng chứa, không phải một bước.** Bản ghi nằm trong staging từ lúc trích xuất đến khi được `Promoted`, `Rejected` hoặc giữ ở `Unresolved`.

### 2.3. Hai lần kiểm tra

| | K1: kiểm tra bản ghi | K2: kiểm tra ngữ cảnh |
|---|---|---|
| Thời điểm | Trước khi ghép nối | Sau khi ghép nối |
| Câu hỏi | Bản thân dữ liệu có đọc được và hợp lệ không? | Dữ liệu có hợp lý so với những gì đã có không? |
| Chặn | Điểm không phải số; điểm vượt thang; năm trước 2020; thiếu thang điểm hoặc loại điểm | Thiếu chiều trong khóa; không có nguồn chính thức; mâu thuẫn với phiên bản đang xuất bản |
| Chỉ cảnh báo | Thiếu chỉ tiêu | Điểm lệch nhiều so với năm trước |

Bản ghi bị chặn chuyển sang `NeedsReview`, không bị xóa. Ngưỡng "lệch nhiều" sẽ chốt trong bộ quy tắc chất lượng dữ liệu.

### 2.4. Quy tắc bắt buộc

1. Mỗi kết quả logic có tối đa **một** phiên bản `Published` tại một thời điểm.
2. Xuất bản phiên bản mới và chuyển phiên bản cũ sang `Superseded` là một thao tác, không có khoảng trống ở giữa.
3. Phiên bản phải có ít nhất một tài liệu chính thức mới được chuyển sang `Verified`.
4. Nội dung phiên bản không được sửa sau khi `Verified`. Muốn sửa thì tạo phiên bản mới.
5. Muốn quay về nội dung cũ thì tạo phiên bản mới có nội dung đó, không kích hoạt lại phiên bản cũ.
6. Nếu phiên bản bị `Withdrawn` và chưa có bản thay thế, trang công khai hiển thị "đang rà soát", không tự hiện lại phiên bản trước.
7. Mọi lần chuyển trạng thái đều ghi người hoặc thành phần thực hiện, thời điểm và lý do.

## 3. Danh tính kết quả logic

### 3.1. Khóa nghiệp vụ

Hai bản ghi thuộc **cùng một kết quả logic** khi trùng cả 6 chiều:

| Chiều | Ghi chú |
|---|---|
| Chương trình đào tạo | Danh tính nội bộ sau khi ghép, không phải mã ngành hay tên. Đã bao hàm trường |
| Năm tuyển sinh | |
| Phương thức | Phương thức chuẩn hóa. Các kỳ thi riêng khác nhau là các phương thức khác nhau |
| Đợt | Đợt chính, bổ sung lần 1, lần 2... |
| Cơ sở | Cơ sở cụ thể, hoặc "không phân biệt cơ sở" |
| Loại điểm | Điểm chuẩn trúng tuyển, hoặc điểm sàn/ngưỡng nhận hồ sơ |

**"Không áp dụng" khác "chưa biết".** "Không phân biệt cơ sở" là giá trị hợp lệ. Nếu chưa xác định được một chiều, bản ghi chuyển sang `NeedsReview` và không được tạo kết quả.

Nếu tài liệu không ghi đợt, chỉ gán "đợt chính" khi quy tắc của nguồn đó đã được quản trị viên duyệt.

### 3.2. Những gì không nằm trong khóa

| Thông tin | Nằm ở đâu | Lý do |
|---|---|---|
| Tổ hợp môn, nhóm đối tượng (nam/nữ, khu vực...) | Dòng tiêu chí | Thường được công bố và điều chỉnh cùng nhau |
| Giá trị điểm, thang điểm | Thuộc tính của dòng | Sửa thang điểm là đính chính, không phải kết quả mới |
| Tiêu chí phụ (thứ tự nguyện vọng, điểm môn tối thiểu) | Thuộc tính của dòng | Bổ sung cho điểm chuẩn |
| Chỉ tiêu | Dòng hoặc phiên bản | Tùy mức chi tiết trường công bố, có thể trống |
| Tên và mã theo nguồn, tài liệu nguồn | Bằng chứng | Có thể khác nhau giữa các nguồn |

Plan ban đầu (mục 4.3) vừa nói tiêu chí tách ra nhiều *kết quả*, vừa nói một *phiên bản* chứa nhiều tiêu chí. Thiết kế này chọn cách thứ hai.

**Phương án không chọn:** đưa tổ hợp vào khóa. Lịch sử từng tổ hợp sẽ gọn hơn, nhưng số kết quả tăng mạnh và một lần đính chính của trường bị tách thành nhiều phiên bản rời rạc.

### 3.3. Danh tính dòng tiêu chí

Trong một phiên bản, mỗi dòng được xác định bởi **tổ hợp + nhóm đối tượng**. Cả hai có thể là "áp dụng chung". Nhờ đó có thể so sánh từng dòng giữa hai phiên bản hoặc hai năm.

**Điểm quy đổi:**
- Nguồn công bố cả điểm gốc và điểm quy đổi: điểm gốc là giá trị chính, điểm quy đổi là giá trị phụ có nhãn.
- Nguồn chỉ công bố điểm quy đổi: lưu và hiển thị đúng là điểm quy đổi, không tính ngược ra điểm gốc.

## 4. Khi có dữ liệu mới: tạo mới, tạo phiên bản hay gắn bằng chứng?

So sánh theo giá trị đã chuẩn hóa: `24,5` và `24.50` cùng thang là bằng nhau.

| Tình huống (nguồn chính thức) | Xử lý |
|---|---|
| Chưa có kết quả nào trùng khóa | Tạo kết quả logic và phiên bản 1 |
| Trùng khóa, các dòng giống nhau | Gắn thêm bằng chứng, không tạo phiên bản |
| Trùng khóa, có thêm dòng mới | Tạo phiên bản mới gồm dòng cũ và dòng mới |
| Trùng khóa, tài liệu mới **thiếu** một số dòng | Không xóa dòng cũ. Chỉ bỏ khi tài liệu nói rõ là hủy |
| Trùng khóa, điểm khác, tài liệu ghi rõ là điều chỉnh/đính chính | Tạo phiên bản mới, lý do "nguồn điều chỉnh" |
| Trùng khóa, điểm khác, không có thông báo điều chỉnh | Đánh dấu mâu thuẫn và chuyển xem xét. Phiên bản đang xuất bản giữ nguyên |
| Phát hiện UniScore trích xuất hoặc nhập sai | Tạo phiên bản mới, lý do "UniScore sửa lỗi" |
| Phát hiện gắn sai khóa (nhầm chương trình, đợt...) | `Withdrawn` ở kết quả sai, tạo phiên bản ở kết quả đúng, ghi liên kết trong nhật ký |

Dữ liệu từ nguồn thứ cấp không tạo phiên bản và không làm bằng chứng, chỉ dùng để gợi ý đối chiếu.

Phải tách lý do "nguồn điều chỉnh" và "UniScore sửa lỗi", để trang công khai không khiến người dùng hiểu nhầm rằng trường đã đổi điểm.

## 5. Ví dụ minh họa

*Số liệu giả định, không phải điểm thật.*

Kết quả logic: `CNTT chất lượng cao, Trường X | 2024 | Điểm thi THPT | Đợt chính | Không phân biệt cơ sở | Điểm chuẩn`

| Sự kiện | A00 (thang 30) | A01 (thang 30) | Kết quả xử lý |
|---|---|---|---|
| Trường đăng thông báo trên web | 25,50 | 25,50 | Phiên bản 1, xuất bản |
| Tìm thấy PDF quyết định, điểm giống | 25,50 | 25,50 | Gắn bằng chứng vào phiên bản 1 |
| Trường đăng thông báo đính chính A01 | 25,50 | 25,75 | Phiên bản 2 xuất bản, phiên bản 1 thành `Superseded` |
| Trường đăng điểm đợt bổ sung | 26,00 | 26,00 | **Kết quả logic khác**, vì khác đợt |
| Chương trình CNTT chuẩn, cùng mã ngành | 24,00 | 24,00 | **Kết quả logic khác**, vì khác chương trình |

## 6. Nội dung đã sửa trong plan.md

- **Mục 4.3**, thay câu "Một chương trình có thể có nhiều kết quả theo phương thức, đợt, tiêu chí, cơ sở hoặc nhóm xét tuyển" bằng: "Một chương trình có thể có nhiều kết quả theo năm, phương thức, đợt, cơ sở và loại điểm. Tổ hợp và nhóm đối tượng là các dòng tiêu chí trong phiên bản kết quả."
- **Mục 4.4**, thay bước 4–10 bằng: "4. Trích xuất và đưa vào staging. 5. Chuẩn hóa. 6. Kiểm tra bản ghi (K1). 7. Ghép nối. 8. Kiểm tra ngữ cảnh (K2). 9. Tạo phiên bản ứng viên hoặc gắn bằng chứng. 10. Xác minh và xuất bản."
- **Mục 4.5**, thay chuỗi vòng đời bằng ba vòng đời ở mục 2.2.
- **Mục 7.1**, thay luồng bằng: `Nguồn chính thức → Thu thập → Lưu tài liệu gốc → Trích xuất vào staging → Chuẩn hóa → K1 → Ghép nối → K2 → Phiên bản ứng viên → Xác minh → Xuất bản`
- **Mục 7.2**, bổ sung bảng quyết định ở mục 4.
- **Mục 10**, bỏ "Quy tắc cụ thể để xác định hai bản ghi là cùng một kết quả logic"; ghi chú MVP không tự động xác minh.

## 7. Chưa giải quyết trong tài liệu này

- Khi nào một chương trình đổi tên vẫn là cùng một chương trình (plan mục 8, trường hợp 3 và 4). Khóa ở mục 3.1 phụ thuộc vào quy tắc này, nên đây là việc nên làm tiếp theo.
- Tiêu chí phân xử khi hai nguồn chính thức mâu thuẫn. Tài liệu này mới quy định là phải chuyển xem xét.
- Danh mục chuẩn của phương thức và đợt tuyển sinh.
