// Phần mở đầu và yêu cầu phi chức năng. Yêu cầu phi chức năng giữ các ngưỡng của QLDA Bảng 7.
module.exports = {
  system: 'HousingLoanChecker',
  date: 'Hà Nội, Tháng 12 Năm 2026',
  srs: {
    coverTitle: 'TÀI LIỆU: ĐẶC TẢ NGHIỆP VỤ PHẦN MỀM (SRS)',
    intro: [
      {
        title: 'Mục đích tài liệu',
        paras: [
          'Tài liệu SRS (Software Requirements Specification) mô tả chi tiết yêu cầu chức năng và phi chức năng của hệ thống HousingLoanChecker, cổng tiền thẩm định hồ sơ vay mua nhà trực tuyến. Tài liệu là cơ sở thống nhất giữa nhóm phân tích nghiệp vụ, nhóm phát triển, nhóm kiểm thử và ngân hàng (giả định) trong quá trình thiết kế, xây dựng, kiểm thử và nghiệm thu hệ thống.',
          'Mỗi chức năng được đặc tả bằng quy tắc nghiệp vụ, kịch bản ca sử dụng, luồng sự kiện chính, luồng thay thế, luồng thất bại kèm nội dung thông báo, màn hình minh họa và mô tả từng trường trên màn hình. Nhờ đó, nhóm phát triển xây dựng đúng hành vi mong muốn, còn nhóm kiểm thử dùng chính các luồng này để thiết kế kịch bản kiểm thử.',
        ],
      },
      {
        title: 'Phạm vi hệ thống',
        paras: [
          'HousingLoanChecker hỗ trợ khách hàng tự lập hồ sơ vay mua nhà theo hai loại là nhà đã có giấy chứng nhận và nhà mua theo hợp đồng với chủ đầu tư, tải giấy tờ, nhận kết quả đánh giá năng lực tài chính sơ bộ ngay khi nộp và theo dõi tiến độ đến khi nhận báo cáo tiền thẩm định. Nhân viên thẩm định tiếp nhận hồ sơ đạt sơ bộ, đối chiếu giấy tờ, đánh giá chuyên môn, yêu cầu bổ sung và phát hành báo cáo. Quản trị viên quản lý tài khoản, phân quyền, loại hồ sơ, checklist giấy tờ, bộ tiêu chí và giám sát toàn bộ hồ sơ.',
          'Kết quả của hệ thống là kết quả tiền thẩm định mang tính mô phỏng, không phải quyết định cấp tín dụng hay cam kết giải ngân. Hệ thống chưa kết nối với CIC, Core Banking hay dịch vụ định giá tài sản bên ngoài, các kết nối này thuộc phạm vi mở rộng trong tương lai.',
        ],
      },
      {
        title: 'Tác nhân của hệ thống',
        paras: ['Hệ thống có ba tác nhân, mỗi tác nhân dùng một không gian làm việc riêng với thanh điều hướng riêng sau khi đăng nhập.'],
        table: {
          caption: 'Các tác nhân của hệ thống',
          head: ['Tác nhân', 'Mô tả', 'Chức năng chính'],
          rows: [
            ['Khách hàng', 'Người có nhu cầu vay mua nhà, tài khoản được đồng bộ từ ngân hàng', 'Lập và nộp hồ sơ, xem kết quả sơ bộ, bổ sung hồ sơ, theo dõi trạng thái, tải báo cáo, gửi yêu cầu hỗ trợ'],
            ['Nhân viên thẩm định', 'Cán bộ ngân hàng phụ trách tiền thẩm định hồ sơ', 'Tiếp nhận hồ sơ, kiểm tra giấy tờ, đánh giá pháp lý và năng lực tài chính, ghi nhận kết quả, yêu cầu bổ sung, phát hành báo cáo, xử lý hỗ trợ'],
            ['Quản trị viên', 'Người quản trị hệ thống', 'Quản lý tài khoản và phân quyền, tra cứu nhật ký, cấu hình loại hồ sơ, checklist và bộ tiêu chí, xem hồ sơ chỉ đọc, phản hồi lỗi kỹ thuật'],
          ],
        },
      },
      {
        title: 'Quy ước trình bày',
        paras: [
          'Mỗi chức năng ghi kèm mã yêu cầu từ R01 đến R20, trùng với danh sách yêu cầu chức năng trong tài liệu Quản lý dự án, để truy vết từ yêu cầu đến đặc tả và kịch bản kiểm thử. Trong bảng luồng sự kiện, cột STT dạng 3a cho biết luồng thay thế hoặc thất bại xảy ra tại bước 3 của luồng chính.',
          'Nội dung trong dấu ngoặc kép là chữ hiển thị đúng như trên giao diện. Phần trong ngoặc nhọn như {tên trường} được hệ thống thay bằng giá trị cụ thể khi hiển thị. Tất cả thông báo được tổng hợp ở mục Thông báo hệ thống với mã từ TB01.',
        ],
      },
    ],
    messagesTitle: 'Thông báo hệ thống',
    nfrTitle: 'Yêu cầu phi chức năng',
    nfr: [
      ['Yêu cầu hiệu năng', [
        'Thời gian tải trang chính không vượt quá 3 giây trong điều kiện tải bình thường.',
        'Thời gian tính các chỉ số LTV, DTI, DSR và EMI từ dữ liệu khách hàng đã nhập không vượt quá 2 giây.',
        'Hệ thống phục vụ ít nhất 200 người dùng truy cập và nộp hồ sơ đồng thời mà không phát sinh lỗi.',
      ]],
      ['Yêu cầu bảo mật', [
        'Dữ liệu cá nhân, tài chính và giấy tờ tùy thân của khách hàng được mã hóa bằng giao thức HTTPS khi truyền tải.',
        'Hệ thống phân quyền truy cập theo vai trò và theo từng tài khoản. Máy chủ kiểm tra quyền ở mọi yêu cầu, không chỉ ẩn nút trên giao diện.',
        'Mật khẩu được băm bằng thuật toán scrypt có muối, không lưu ở dạng đọc được. Mật khẩu dài từ 12 đến 128 ký tự.',
        'Phiên đăng nhập hết hạn sau 8 giờ. Một địa chỉ đăng nhập sai quá 20 lần trong một phút bị tạm chặn.',
        'Hệ thống chặn yêu cầu ghi đến từ nguồn khác, dùng truy vấn tham số hóa và mã hóa dữ liệu khi hiển thị để ngăn CSRF, SQL Injection và XSS.',
        'Tệp tải lên được kiểm tra cả định dạng thực của nội dung, chỉ nhận PDF, PNG và JPEG tối đa 10 MB.',
        'Các thao tác quan trọng như đăng nhập, đổi trạng thái hồ sơ, lưu đánh giá, phát hành báo cáo, đổi tài khoản, phân quyền và cấu hình được ghi vào nhật ký hệ thống không sửa được.',
      ]],
      ['Yêu cầu tính sẵn sàng và ổn định', [
        'Hệ thống hoạt động 24/7 với độ tin cậy tối thiểu 99,9%, để khách hàng nộp hồ sơ và tra cứu kết quả bất cứ lúc nào.',
        'Mỗi thao tác ghi dữ liệu chạy trong một giao dịch, lỗi giữa chừng không để lại dữ liệu dở dang. Hai người cùng sửa một hồ sơ thì lần lưu sau bị từ chối thay vì ghi đè.',
        'Khi có lỗi, hệ thống hiển thị thông báo dễ hiểu và không làm mất dữ liệu người dùng đã lưu.',
      ]],
      ['Yêu cầu sao lưu và khôi phục dữ liệu', [
        'Dữ liệu hệ thống được sao lưu định kỳ và khôi phục được từ bản sao lưu gần nhất.',
        'Hồ sơ, giấy tờ, bản chụp hồ sơ lúc nộp, kết quả đánh giá và báo cáo được ghi ngay vào cơ sở dữ liệu. Báo cáo đã phát hành lưu kèm mã băm SHA-256 để kiểm tra tính toàn vẹn.',
      ]],
      ['Yêu cầu tương thích và khả năng đáp ứng', [
        'Website tương thích với các trình duyệt phổ biến Chrome, Firefox, Edge và Safari.',
        'Giao diện tự điều chỉnh kích thước và bố cục theo thiết bị, hoạt động tốt trên máy tính, máy tính bảng và điện thoại.',
      ]],
      ['Yêu cầu khả năng sử dụng', [
        'Giao diện thân thiện, dễ hiểu với mọi nhóm khách hàng, kể cả người chưa quen thao tác trực tuyến.',
        'Hồ sơ chia thành 6 bước có đánh số, mỗi trạng thái hồ sơ kèm gợi ý việc cần làm tiếp theo, mọi thao tác quan trọng đều hỏi xác nhận trước khi thực hiện.',
        'Giao diện dùng tiếng Việt, số tiền định dạng theo kiểu Việt Nam và có đơn vị ₫.',
      ]],
      ['Yêu cầu khả năng mở rộng và bảo trì', [
        'Hệ thống dễ tích hợp và mở rộng chức năng trong tương lai như kết nối API với CIC hoặc Core Banking, tích hợp OCR và thanh toán phí thẩm định điện tử.',
        'Loại hồ sơ, checklist giấy tờ, bộ tiêu chí và phân quyền được cấu hình trên giao diện quản trị, không cần sửa mã nguồn.',
        'Mã nguồn chia theo mô đun nghiệp vụ gồm hồ sơ, tính toán tài chính, hỗ trợ và phân quyền, kèm bộ kiểm thử tự động.',
      ]],
    ],
  },
  guide: {
    coverTitle: 'TÀI LIỆU: HƯỚNG DẪN SỬ DỤNG HỆ THỐNG',
    intro: [
      'HousingLoanChecker là cổng tiền thẩm định hồ sơ vay mua nhà trực tuyến. Khách hàng lập hồ sơ, tải giấy tờ và biết ngay hồ sơ có đạt các tiêu chí tài chính sơ bộ hay không. Nhân viên thẩm định tiếp nhận hồ sơ đạt sơ bộ, đối chiếu giấy tờ và phát hành báo cáo tiền thẩm định. Quản trị viên quản lý tài khoản, phân quyền và các tham số nghiệp vụ.',
      'Tài liệu hướng dẫn từng thao tác theo vai trò người dùng. Mỗi mục gồm phần giới thiệu ngắn, các bước thao tác và hình minh họa. Chữ trong dấu ngoặc kép là tên nút hoặc tên mục hiển thị trên màn hình. Kết quả tiền thẩm định là kết quả mô phỏng, không phải quyết định cấp tín dụng hay cam kết giải ngân.',
    ],
    access: [
      'Trên máy Windows đã cài Node.js 22.13 trở lên, nhấp đúp tệp start.bat trong thư mục ứng dụng. Lần chạy đầu, tệp tự cài thư viện, sau đó bật máy chủ và mở trình duyệt.',
      'Nếu trình duyệt chưa tự mở, truy cập địa chỉ http://127.0.0.1:3000 bằng Chrome, Edge, Firefox hoặc Safari.',
      'Đăng nhập bằng tên đăng nhập và mật khẩu được cấp. Hệ thống tự mở không gian làm việc theo vai trò của tài khoản.',
      'Khi dùng xong, đóng cửa sổ dòng lệnh của start.bat để tắt ứng dụng.',
    ],
  },
  test: {
    coverTitle: 'TÀI LIỆU: KỊCH BẢN KIỂM THỬ CHỨC NĂNG',
    version: 'PHIÊN BẢN TÀI LIỆU: 1.0',
    tester: 'Đỗ Phương Dung',
  },
};
