import { formatMilli, groupLines } from '@uniscore/shared';
import type { ScoreLine } from '@uniscore/shared';

type Tone = 'neutral' | 'info' | 'ok' | 'warn' | 'danger';

/** help: giải thích điều quản trị viên cần kiểm tra trước khi quyết định. */
export const ISSUES: Record<string, { title: string; help: string }> = {
  new_program: { title: 'Chương trình chưa có trong hệ thống', help: 'Nếu đây là chương trình cũ vừa đổi tên, chỉ ghép khi có thông báo của trường. Không chắc thì tạo chương trình mới.' },
  code_differs: { title: 'Cùng tên nhưng khác mã', help: 'Trường có thể đã đổi mã, hoặc dùng nhiều mã cho một chương trình. Đối chiếu với nguồn trước khi ghép.' },
  name_differs: { title: 'Cùng mã nhưng khác tên', help: 'Trùng mã chỉ là gợi ý. Chỉ ghép khi có thông báo, đề án hoặc quyết định nêu rõ việc đổi tên.' },
  multiple_candidates: { title: 'Có nhiều chương trình trùng tên', help: 'Chọn đúng chương trình dựa trên mã và nội dung nguồn.' },
  conflict: { title: 'Điểm khác với dữ liệu đang có', help: 'Nguồn này không ghi là đính chính. Kiểm tra xem trường có điều chỉnh điểm, hay hệ thống đọc nhầm.' },
  open_version_verified: { title: 'Kết quả này đang có phiên bản chờ xuất bản', help: 'Xuất bản hoặc từ chối phiên bản đó, rồi quay lại thử lại bản ghi này.' },
  missing_scale: { title: 'Thiếu thang điểm', help: 'Tìm thang điểm trong tài liệu gốc. Không có căn cứ thì để chưa xác định.' },
  invalid_score: { title: 'Không đọc được điểm', help: 'Nhập lại điểm đúng như tài liệu gốc.' },
  score_out_of_scale: { title: 'Điểm vượt thang', help: 'Kiểm tra lại cả điểm và thang điểm.' },
  year_out_of_range: { title: 'Năm không hợp lệ', help: 'UniScore chỉ nhận dữ liệu từ năm 2020 đến nay.' },
  invalid_combination: { title: 'Không đọc được tổ hợp', help: 'Nhập từng mã, cách nhau bằng dấu phẩy, ví dụ A00, A01.' },
  unknown_round: { title: 'Chưa rõ đợt xét tuyển', help: 'Chọn đợt theo tài liệu gốc.' },
  unknown_method: { title: 'Chưa rõ phương thức', help: 'Chọn phương thức theo tài liệu gốc.' },
  missing_program_type: { title: 'Chưa rõ loại chương trình', help: 'Chọn loại chương trình theo tài liệu gốc.' },
  missing_program_name: { title: 'Thiếu tên chương trình', help: 'Nhập tên đúng như tài liệu gốc.' },
  missing_score_type: { title: 'Chưa rõ điểm chuẩn hay điểm sàn', help: 'Điểm sàn không được nhập thành điểm chuẩn.' },
  unknown_campus: { title: 'Cơ sở chưa có trong hệ thống', help: 'Kiểm tra lại tên cơ sở trong nguồn. Trang này chưa hỗ trợ thêm cơ sở mới, việc đó phải làm qua API.' },
  unofficial_source: { title: 'Nguồn thứ cấp', help: 'Chỉ dùng để đối chiếu, không được xuất bản.' },
};
export const issueOf = (code: string) => ISSUES[code] ?? { title: code, help: 'Kiểm tra lại dòng này với tài liệu gốc.' };

export const FIELDS: Record<string, string> = {
  program_name: 'Tên chương trình', program_code: 'Mã', program_type: 'Loại chương trình', combinations: 'Tổ hợp', group: 'Nhóm đối tượng',
  score: 'Điểm', scale: 'Thang điểm', score_type: 'Loại điểm', year: 'Năm', method: 'Phương thức', round: 'Đợt', campus: 'Cơ sở',
  quota: 'Chỉ tiêu', secondary: 'Tiêu chí phụ', is_converted: 'Điểm quy đổi',
};
/** Trường nên sửa cho từng lỗi. */
export const FIELD_OF_ISSUE: Record<string, string> = {
  missing_scale: 'scale', invalid_score: 'score', score_out_of_scale: 'score', year_out_of_range: 'year', invalid_combination: 'combinations',
  unknown_round: 'round', unknown_method: 'method', missing_program_type: 'program_type', unknown_program_type: 'program_type',
  missing_program_name: 'program_name', missing_score_type: 'score_type', unknown_score_type: 'score_type', invalid_quota: 'quota', unknown_campus: 'campus',
};
export const SCORE_TYPES = [{ id: 'cutoff', name: 'Điểm chuẩn' }, { id: 'floor', name: 'Điểm sàn' }];
export const RELATIONS = [
  { id: 'maybe_related', name: 'Nghi liên quan (chỉ hiện nội bộ)' },
  { id: 'split_from', name: 'Tách từ' },
  { id: 'merged_from', name: 'Gộp từ' },
  { id: 'replaces', name: 'Thay thế' },
];

export const VERSION_STATUS: Record<string, { label: string; tone: Tone }> = {
  candidate: { label: 'Chờ xác minh', tone: 'warn' },
  verified: { label: 'Chờ xuất bản', tone: 'info' },
  published: { label: 'Đang công khai', tone: 'ok' },
  superseded: { label: 'Đã thay thế', tone: 'neutral' },
  rejected: { label: 'Đã từ chối', tone: 'neutral' },
  withdrawn: { label: 'Đã gỡ', tone: 'danger' },
};
export const RECORD_STATUS: Record<string, { label: string; tone: Tone }> = {
  extracted: { label: 'Chờ xử lý', tone: 'neutral' },
  needs_review: { label: 'Cần xem xét', tone: 'warn' },
  unresolved: { label: 'Chưa xác định', tone: 'neutral' },
  rejected: { label: 'Đã loại', tone: 'neutral' },
  promoted: { label: 'Đã vào phiên bản', tone: 'ok' },
};

export const lineTexts = (lines: ScoreLine[]) =>
  groupLines(lines).map(({ combinations, line }) =>
    [combinations.join(', ') || 'Chung', line.group].filter(Boolean).join(' · ') + ': ' + formatMilli(line.scoreMilli) + '/' + formatMilli(line.scaleMilli));
export const formatTime = (value: string) => new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
