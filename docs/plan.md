# UniScore --- Project Plan

> **Trạng thái:** Giai đoạn thiết kế\
> **Phạm vi tài liệu:** Kế hoạch sản phẩm, kiến trúc tổng thể và thiết
> kế nghiệp vụ logic\
> **Lưu ý:** Tài liệu này chưa bao gồm code, database schema vật lý,
> migration, API implementation, crawler implementation hoặc triển khai
> thực tế.

## 1. Tổng quan dự án

**UniScore** là nền tảng phi lợi nhuận tổng hợp dữ liệu điểm chuẩn tuyển
sinh đại học tại Việt Nam.

Mục tiêu: - Tra cứu điểm chuẩn theo trường, ngành, chương trình, năm và
phương thức xét tuyển. - So sánh điểm chuẩn giữa các năm và giữa các
chương trình. - Theo dõi xu hướng điểm chuẩn. - Cung cấp nguồn dẫn chứng
chính thức để người dùng kiểm tra độ tin cậy. - Lưu giữ lịch sử thay đổi
dữ liệu, không ghi đè mất các phiên bản cũ.

### Phạm vi dữ liệu

-   Phạm vi địa lý: toàn quốc.
-   Đối tượng: các trường đại học và chương trình đào tạo.
-   Thời gian: từ năm 2020 đến hiện tại.
-   Phương thức: tất cả phương thức tuyển sinh có công bố dữ liệu phù
    hợp.
-   Ngôn ngữ giao diện: tiếng Việt.

### Người dùng

  -----------------------------------------------------------------------
  Nhóm                                Quyền và nhu cầu
  ----------------------------------- -----------------------------------
  Người dùng công khai                Tra cứu, lọc, xem chi tiết, so sánh
                                      và xem nguồn dữ liệu; không cần tài
                                      khoản

  Quản trị viên                       Xem dữ liệu thu thập, xử lý trường
                                      hợp chưa khớp, xác minh và xuất bản
                                      dữ liệu
  -----------------------------------------------------------------------

## 2. Nguyên tắc sản phẩm và nghiệp vụ đã chốt

1.  **Lịch sử phiên bản:** Giữ lại tất cả phiên bản. Giao diện công khai
    hiển thị phiên bản mới nhất đã được xác minh và xuất bản. Không ghi
    đè trực tiếp dữ liệu lịch sử.
2.  **Mapping thực thể:** Dùng mô hình hybrid. Có thể tự động ghép khi
    đủ chắc chắn; trường hợp không chắc chắn phải chuyển quản trị viên
    xem xét. Không quyết định chỉ dựa trên điểm confidence.
3.  **Nguồn xuất bản:** Chỉ nguồn chính thức từ trường đại học hoặc cơ
    quan nhà nước được dùng làm bằng chứng cho dữ liệu xuất bản. Nguồn
    thứ cấp chỉ hỗ trợ tìm kiếm đầu mối hoặc đối chiếu nội bộ.
4.  **Danh tính chương trình:** Mỗi chương trình đào tạo cụ thể của
    trường có danh tính riêng. Không gộp hai chương trình chỉ vì cùng mã
    ngành hoặc cùng ngành chuẩn hóa.
5.  **Dữ liệu điểm:** Giai đoạn đầu chỉ hỗ trợ giá trị điểm dạng số.
    Không triển khai xếp hạng hoặc trạng thái đỗ/trượt như một loại dữ
    liệu điểm.
6.  **Thang điểm:** Mỗi điểm phải gắn với thang điểm và ngữ cảnh tính
    điểm. Không so sánh trực tiếp các điểm thuộc thang khác nhau.
7.  **Điểm chuẩn và ngưỡng điều kiện:** Phải phân biệt điểm chuẩn trúng
    tuyển với điểm sàn, ngưỡng nhận hồ sơ, điểm ưu tiên hoặc điểm đã quy
    đổi.
8.  **Không bắt buộc mọi phương thức có tổ hợp môn:** Chỉ gắn tổ hợp khi
    phương thức/tiêu chí thực sự sử dụng tổ hợp.
9.  **Không giả định mọi trường đều công bố chỉ tiêu chi tiết:** Chỉ
    tiêu là thông tin có thể có hoặc không.

