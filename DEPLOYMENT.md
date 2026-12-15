# Triển khai GitHub Pages + backend + Neon

Website gồm ba phần: GitHub Pages phục vụ giao diện tĩnh; backend Node.js chạy API, xác thực và AI; Neon giữ tài khoản, tài liệu và tiến độ. Dự án không sử dụng Vercel.

## 1. Giữ nguyên dữ liệu local

Chạy bằng Node.js 24.x. `.env.local` với `DATABASE_DRIVER=sqlite` tiếp tục sử dụng database local. Tài khoản admin đã được cấp quyền trong database local vẫn giữ nguyên.

```bash
npm ci
npm run typecheck
npm test
npm run test:smoke
npm run build
npm run dev
```

Không đưa `.env.local`, `.env.backend.local`, `data/`, `storage/`, bản sao database hoặc `node_modules/` lên repository public. Chỉ `.env.example` là mẫu công khai.

## 2. Chuẩn bị Neon

Điền `DATABASE_URL` dạng có pooling và `DIRECT_URL` dạng trực tiếp trong `.env.local`. Giữ nguyên `APP_SECRET` để đọc các API Key cá nhân đã mã hóa. Từ máy có kết nối tới Neon, chạy:

```bash
npm run db:setup
npm run db:check
npm run db:import-local
```

Import vào một database/branch Neon trống, trước khi mở đăng ký online. Công cụ giữ nguyên ID, mật khẩu đã băm, quyền admin, tài liệu và tiến độ; không xóa SQLite local. Phiên đăng nhập local không được sao chép. Nếu Neon đã có tài khoản hoặc thiếu tệp gốc, import dừng để tránh ghi đè hoặc chuyển thiếu dữ liệu.

Cấp quyền admin thủ công cho tài khoản đã tồn tại nếu cần:

```bash
npm run admin:promote -- owner@example.com
```

Để chạy lệnh này trên Neon, đặt `DATABASE_DRIVER=postgres` trong môi trường của lệnh. Không tự cấp admin khi người khác đăng ký bằng một email trùng cấu hình.

## 3. Tạo repository public

Tạo repo trống, ví dụ `split-deadline`, trên GitHub. Đưa nội dung mã nguồn lên repo, gồm cả thư mục `.github`. Kiểm tra không có file chứa khóa hoặc dữ liệu local trước khi public.

```bash
git init -b main
git add .
git diff --cached --name-only
git commit -m "Prepare GitHub Pages frontend and Node backend"
git remote add origin https://github.com/YOUR_USERNAME/split-deadline.git
git push -u origin main
```

GitHub Actions sẽ kiểm tra và build mã nguồn. Workflow Pages cần được cấu hình URL backend trước khi xuất bản.

## 4. Triển khai backend riêng

Có sẵn `render.yaml` để triển khai Node.js Web Service trên Render, dùng gói `free`. Bạn cũng có thể chạy cùng backend trên một dịch vụ Node.js khác. Không triển khai API lên GitHub Pages.

Trên Render, kết nối repo rồi tạo Blueprint từ `render.yaml`. Điền các biến server:

| Biến | Giá trị |
|---|---|
| `DATABASE_DRIVER` | `postgres` |
| `DATABASE_URL` | Connection string Neon có pooling |
| `DIRECT_URL` | Connection string Neon trực tiếp |
| `APP_SECRET` | Cùng secret với dữ liệu local đã import |
| `FRONTEND_ORIGINS` | Origin GitHub Pages, ví dụ `https://YOUR_USERNAME.github.io` |
| `AI_PROVIDER` | `gemini` |
| `GEMINI_API_KEY` | Khóa Gemini riêng của bạn |
| `GEMINI_MODEL` | Model AI đang dùng |

Có thể lấy giá trị từ `.env.backend.local` riêng trên máy của bạn. Không đưa file này lên GitHub. `FRONTEND_ORIGINS` không chứa đường dẫn tên repo hoặc dấu `/` cuối; nhiều origin được ngăn bằng dấu phẩy. Không dùng `*`.

Backend chạy:

