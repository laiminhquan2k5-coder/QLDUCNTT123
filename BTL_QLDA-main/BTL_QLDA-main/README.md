# HousingLoanChecker

Ứng dụng web tiếng Việt hỗ trợ tiền thẩm định hồ sơ vay mua nhà, dựa trên `HousingLoanChecker_Master_Prompt_QHKH.pdf`. Đây là bản chạy cục bộ với dữ liệu giả lập, không phải hệ thống phê duyệt hoặc giải ngân. Không nhập CCCD, giấy tờ hoặc thông tin tài chính thật.

## Chạy ứng dụng

Cần Node.js 22.13 trở lên và npm. Trong thư mục dự án:

```sh
npm ci
npm start
```

Trên Windows có thể nhấp đúp `start.bat` thay cho hai lệnh trên. File tự cài thư viện ở lần đầu, bật máy chủ và mở trình duyệt. Đóng cửa sổ đen để tắt ứng dụng.

Mở <http://127.0.0.1:3000>. Ở trang đăng nhập có nút điền sẵn từng vai trò; nếu đã đổi mật khẩu seed, hãy nhập mật khẩu đó thay cho mật khẩu điền sẵn.

| Vai trò | Tài khoản |
| --- | --- |
| Khách hàng | `customer01` đến `customer06` |
| Nhân viên thẩm định | `appraisal01` đến `appraisal03` |
| Quản trị viên | `admin01` |

Mật khẩu demo mặc định: `HousingDemo!2026`. Không dùng mật khẩu này hoặc cấu hình local cho môi trường công khai.

Lần chạy đầu tạo 30 hồ sơ và 12 phiếu hỗ trợ giả lập. File SQLite mặc định là `data/housing.sqlite`, có cả giấy tờ mô phỏng và PDF; dữ liệu tồn tại sau khi tắt máy chủ. Để sao lưu cục bộ, dừng máy chủ trước rồi sao lưu toàn bộ thư mục dữ liệu; khi khôi phục, dùng một thư mục dữ liệu riêng qua `HLC_DATA_DIR` và kiểm tra bản sao trước khi thay dữ liệu đang dùng.

Với cơ sở dữ liệu tạo từ bản cũ, máy chủ chuyển các tài khoản quan hệ khách hàng (`qhkh01`, `qhkh02`) thành nhân viên thẩm định khi khởi động. Các phiếu họ đang xử lý vẫn giữ nguyên người phụ trách.

| Biến môi trường | Mặc định | Tác dụng |
| --- | --- | --- |
| `PORT` | `3000` | Cổng HTTP trên `127.0.0.1` |
| `HLC_DATA_DIR` | `data/` | Thư mục chứa cơ sở dữ liệu |
| `HLC_DEMO_PASSWORD` | Mật khẩu demo ở trên | Dùng khi khởi tạo tài khoản trong cơ sở dữ liệu mới |
| `HLC_SEED_SAMPLES` | `1` | Đặt `0` để không tạo hồ sơ và phiếu mẫu; vẫn tạo tài khoản demo |
## Lý giải về dự án

## Các chức năng của người dùng

Khách hàng: đăng nhập qua ngân hàng; chọn loại hồ sơ và nhập thông tin cơ bản; nhập thông tin khoản vay; nhập thông tin tài sản bảo đảm; nhập thông tin năng lực tài chính; theo dõi trạng thái hồ sơ; xem thông báo; gửi câu hỏi và xem phản hồi.

Nhân viên thẩm định hồ sơ: đăng nhập; hỗ trợ nhập thông tin hồ sơ; theo dõi hồ sơ; quản lý trạng thái hồ sơ; kiểm tra tính đầy đủ của hồ sơ; đánh giá pháp lý tài sản bảo đảm; đánh giá năng lực tài chính; ghi nhận kết quả thẩm định; yêu cầu bổ sung hồ sơ; tiếp nhận và trả lời câu hỏi của khách hàng, trong đó câu hỏi gắn với hồ sơ đang thẩm định tự chuyển cho người thẩm định hồ sơ đó, còn lỗi kỹ thuật thì chuyển cho quản trị viên; xem thông báo.