## 3. Kiến trúc công nghệ đã chốt

  -----------------------------------------------------------------------
  Thành phần                          Công nghệ / lựa chọn
  ----------------------------------- -----------------------------------
  Frontend công khai                  Next.js, TypeScript, Tailwind CSS

  Admin frontend                      Next.js, TypeScript, Tailwind CSS

  Cách triển khai frontend            Static export trên Cloudflare Pages

  Backend/API                         Cloudflare Workers + TypeScript

  Database                            Cloudflare D1

  Lưu trữ tài liệu                    Cloudflare R2, bucket riêng tư

  Queue                               Cloudflare Queues, chỉ dùng nếu quy
                                      trình bất đồng bộ cần thiết

  Crawler                             Python chạy bằng GitHub Actions

  PDF parsing                         PyMuPDF trên GitHub Actions runner

  CI/CD                               GitHub Actions

  Repository                          Public monorepo trên GitHub

  Hosting mục tiêu                    Cloudflare Free tier, serverless,
                                      không dùng VPS
  -----------------------------------------------------------------------

### Domain dự kiến

-   `uniscore.dominhtien.click`: website công khai.
-   `admin.uniscore.dominhtien.click`: trang quản trị.
-   `api.uniscore.dominhtien.click`: API.
-   `docs.uniscore.dominhtien.click`: tài liệu dự án.

Đây là phương án tên miền dự kiến, không có nghĩa các subdomain đã được
cấu hình.

### Nguyên tắc chi phí

-   Ưu tiên vận hành ở mức 0 đồng bằng các gói miễn phí.
-   Không dùng VPS hoặc dịch vụ cần máy chủ chạy liên tục.
-   Không chủ động thiết kế phụ thuộc dịch vụ trả phí định kỳ.
-   Mục tiêu 0 đồng chỉ khả thi khi lưu lượng và khối lượng dữ liệu nằm
    trong hạn mức miễn phí; hạn mức và chính sách nhà cung cấp có thể
    thay đổi.
-   Tác vụ PDF nặng chạy trên GitHub Actions, không xử lý nặng trong
    Worker.

## 4. Các miền dữ liệu nghiệp vụ (Logical Data Domains)

Đây là mô hình khái niệm ở cấp nghiệp vụ, chưa phải database schema vật
lý.

### 4.1. Trường đại học và địa lý

Các thực thể khái niệm: - Tỉnh/thành phố. - Trường đại học. - Cơ
sở/campus. - Mã định danh trường từ các nguồn khác nhau. - Tên gọi khác
và tên lịch sử của trường/cơ sở.

Quan hệ và quy tắc: - Một trường có thể có nhiều cơ sở. - Một trường có
thể có nhiều mã định danh hoặc tên gọi khác nhau. - Tên trường và địa
giới hành chính có thể thay đổi theo thời gian; cần giữ được ngữ cảnh
lịch sử. - Không dùng tên hiển thị làm định danh duy nhất.

### 4.2. Cấu trúc ngành và chương trình đào tạo

Các thực thể khái niệm: - Nhóm ngành chuẩn hóa. - Ngành chuẩn hóa. -
Chương trình đào tạo cụ thể của trường. - Mã chương trình từ nguồn. -
Lịch sử phân loại chương trình vào ngành chuẩn hóa.

Quan hệ và quy tắc: - Một nhóm ngành có nhiều ngành. - Một ngành chuẩn
hóa có thể liên kết với nhiều chương trình đào tạo của nhiều trường. -
Một trường có nhiều chương trình đào tạo. - Một chương trình thuộc một
trường; có thể tuyển sinh tại một hoặc nhiều cơ sở nếu thông tin này được
công bố. - Các
chương trình chuẩn, chất lượng cao, tiên tiến, quốc tế hoặc chương trình
có định hướng riêng phải giữ danh tính riêng khi trường công bố là các
chương trình khác nhau. - Mã ngành/mã chương trình có thể thay đổi hoặc
không thống nhất giữa nguồn; không dùng mã làm định danh bất biến. -
Việc thay đổi phân loại ngành chuẩn hóa cần lưu lịch sử, không làm mất
phân loại trước đó.

Danh tính chương trình (chi tiết:
`docs/design/02-danh-tinh-chuong-trinh-dao-tao.md`):

-   Chương trình đào tạo là một mục tuyển sinh mà trường công bố riêng và
    duy trì qua các năm. Tên, mã và loại là thuộc tính có lịch sử, không
    phải danh tính.