- Build: `npm ci --include=dev && npm run db:setup && npm run build`.
- Start: `npm run start -- -H 0.0.0.0 -p $PORT`.
- Health check: `/api/health`, chỉ trả `{ "ok": true }` khi kết nối được schema tài khoản.

Chờ backend chạy thành công và lấy HTTPS origin thật của dịch vụ. Phí, giới hạn và thời gian khởi động phụ thuộc nền tảng/gói bạn chọn; file cấu hình không tự mua gói trả phí.

## 5. Xuất bản giao diện lên GitHub Pages

1. Trong repo, mở **Settings → Pages**, chọn nguồn **GitHub Actions**.
2. Mở **Settings → Secrets and variables → Actions → Variables**.
3. Tạo repository variable `NEXT_PUBLIC_API_BASE_URL` bằng HTTPS origin thật của backend, không kèm `/api`, mật khẩu hoặc query.
4. Chạy workflow **Deploy GitHub Pages** trong tab Actions. Workflow tự tính base path theo tên repo và xuất bản thư mục `out/`.
5. Lấy đường dẫn thật từ bước Deploy hoặc Settings → Pages. Chưa chạy workflow thành công thì chưa có website được triển khai.

Chỉ URL backend là biến công khai. Không đặt `DATABASE_URL`, `DIRECT_URL`, `APP_SECRET` hay AI API Key trong GitHub Pages, `NEXT_PUBLIC_*` hoặc artifact `out/`.

Build Pages thủ công trên máy:

```bash
NEXT_PUBLIC_API_BASE_URL=https://YOUR_BACKEND_HOST PAGES_BASE_PATH=/split-deadline npm run build:pages
```

Thay `YOUR_BACKEND_HOST` bằng host backend thật. Nếu dùng repo dạng `YOUR_USERNAME.github.io` hoặc custom domain ở root, để `PAGES_BASE_PATH` rỗng. Build sẽ dừng nếu thiếu URL backend; không phát hành một trang giả định backend đã hoạt động.

## 6. Đăng nhập và điều hướng

Bản local/backend cùng origin vẫn dùng cookie HttpOnly. Bản GitHub Pages gửi phiên đăng nhập qua Authorization header tới backend và lưu phiên trong `sessionStorage`, để không phụ thuộc cookie bên thứ ba. Đóng tab sẽ mất phiên lưu ở trình duyệt và cần đăng nhập lại. Không dùng máy dùng chung để lưu phiên truy cập; không đặt API Key/database key trong trình duyệt.

Các trang có ID được xuất thành `/plans/detail/?id=...`, `/lessons/detail/?id=...`, `/quizzes/detail/?id=...`. Mã local vẫn giữ các đường dẫn động cũ. Khi build Pages, script làm việc trên bản sao tạm, loại API và middleware server khỏi bản giao diện; không đưa tài khoản hoặc dữ liệu học vào HTML.

## 7. Kiểm tra sau khi online

- Mở đường dẫn Pages ở tab mới, đăng nhập tài khoản admin đã import và kiểm tra dữ liệu cũ.
- Tạo tài khoản thử, tải tài liệu, tạo lộ trình, mở bài học và làm quiz.
- Tải lại trang bài học/quiz để kiểm tra deep link hoạt động dưới tên repo.
- Với admin, thử khóa tài khoản thử: phiên cũ bị thu hồi, đăng nhập bị từ chối; mở khóa thì đăng nhập lại được, dữ liệu vẫn giữ nguyên.
- Kiểm tra trình duyệt gọi API tới backend, không gọi `/api` trên domain `github.io`.

Ứng dụng lưu tài liệu gốc và nội dung trích xuất trong Neon, không phụ thuộc ổ đĩa tạm của backend. Dung lượng này tính vào gói database. Giới hạn ứng dụng là 20 MB/tệp; nền tảng backend cũng phải cho phép request kích thước tương ứng.

## Tài liệu chính thức

- [GitHub Pages là dịch vụ web tĩnh](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)
- [GitHub Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
- [Next.js static export](https://nextjs.org/docs/app/guides/static-exports)
- [Next.js trên Render](https://render.com/docs/deploy-nextjs-app)
