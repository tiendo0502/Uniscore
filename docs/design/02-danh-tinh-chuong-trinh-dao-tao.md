# Thiết kế 02: Danh tính chương trình đào tạo

> **Trạng thái:** Đã duyệt ngày 23/12/2026, đã cập nhật vào plan.md\
> **Phạm vi:** Thiết kế nghiệp vụ (Giai đoạn 1), không gồm schema vật lý, API hay code\
> **Liên quan:** plan.md mục 2, 4.2, 5, 8 (trường hợp 1–5, 11); thiết kế 01 mục 3

## 1. Các quyết định đã duyệt

| # | Quyết định | Hệ quả chính |
|---|---|---|
| P1 | Tên, mã và loại chương trình là thuộc tính có lịch sử; danh tính là định danh nội bộ | Đổi tên hoặc đổi mã không tự động tạo chương trình mới |
| P2 | Hai mục được trường công bố tách biệt trong cùng một năm là hai chương trình khác nhau | Có một quy tắc chặn gộp rõ ràng, dễ kiểm tra |
| P3 | Không chắc có phải chương trình cũ hay không thì tạo chương trình mới và ghi "nghi liên quan" | Điểm năm đó vẫn xuất bản được; xu hướng tạm thời bị ngắt |
| P4 | Cùng tên nhưng khác mã phải được quản trị viên xác nhận, có thể duyệt theo lô | An toàn hơn nhưng tốn công khi mã thay đổi hàng loạt |
| P5 | Tách hoặc gộp chương trình thì tạo danh tính mới, không nối đường xu hướng | Biểu đồ không so sánh nhầm hai chương trình khác bản chất |

## 2. Định nghĩa

**Chương trình đào tạo** là một mục tuyển sinh mà trường công bố riêng và duy trì qua các năm.

### 2.1. Yếu tố làm nên chương trình khác nhau

- Trường.
- Loại chương trình: chuẩn, chất lượng cao, tiên tiến, quốc tế, liên kết...
- Chuyên ngành hoặc định hướng, nếu trường tuyển sinh riêng.
- Ngôn ngữ giảng dạy hoặc đối tác liên kết, nếu trường tuyển sinh riêng.

### 2.2. Yếu tố không làm nên chương trình khác nhau

| Khác nhau về | Xử lý theo thiết kế 01 |
|---|---|
| Tổ hợp môn, nhóm đối tượng | Dòng tiêu chí |
| Phương thức, đợt, năm | Chiều trong khóa kết quả |
| Cơ sở | Chiều trong khóa kết quả |

**Lưu ý về mã xét tuyển:** trường có thể dùng nhiều mã cho cùng một chương trình, ví dụ mỗi tổ hợp hoặc mỗi cơ sở một mã. Vì vậy, một chương trình có thể có nhiều mã trong cùng một năm, và khác mã chưa đủ để kết luận là khác chương trình.

## 3. Hai câu hỏi phải tách riêng

1. **Trong năm này**, bản ghi thuộc mục tuyển sinh nào của trường?
2. **Qua các năm**, mục đó có phải là chương trình đã có trước đây không?

Câu 1 quyết định điểm có được xuất bản hay không. Câu 2 chỉ quyết định có nối lịch sử hay không. Nếu câu 1 đã rõ mà câu 2 chưa rõ thì vẫn xuất bản được điểm của năm đó.

Nếu câu 1 chưa rõ (ví dụ nguồn chỉ ghi "Công nghệ thông tin" trong khi trường có cả hệ chuẩn và chất lượng cao), bản ghi chuyển sang `NeedsReview` và không được xuất bản.

## 4. Quy tắc ghép

### 4.1. Chuẩn hóa tên trước khi so sánh

- **Được làm:** thống nhất chữ hoa/thường, khoảng trắng, dấu câu, cách đặt dấu (`hoá`/`hóa`), và mở rộng từ viết tắt trong danh mục đã duyệt (`CLC` → `chất lượng cao`).
- **Không được làm:** bỏ các từ chỉ loại chương trình, ngôn ngữ, định hướng, đối tác; bỏ dấu tiếng Việt để ghép tự động.

### 4.2. Điều kiện ghép tự động

Phải đạt **tất cả**:

1. Trường đã được xác định chắc chắn.
2. Tên chuẩn hóa trùng với tên hiện tại hoặc một tên lịch sử đã duyệt.
3. Loại chương trình trùng nhau và không bị thiếu.
4. Mã trùng với một mã đã biết, hoặc nguồn không cung cấp mã.
5. Chỉ có đúng một ứng viên.
6. Không vi phạm quy tắc chặn ở mục 4.3.

Điểm tương đồng tên chỉ dùng để sắp xếp gợi ý cho quản trị viên, không dùng để quyết định ghép.

### 4.3. Quy tắc chặn gộp

Không được coi hai mục là cùng một chương trình nếu trường công bố chúng tách biệt trong **cùng một năm**, trừ khi chúng chỉ khác nhau ở các yếu tố tại mục 2.2.

Quy tắc này áp dụng cho cả ghép tự động lẫn thủ công. Quản trị viên muốn bỏ qua phải nêu lý do và bằng chứng.

### 4.4. Bảng quyết định qua các năm

| Tên | Loại | Mã | Xử lý |
|---|---|---|---|
| Giống | Giống | Giống hoặc không có | Ghép tự động |
| Giống | Giống | Khác | Gợi ý cùng chương trình, chờ xác nhận |
| Khác | Giống | Giống | Chờ xem xét. Chỉ ghép khi có bằng chứng đổi tên |
| Giống | Khác | Bất kỳ | Mặc định là chương trình khác |
| Khác | Bất kỳ | Khác | Chương trình mới, trừ khi nguồn chính thức nói rõ là đổi tên |