-   Khác loại chương trình, chuyên ngành/định hướng, ngôn ngữ giảng dạy
    hoặc đối tác liên kết được tuyển sinh riêng thì là chương trình khác.
-   Chỉ khác tổ hợp, nhóm đối tượng, phương thức, đợt hoặc cơ sở thì vẫn
    là cùng một chương trình.
-   Một chương trình có thể có nhiều mã trong cùng một năm.
-   Tách hoặc gộp thành chương trình mới thì tạo danh tính mới và lưu quan
    hệ "tách từ", "gộp từ", "nhập vào" hoặc "thay thế". Chương trình cũ
    vẫn tuyển và giữ tên, loại thì giữ nguyên danh tính.

### 4.3. Tuyển sinh và điểm

Các thực thể khái niệm: - Năm tuyển sinh. - Phương thức tuyển sinh. -
Đợt/chiến dịch tuyển sinh. - Kết quả tuyển sinh logic. - Phiên bản kết
quả tuyển sinh. - Tiêu chí hoặc nhóm xét tuyển. - Điểm tuyển sinh. - Chỉ
tiêu. - Thang điểm. - Môn học. - Tổ hợp môn và thành phần tổ hợp.

Quan hệ và quy tắc: - Một năm tuyển sinh có thể có nhiều đợt/chiến
dịch. - Một chiến dịch gắn với phương thức hoặc ngữ cảnh tuyển sinh cụ
thể. - Một chương trình có thể có nhiều kết quả theo năm, phương thức,
đợt, cơ sở và loại điểm. Tổ hợp và nhóm đối tượng là các dòng tiêu chí
trong phiên bản kết quả, không tách thành kết quả riêng. - Hai bản ghi là
cùng một kết quả logic khi trùng cả 6 chiều: chương trình, năm, phương
thức, đợt, cơ sở và loại điểm. Bản ghi chưa xác định đủ 6 chiều phải chờ
xem xét. - Một kết quả logic có nhiều phiên
bản theo thời gian. - Một phiên bản có thể chứa nhiều tiêu chí; mỗi tiêu
chí có thể có điểm và chỉ tiêu tương ứng. - Một tiêu chí có thể liên kết
với tổ hợp môn; không phải tiêu chí nào cũng cần tổ hợp. - Một tổ hợp
gồm nhiều môn; một môn có thể xuất hiện trong nhiều tổ hợp. - Không đặt
giả định duy nhất theo `chương trình + năm + phương thức`; phải xét cả
đợt, cơ sở và loại điểm. - Điểm số phải được hiểu cùng
thang điểm, loại điểm và ngữ cảnh tính. - Điểm ưu tiên, điểm quy đổi và
điểm chuẩn phải được phân biệt rõ. - Chỉ tiêu có thể không có dữ liệu
nếu trường không công bố.

### 4.4. Thu thập và chuẩn hóa dữ liệu

Các thực thể khái niệm: - Nguồn thu thập. - Quy tắc thu thập của
nguồn. - Lần chạy crawler. - Tài liệu nguồn. - Bản ghi staging. - Kết
quả ghép nối thực thể. - Liên kết bằng chứng giữa phiên bản dữ liệu và
tài liệu nguồn.

Luồng nghiệp vụ: 1. Phát hiện nguồn dữ liệu. 2. Thu thập trang HTML hoặc
tài liệu PDF. 3. Lưu tài liệu gốc vào kho lưu trữ riêng tư. 4. Trích
xuất nội dung và đưa vào vùng staging. 5. Chuẩn hóa dữ liệu đã trích
xuất. 6. Kiểm tra bản ghi (K1): dữ liệu tự nó có hợp lệ không. 7. Ghép
trường, ngành và chương trình. 8. Kiểm tra ngữ cảnh (K2): đối chiếu với
dữ liệu đã có và bằng chứng nguồn. 9. Tạo phiên bản ứng viên hoặc gắn
bằng chứng cho phiên bản có sẵn. 10. Quản trị viên xác minh và xuất bản.

