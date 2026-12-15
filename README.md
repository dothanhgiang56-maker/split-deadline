# AI Study Planner – Smart Learning Roadmap

Ứng dụng web full-stack giúp người dùng tải lên tài liệu học tập (**PDF, DOCX, PPTX, TXT**), nhập **deadline** và thời gian học mỗi ngày để AI tự động phân tích nội dung thực tế, xây dựng lộ trình học tập cá nhân hóa, biên soạn bài giảng, tạo bài kiểm tra chấm điểm tự động và theo dõi tiến độ.

## Tính năng chính

- **Upload & Trích xuất đa định dạng**: Hỗ trợ nhiều file `PDF`, `DOCX`, `PPTX`, `TXT`. Tự động giữ cấu trúc chương/mục/slide và chia chunk thông minh cho tài liệu dài.
- **Tính toán lịch học chính xác**: Hỗ trợ ngày bắt đầu, deadline, số giờ học/ngày, trình độ (`Beginner`, `Intermediate`, `Advanced`), ngày nghỉ cố định theo thứ và ngày bận cụ thể.
- **AI Phân tích (Map-Reduce) & Lập lộ trình thông minh**: Phân loại Cơ bản / Trung bình / Nâng cao, sắp xếp nền tảng trước nâng cao, chèn ôn tập và tổng ôn, cảnh báo khi deadline quá gấp, hỗ trợ chỉnh sửa ngày học và tái lập lịch (Reschedule) khi trễ tiến độ.
- **Bài giảng AI bám sát tài liệu gốc + AI Tutor Q&A**: Trình bày mục tiêu, kiến thức trọng tâm (có bookmark), giải thích chi tiết ghi rõ nguồn gốc, khái niệm, ví dụ, tóm tắt, tách riêng ghi chú mở rộng ngoài tài liệu và khung hỏi đáp trực tiếp với AI.
- **Quiz đa dạng & Chấm điểm 100**: Trắc nghiệm, Đúng/Sai, Điền vào chỗ trống, Trả lời ngắn (kèm chấm ý nghĩa bằng AI), không lộ đáp án trước khi nộp, giải thích chi tiết và tổng hợp chủ đề yếu. Hỗ trợ cả **Thi tổng hợp toàn bộ tài liệu**.
- **Dashboard & Biểu đồ trực quan**: Theo dõi % hoàn thành, điểm quiz trung bình, biểu đồ xu hướng (Recharts), nhắc nhở deadline, chế độ Light/Dark Mode.
- **Bảo mật AI API Key**: Hỗ trợ Gemini API (Free Tier) và OpenAI-compatible API. Key lưu trong DB được mã hóa AES-256-GCM và chỉ gọi từ server-side API route.

## Cài đặt & Chạy ứng dụng

Yêu cầu **Node.js 24.x**. Dự án dùng SQLite tích hợp khi chạy local và PostgreSQL/Neon khi triển khai.

1. Cài đặt thư viện:
   ```bash
   npm install
   ```

2. Nếu chưa có `.env.local`, tạo từ mẫu `.env.example` (giữ nguyên file đã cấu hình):
   ```bash
   cp -n .env.example .env.local
   ```
   Điền `GEMINI_API_KEY` (lấy miễn phí tại https://aistudio.google.com/apikey) vào `.env.local`, **hoặc** bỏ trống rồi nhập trực tiếp trong trang **Cài đặt (Settings)** sau khi đăng nhập.

   - Với Gemini: dùng `AI_PROVIDER=gemini`, `GEMINI_API_KEY` và `GEMINI_MODEL`.
   - Model mặc định là `gemini-3.5-flash-lite`. Theo [lịch thay đổi của Google](https://aistudio.google.com/docs/deprecations), `gemini-2.5-flash` đã được thay thế từ ngày 01/12/2026. Tài khoản đã lưu model cũ có thể chọn lại model trong Cài đặt; không tự thay đổi dữ liệu đã lưu của tài khoản.
   - Với OpenAI-compatible: dùng `AI_PROVIDER=openai-compatible`, `OPENAI_API_KEY`, `OPENAI_MODEL` và `OPENAI_BASE_URL`.
   - API Key cá nhân trong Cài đặt được ưu tiên hơn khóa cùng nhà cung cấp trong môi trường. Khi đổi nhà cung cấp, nhập khóa mới hoặc dùng khóa môi trường tương ứng.
   - Giữ bí mật `.env.local`; không đưa khóa vào mã nguồn hoặc biến `NEXT_PUBLIC_*`. Đặt `APP_SECRET` ngẫu nhiên và giữ ổn định để các khóa đã mã hóa tiếp tục đọc được.

3. Khởi chạy server phát triển:
   ```bash
   npm run dev
   ```
   Mở trình duyệt tại `http://localhost:3000`.

4. Đăng nhập, mở **Cài đặt**, lưu cấu hình nếu có thay đổi rồi bấm **Kiểm tra kết nối đã lưu**. Thao tác này gửi một yêu cầu AI ngắn bằng model đang cấu hình. Có khóa trong `.env.local` chưa đồng nghĩa với việc khóa còn hiệu lực hoặc có đủ quota; kết quả kiểm tra sẽ cho biết lỗi kết nối, xác thực hoặc quota do dịch vụ trả về. Khởi động lại server khi sửa `.env.local`.

## Kiểm tra dự án

```bash
npm run typecheck
npm test
npm run test:smoke
npm run build
```

`npm test` kiểm tra cấu hình AI, header xác thực, che khóa trong lỗi, dữ liệu AI không hợp lệ, chia tài liệu dài, lịch học và rollback giao dịch. `npm run test:smoke` chạy các route với database tạm, phiên đăng nhập và AI giả lập: đăng ký, cài đặt, upload, tạo/tạo lại lộ trình, bài học, quiz và tiến độ. Các kiểm tra này không gọi Gemini thật và không dùng database học tập hiện có; kiểm tra cookie và giao diện cần chạy ứng dụng thực tế.

Lệnh `npm run lint` kế thừa từ dự án ban đầu chưa có ESLint và cấu hình đi kèm, nên sẽ hỏi thiết lập thay vì kiểm tra tự động. Môi trường sửa dự án hiện không tải được gói bổ sung; dùng các lệnh kiểm tra ở trên cho đến khi bổ sung ESLint.

## Database

- **Local**: `DATABASE_DRIVER=sqlite`, tự động khởi tạo/cập nhật SQLite tại `./data/study-planner.db`; dữ liệu cũ được giữ nguyên.
- **Neon/PostgreSQL**: `DATABASE_DRIVER=postgres` cùng `DATABASE_URL`. Chạy `npm run db:setup` để chuẩn bị schema. `npm run db:import-local` chuyển dữ liệu sang Neon trống và giữ nguyên tài khoản, mật khẩu đã băm, tài liệu, tiến độ và quyền admin.
- **Admin**: `npm run admin:promote -- owner@example.com` cấp quyền cho một tài khoản đã tồn tại. Trang `/admin` cho phép tìm, khóa/mở khóa tài khoản; khóa sẽ thu hồi phiên đăng nhập. Các tài khoản mới mặc định là người dùng thường.
- **Triển khai**: xem [DEPLOYMENT.md](DEPLOYMENT.md) để đưa mã nguồn lên GitHub public và chạy giao diện trên GitHub Pages, API trên backend riêng và dữ liệu trên Neon. File cấu hình chứa khóa thật không được đưa lên GitHub.