**Bằng chứng đổi tên hợp lệ:** thông báo, đề án tuyển sinh hoặc quyết định của trường nêu rõ tên cũ và tên mới. Việc trùng mã, hoặc mục cũ biến mất khi mục mới xuất hiện, chỉ là dấu hiệu gợi ý.

## 5. Tách, gộp, tạm dừng

| Tình huống | Xử lý danh tính | Quan hệ được lưu |
|---|---|---|
| Đổi tên, có bằng chứng | Giữ nguyên, thêm tên mới vào lịch sử | Không cần |
| A tách thành A1 và A2, A không còn tuyển | A kết thúc; tạo A1, A2 | A1, A2 "tách từ" A |
| A vẫn tuyển, có thêm A1 | A giữ nguyên; tạo A1 | A1 "tách từ" A, nếu nguồn nêu rõ |
| A và B gộp thành C | A, B kết thúc; tạo C | C "gộp từ" A, B |
| B nhập vào A, A giữ tên và loại | A giữ nguyên; B kết thúc | B "nhập vào" A |
| Chương trình đổi loại (ví dụ chất lượng cao thành chuẩn quốc tế) | Tạo mới, trừ khi trường nói rõ chỉ đổi tên gọi | Mới "thay thế" cũ, nếu nguồn nêu rõ |
| Không tuyển một hoặc vài năm rồi tuyển lại | Giữ nguyên nếu đạt quy tắc ghép | Không cần |
| Chưa đủ căn cứ | Tạo mới | "Nghi liên quan", chỉ hiển thị nội bộ |

"Kết thúc" nghĩa là không còn tuyển sinh. Dữ liệu và trang chi tiết cũ vẫn được giữ.

## 6. Sửa khi đã ghép sai

**Vì sao mặc định là không ghép:** ghép nhầm tạo ra xu hướng sai mà người dùng khó phát hiện. Tách nhầm chỉ làm đứt xu hướng và có thể nối lại sau.

- **Nối hai danh tính bị tách nhầm:** giữ danh tính có trước; danh tính còn lại trỏ sang nó và đường dẫn cũ vẫn dùng được. Kết quả tuyển sinh không bị sửa nội dung.
- **Chặn khi nối:** nếu hai bên cùng có kết quả trùng cả 5 chiều còn lại của khóa, không được nối cho đến khi quản trị viên xử lý xong trùng lặp.
- **Tách danh tính bị ghép nhầm:** tạo danh tính mới, rồi xử lý từng kết quả sai theo quy tắc "gắn sai khóa" của thiết kế 01 mục 4.
- Mọi thao tác nối và tách đều ghi người thực hiện, lý do và bằng chứng.

## 7. Hiển thị công khai

- Dùng tên theo **năm của kết quả** khi xem điểm năm đó; dùng tên mới nhất cho tiêu đề trang chương trình.
- Tìm kiếm được bằng cả tên cũ và mã cũ.
- Đường xu hướng chỉ nối trong cùng một danh tính. Quan hệ tách, gộp, thay thế hiển thị dưới dạng ghi chú có liên kết.
- Quan hệ "nghi liên quan" không hiển thị công khai.

## 8. Ví dụ minh họa

*Tên trường, mã và tình huống đều là giả định.*

| Năm trước | Năm sau | Kết luận |
|---|---|---|
| Công nghệ thông tin, mã 101 | Công Nghệ Thông Tin, mã 101 | Cùng chương trình, ghép tự động |
| Công nghệ thông tin, mã 101 | Công nghệ thông tin, mã IT1 | Gợi ý cùng chương trình, chờ xác nhận |
| Công nghệ thông tin, mã 101 | Công nghệ thông tin **và** Công nghệ thông tin CLC, đều mã 101 | Hệ chuẩn nối với năm trước; CLC là chương trình mới |
| Kỹ thuật phần mềm, mã 103 | Công nghệ phần mềm, mã 103, không có thông báo đổi tên | Tạo mới, "nghi liên quan" nếu quản trị viên không tìm được bằng chứng |
| Marketing, mã 201 | Marketing số **và** Quản trị thương hiệu, trường thông báo tách ngành | Hai chương trình mới, "tách từ" Marketing |

## 9. Nội dung đã sửa trong plan.md

- **Mục 4.2:** bổ sung định nghĩa ở mục 2, quan hệ tách/gộp/thay thế, và việc một chương trình có thể có nhiều mã trong cùng một năm. Thay "có thể gắn với một cơ sở" bằng "có thể tuyển sinh tại một hoặc nhiều cơ sở", để khớp với khóa kết quả của thiết kế 01.
- **Mục 5:** bổ sung điều kiện ghép tự động (4.2), quy tắc chặn gộp (4.3) và mặc định tạo mới khi chưa đủ căn cứ nối lịch sử.
- **Mục 6:** bổ sung quy tắc hiển thị tên theo năm và chỉ nối xu hướng trong cùng danh tính.
- **Mục 8:** ghi chú trường hợp 3, 4, 5 đã được xử lý trong thiết kế 02.

## 10. Chưa giải quyết trong tài liệu này

- Trường đổi tên, sáp nhập hoặc tách cơ sở thành trường riêng. Quy tắc ở đây giả định trường đã được xác định đúng.
- Danh mục loại chương trình và danh mục từ viết tắt.
- Cách phân loại chương trình vào ngành chuẩn hóa.