Quy tắc: - Crawler không được tự ý ghi trực tiếp vào dữ liệu công khai
đã xuất bản. - Dữ liệu chưa ghép chắc chắn phải chờ xử lý, không ép
ghép. - Mỗi lần chạy cần truy vết được trạng thái, số lượng xử lý và
lỗi. - Tài liệu nguồn cần truy vết được URL, tiêu đề, loại tài liệu, dấu
vân tay nội dung và thời điểm thu thập. - Một phiên bản kết quả có thể
được hỗ trợ bởi nhiều tài liệu chính thức. - Nguồn thứ cấp không được
dùng làm bằng chứng xuất bản.

### 4.5. Quản trị, xác minh và xuất bản

Các thực thể khái niệm: - Tài khoản quản trị viên. - Công việc xác
minh. - Sự kiện xác minh. - Sự kiện xuất bản. - Nhật ký kiểm toán.

Vòng đời dữ liệu gồm ba vòng đời riêng:

-   Tài liệu nguồn: `Discovered → Collected → Extracted`
-   Bản ghi staging:
    `Extracted → Normalized → [K1] → Matched → [K2] → Ready → Promoted`
-   Phiên bản kết quả: `Candidate → Verified → Published → Superseded`

Staging là vùng chứa bản ghi từ lúc trích xuất đến khi xử lý xong, không
phải một bước. Các nhánh lỗi và quy tắc chuyển trạng thái nằm trong
`docs/design/01-vong-doi-va-danh-tinh-ket-qua.md` của repo UniScore.

Trong MVP, quản trị viên xác minh 100% phiên bản, duyệt theo lô từng tài
liệu; không tự động xác minh.

Quy tắc: - Ghi nhận người/thành phần thực hiện và kết quả của các thao
tác quan trọng. - Các trường hợp ghép nối không chắc chắn, dữ liệu mâu
thuẫn hoặc thiếu bằng chứng phải được xem xét. - Chỉ xuất bản khi có
bằng chứng nguồn chính thức và dữ liệu vượt qua kiểm tra nghiệp vụ. -
Nếu nguồn chính thức cập nhật điểm khác với dữ liệu đã xuất bản, tạo
phiên bản mới cho cùng kết quả logic; giữ phiên bản cũ và dấu vết
nguồn. - Phiên bản cũ không bị xóa; trạng thái hiện hành được xác định
thông qua vòng đời xuất bản. - Mọi chỉnh sửa, xác minh và xuất bản cần
có lịch sử kiểm toán.

## 5. Nguyên tắc xác định danh tính và ghép nối

Các đối tượng cần ghép: - Trường đại học. - Cơ sở. - Ngành chuẩn hóa. -
Chương trình đào tạo. - Năm, phương thức và đợt tuyển sinh. - Tiêu chí
xét tuyển.

Việc ghép nối cần kết hợp: - Độ tương đồng tên gọi và mã từ nguồn. - Ngữ
cảnh trường/cơ sở. - Ngữ cảnh năm và phương thức tuyển sinh. - Lịch sử
tên gọi hoặc mã. - Độ đầy đủ của dữ liệu. - Mức độ tin cậy của nguồn. -
Các quy tắc kiểm tra tính hợp lệ.

Kết quả ghép nối: - Ghép tự động khi bằng chứng đủ rõ và các quy tắc đều
đạt. - Chuyển quản trị viên xem xét khi có mơ hồ hoặc xung đột. - Giữ
trạng thái chưa xác định khi không đủ căn cứ. - Không gộp hai chương
trình chỉ vì tên hoặc mã ngành giống nhau.

Quy tắc ghép chương trình (chi tiết:
`docs/design/02-danh-tinh-chuong-trinh-dao-tao.md`):

-   Chỉ ghép tự động khi đạt tất cả: trường đã xác định; tên chuẩn hóa
    trùng tên hiện tại hoặc tên lịch sử đã duyệt; cùng loại chương trình;
    mã đã biết hoặc nguồn không có mã; chỉ có một ứng viên; không vi phạm
    quy tắc chặn gộp.
-   Quy tắc chặn gộp: hai mục được công bố tách biệt trong cùng một năm là
    hai chương trình khác nhau, trừ khi chỉ khác tổ hợp, nhóm đối tượng,
    phương thức, đợt hoặc cơ sở.
-   Cùng tên và loại nhưng khác mã: quản trị viên xác nhận, có thể duyệt
    theo lô.
-   Đã rõ chương trình trong năm nhưng chưa đủ căn cứ nối với năm trước:
    tạo chương trình mới, ghi "nghi liên quan" ở nội bộ. Điểm vẫn được xuất
    bản nếu đạt các kiểm tra khác.
