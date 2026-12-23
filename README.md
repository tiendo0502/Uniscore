# UniScore

Nền tảng phi lợi nhuận tra cứu điểm chuẩn đại học Việt Nam. Chỉ hiển thị dữ liệu đã xác minh, có nguồn chính thức.

- Kế hoạch: [docs/plan.md](docs/plan.md)
- Thiết kế: [docs/design](docs/design)

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `apps/api` | Cloudflare Worker, D1, R2: nhận dữ liệu, xử lý staging, quản trị, API công khai |
| `apps/web` | Trang tra cứu công khai (Vue 3, Vite) |
| `apps/admin` | Trang quản trị (Vue 3, Vite) |
| `packages/ui` | Màu sắc, nút, hộp thoại và thành phần dùng chung |
| `packages/shared` | Định dạng điểm, tính xu hướng, nhãn dùng chung |
| `crawler` | Python: tải và đọc bảng điểm từ HTML, PDF |

## Chạy trên máy

Cần Node 24 trở lên và Python 3.9 trở lên.

```sh
npm install
npm run dev:api     # http://localhost:8787, dữ liệu trong bộ nhớ; đặt DB_PATH=... để lưu ra file
npm run dev:web     # http://localhost:3000
npm run dev:admin   # http://localhost:3001
```

API chạy trên máy dùng SQLite có sẵn của Node, không cần tài khoản Cloudflare. Quản trị viên mặc định là `admin@localhost` và chỉ có tác dụng qua localhost.

## Thu thập dữ liệu

1. Trong trang quản trị, tạo trường và nguồn, rồi chép ID nguồn.
2. Tạo file cấu hình trong `crawler/sources` theo mẫu `example.json`: máy chủ được phép, tài liệu, tên cột, thang điểm.
3. Chạy:

```sh
cd crawler
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m uniscore_crawler.run sources/<nguon>.json --dry-run   # chỉ xem kết quả đọc
UNISCORE_API_URL=http://localhost:8787 UNISCORE_INGEST_TOKEN=local-token \
  .venv/bin/python -m uniscore_crawler.run sources/<nguon>.json
```

4. Vào trang quản trị để xử lý các bản ghi cần xem, xác minh rồi xuất bản.

## Test

```sh
npm test
cd crawler && .venv/bin/python -m pytest
```

## Trước khi deploy

- Tạo D1 và R2, thay `database_id` trong `apps/api/wrangler.jsonc`, chạy migration.
- Đặt secret `INGEST_TOKEN`; đặt `ACCESS_TEAM_DOMAIN` và `ACCESS_AUD` theo ứng dụng Cloudflare Access. Không đặt `DEV_ADMIN_EMAIL`.
- Thêm email quản trị vào bảng `admins`.
- Trỏ route `/admin/*` của tên miền quản trị vào Worker.
- Đặt `VITE_API_URL` khi build `apps/web`.