Quản trị viên: đăng nhập; theo dõi hồ sơ; xem xét và phê duyệt sơ bộ; quản lý người dùng; phân quyền theo vai trò và phân quyền riêng cho từng tài khoản nhân viên; tra cứu hoạt động của từng tài khoản nhân viên; quản lý loại hồ sơ; quản lý checklist hồ sơ; quản lý tiêu chí đánh giá; xem báo cáo và thông báo.

Giao diện là HTML/CSS/JavaScript trong `public/`. `server.mjs` phục vụ giao diện, xác thực, thông báo và quản trị; `applications.mjs` xử lý hồ sơ và PDF; `finance.mjs` tính chỉ số bằng số thập phân; `support.mjs` xử lý phiếu hỗ trợ khách hàng. `schema.sql` và các bảng hỗ trợ khởi tạo SQLite tại chỗ. API chính gồm `/api/login`, `/api/me`, `/api/applications`, `/api/support`, `/api/notifications` và `/api/admin`; mã nguồn là tham chiếu cho cấu trúc dữ liệu của các thao tác con.

## Kiểm thử

```sh
npm test
npx playwright install chromium
npm run test:browser
npm run test:load
```

Nếu chưa tải Chromium của Playwright, có thể dùng trình duyệt đã cài sẵn: `PW_CHANNEL=msedge npm run test:browser` (hoặc `chrome`).

Đã chạy thành công 12 bài kiểm thử Node.js, 1 bài kiểm thử trình duyệt và 1 bài kiểm thử tải. Phạm vi gồm công thức tài chính, gợi ý số tiền vay, lịch trả nợ, tiêu chí tuổi và DSR, kiểm tra quyền sở hữu, tranh chấp tiếp nhận, chấm 5 mục chuyên môn, hạn bổ sung, phát hành PDF, quyền chỉ đọc của quản trị viên, quản lý loại hồ sơ, checklist, vai trò và đổi mật khẩu, ma trận phân quyền động, quyền riêng theo tài khoản, tra cứu nhật ký theo tài khoản, giao phiếu hỗ trợ cho nhân viên thẩm định và chỉ chuyển lỗi kỹ thuật cho quản trị viên, khóa phiên, đăng nhập ba vai trò, lưu phiếu thẩm định trên giao diện và tạo bản nháp trên kích thước màn hình di động. Bài kiểm thử tải cho 200 khách hàng cùng lúc đăng nhập, lập hồ sơ, tải giấy tờ và nộp hồ sơ. Test dùng cơ sở dữ liệu tạm và không sửa dữ liệu demo đang chạy.

## Giới hạn hiện tại

- Đây là prototype chạy local, dùng SQLite và kiểm soát truy cập ở máy chủ thay cho PostgreSQL/Supabase, RLS và private buckets. Thiết kế hiện tại không triển khai nguyên vẹn schema 32 bảng, ERD và bộ migrations PostgreSQL trong tài liệu.
- Cấu hình ngưỡng đã có phiên bản. Loại hồ sơ và checklist giấy tờ chỉnh được nhưng chưa lưu theo phiên bản. Quyền chỉnh được theo vai trò và riêng cho từng tài khoản nhân viên, máy chủ kiểm tra ngay, nhưng phạm vi dữ liệu vẫn cố định theo vai trò. Dữ liệu khai báo của hồ sơ vẫn lưu dạng JSON trong SQLite thay vì tách thành từng bảng như thiết kế. Kiểm tra hợp lệ tệp theo kích thước và định dạng không thay thế quy trình quét mã độc trước khi triển khai thật.
- Chưa nghiệm thu toàn bộ 48 ca trong PDF, độ sẵn sàng hoặc tương thích trên Firefox và Safari. Các lần đăng nhập từ cùng một địa chỉ IP được xử lý lần lượt để giữ đúng giới hạn 20 lần sai mỗi phút, nên nhiều người dùng chung một địa chỉ đăng nhập cùng lúc sẽ phải chờ nhau. Không kết nối CIC/Core Banking/VNeID và không gửi SMS/email thật.