-   Chưa rõ chương trình ngay trong năm đó: chuyển xem xét, không xuất bản.

## 6. Nguyên tắc dữ liệu công khai

-   Chỉ hiển thị dữ liệu đã xác minh và xuất bản.
-   Ưu tiên phiên bản mới nhất đang có hiệu lực.
-   Cho phép người dùng xem nguồn chính thức làm căn cứ.
-   Thể hiện rõ năm, trường, chương trình, phương thức, đợt, tiêu chí và
    thang điểm.
-   Chỉ so sánh các điểm có ngữ cảnh và thang điểm tương thích.
-   Hiển thị tên chương trình theo năm của kết quả; tìm được bằng cả tên
    cũ và mã cũ.
-   Chỉ nối đường xu hướng trong cùng một danh tính chương trình. Quan hệ
    tách, gộp, thay thế hiển thị dưới dạng ghi chú có liên kết.
-   Không trình bày điểm sàn như điểm chuẩn. Điểm sàn được lưu thành kết
    quả riêng; MVP chưa hiển thị công khai.
-   Không suy diễn dữ liệu còn thiếu.
-   Có trạng thái rõ ràng cho dữ liệu chưa có, chưa xác minh hoặc chưa
    được công bố.

## 7. Các luồng nghiệp vụ chính

### 7.1. Luồng thu thập đến xuất bản

`Nguồn chính thức → Thu thập → Lưu tài liệu gốc → Trích xuất vào staging → Chuẩn hóa → K1 → Ghép nối → K2 → Phiên bản ứng viên → Xác minh → Xuất bản`

### 7.2. Luồng cập nhật dữ liệu đã xuất bản

`Phát hiện tài liệu mới → Đối chiếu kết quả logic hiện có → Tạo phiên bản mới → Xác minh → Xuất bản phiên bản mới → Giữ nguyên lịch sử phiên bản cũ`

Chỉ tạo phiên bản mới khi nội dung thay đổi:

-   Nội dung giống: gắn thêm bằng chứng, không tạo phiên bản.
-   Có thêm dòng tiêu chí: tạo phiên bản gồm dòng cũ và dòng mới.
-   Tài liệu mới thiếu một số dòng: không xóa dòng cũ, trừ khi nguồn nói
    rõ là hủy.
-   Điểm khác và nguồn ghi rõ là điều chỉnh: tạo phiên bản mới.
-   Điểm khác nhưng không có thông báo điều chỉnh: đánh dấu mâu thuẫn,
    chuyển xem xét, giữ nguyên phiên bản đang xuất bản.
-   UniScore trích xuất hoặc nhập sai: tạo phiên bản mới, ghi lý do tách
    biệt với trường hợp nguồn điều chỉnh.

### 7.3. Luồng xử lý ghép nối không chắc chắn

`Bản ghi staging → Phát hiện mơ hồ → Tạo công việc xác minh → Quản trị viên xem xét → Chấp nhận ghép / chọn thực thể khác / giữ chưa xác định`

## 8. Các trường hợp ngoại lệ cần thiết kế

1.  Trường đổi tên, sáp nhập hoặc thay đổi mã định danh.
2.  Trường có nhiều cơ sở và điểm tuyển sinh khác nhau theo cơ sở.
3.  Chương trình đổi tên nhưng vẫn là cùng một chương trình logic.
4.  Chương trình mới có tên gần giống chương trình cũ nhưng phải có danh
    tính riêng.
5.  Mã ngành thay đổi hoặc nguồn dùng mã không thống nhất.
6.  Một phương thức có nhiều tiêu chí hoặc tổ hợp.
7.  Một trường công bố nhiều đợt tuyển sinh trong cùng năm.
8.  Điểm công bố được điều chỉnh sau lần xuất bản đầu tiên.
9.  Nguồn chính thức mâu thuẫn nhau.
10. PDF không đọc được, bảng bị vỡ cấu trúc hoặc dữ liệu trích xuất
    thiếu.
11. Không xác định được chương trình tương ứng.
12. Không có thang điểm hoặc không rõ loại điểm.
13. Có điểm ưu tiên/quy đổi nhưng không rõ cách tính.
14. Không công bố chỉ tiêu hoặc chỉ tiêu không phân tách theo chương
    trình.
15. Nguồn chỉ công bố điểm sàn/ngưỡng nhận hồ sơ, không phải điểm chuẩn.

Trường hợp 3, 4 và 5 (ở cấp chương trình) đã có quy tắc xử lý trong
`docs/design/02-danh-tinh-chuong-trinh-dao-tao.md`.

Các trường hợp chưa đủ căn cứ không được tự suy đoán để xuất bản.

## 9. Lộ trình thiết kế và phát triển

### Giai đoạn 1 --- Hoàn thiện thiết kế nghiệp vụ

-   [ ] Chốt phạm vi chức năng website công khai.
-   [ ] Chốt chức năng và quyền hạn admin.
-   [ ] Hoàn thiện Logical ERD ở cấp nghiệp vụ.
-   [ ] Hoàn thiện từ điển khái niệm và quy tắc quan hệ.
-   [ ] Chốt vòng đời dữ liệu và quy trình xác minh/xuất bản.
-   [ ] Định nghĩa bộ quy tắc kiểm tra chất lượng dữ liệu.
-   [ ] Xác định các trường hợp ngoại lệ và cách xử lý.

### Giai đoạn 2 --- Thiết kế trải nghiệm và giao diện

-   [ ] Sitemap website công khai.
-   [ ] User flow tra cứu và so sánh.
-   [ ] Wireframe trang chủ.
-   [ ] Wireframe trang tìm kiếm/kết quả.
-   [ ] Wireframe trang chi tiết trường.
-   [ ] Wireframe trang chi tiết chương trình.
-   [ ] Wireframe trang so sánh và xu hướng.
-   [ ] Sitemap và wireframe admin.

### Giai đoạn 3 --- Thiết kế kỹ thuật chi tiết

Chỉ thực hiện sau khi thiết kế nghiệp vụ được chốt: - \[ \] Chuyển
Logical ERD thành thiết kế dữ liệu vật lý phù hợp D1. - \[ \] Thiết kế
hợp đồng API. - \[ \] Thiết kế phân quyền và bảo mật admin. - \[ \]
Thiết kế crawler và quy tắc từng nguồn. - \[ \] Thiết kế lưu trữ tài
liệu và truy vết bằng chứng. - \[ \] Thiết kế CI/CD và môi trường triển
khai.

### Giai đoạn 4 --- Xây dựng MVP

Chỉ bắt đầu khi có yêu cầu chuyển sang triển khai: - \[ \] Dựng nền tảng
frontend và API. - \[ \] Xây dựng quy trình staging, xác minh và xuất
bản. - \[ \] Xây dựng crawler cho một nhóm nguồn chính thức thí điểm. -
\[ \] Xây dựng chức năng tra cứu cơ bản. - \[ \] Kiểm thử dữ liệu và quy
trình cập nhật phiên bản.

### Giai đoạn 5 --- Mở rộng

-   [ ] Mở rộng phạm vi trường và năm dữ liệu.
-   [ ] Bổ sung các phương thức và dạng tài liệu.
-   [ ] Cải thiện so sánh, thống kê và xu hướng.
-   [ ] Theo dõi chất lượng dữ liệu và chi phí vận hành.

## 10. Những nội dung chưa được quyết định

Các nội dung sau chưa nên tự giả định: - Bộ lọc và tiêu chí tìm kiếm
chính xác trên website. - Các chỉ số và biểu đồ phân tích sẽ cung cấp. -
Ngưỡng và điều kiện cho phép tự động xác minh sau MVP. - Danh sách nguồn chính
thức ưu tiên theo từng trường. - Quy trình xử lý khi hai nguồn chính
thức mâu thuẫn. - Quyền hạn chi tiết và số lượng vai trò admin. - Chính
sách lưu trữ tài liệu và thời hạn lưu giữ. - Cơ chế đóng góp hoặc báo
lỗi dữ liệu từ người dùng công khai.

## 11. Ranh giới phạm vi hiện tại

**Hiện tại chỉ ở giai đoạn thiết kế.**

Chưa thực hiện: - Viết code. - Tạo database hoặc schema vật lý. - Viết
SQL, migration hoặc seed data. - Tạo repository hoặc cấu hình
Cloudflare. - Xây dựng API hoặc crawler. - Thiết kế triển khai chi
tiết. - Deploy website.

Chỉ chuyển sang các công việc trên khi có yêu cầu rõ ràng.
