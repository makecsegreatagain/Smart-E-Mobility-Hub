# Smart E-Mobility Hub

Đồ án Công nghệ phần mềm mô phỏng mạng lưới cho thuê xe điện, đặt chỗ đỗ và đặt lịch sạc tại khu đô thị ĐHQG-HCM. Ứng dụng có hai khu vực dành cho **User** và **Operator**, dùng chung dữ liệu Hub và tài nguyên.

## Chức năng

| Khu vực | Chức năng chính |
| --- | --- |
| Công khai | Xem bản đồ Hub, tra cứu xe theo vị trí và mức pin, lập hành trình. |
| User | Đăng ký và quản lý tài khoản, đặt và thuê xe, đặt chỗ đỗ hoặc lịch sạc, thanh toán mô phỏng, báo sự cố và xem thông báo. |
| Operator | Theo dõi tài nguyên và thống kê, quản lý Hub và dịch vụ, xử lý sự cố, cấu hình biểu giá, điều hành sạc, quản lý thông báo vận hành và điều chuyển xe. |
| What-if | Chụp snapshot từ dữ liệu vận hành, chỉnh nhu cầu hoặc điều chuyển giả định, chạy mô phỏng và phát lại theo thời gian để xem kết quả từng Hub. |

Tuyến hành trình là ước tính theo đường chim bay. Tiền thuê, thanh toán và vận hành bộ sạc được mô phỏng để phục vụ demo. What-if chạy trên snapshot trong bộ nhớ. Khi muốn áp dụng khuyến nghị, Operator kiểm tra tài nguyên hiện tại và xác nhận đề xuất qua quy trình điều chuyển riêng.

## Chạy nhanh trên macOS

Cần **Node.js 22.x từ 22.12.0** và npm đi kèm. Chrome chỉ cần khi chạy kiểm thử trình duyệt.

Nếu chưa có mã nguồn cục bộ, dùng lệnh sau để lấy nhánh phát triển.

~~~bash
git clone --branch wyghost https://github.com/makecsegreatagain/Smart-E-Mobility-Hub.git
cd Smart-E-Mobility-Hub
~~~

Chạy ba lệnh sau ở thư mục gốc của dự án.

~~~bash
npm ci
npm run db:setup
npm run dev
~~~

Mở [ứng dụng](http://127.0.0.1:5173). Express nghe ở cổng 3000 theo mặc định, còn Vite chuyển tiếp yêu cầu `/api` đến Express trên cùng máy. Lệnh `db:setup` tạo Prisma Client, áp dụng migrations và nạp dữ liệu mẫu vào `database/prisma/dev.db` theo mặc định.

Để demo với một SQLite riêng, chạy đoạn lệnh dưới đây thay cho bước `npm run db:setup` mặc định. Sau đó cấp Operator và chạy `npm run dev` trong cùng terminal.

~~~bash
mobility_demo_dir=$(mktemp -d "${TMPDIR:-/tmp}/smart-mobility-demo.XXXXXX")
export DATABASE_URL="file:$mobility_demo_dir/demo.db"
npm run db:setup
~~~

### Tài khoản demo

- **User** đăng ký tại `/register`, sau đó đăng nhập tại `/login`.
- **Operator** được cấp từ terminal sau khi khởi tạo database. Chọn email và tên hiển thị phù hợp, rồi nhập mật khẩu khi được nhắc.

~~~bash
printf 'Mật khẩu Operator: '
IFS= read -rs operator_password
printf '\n'
OPERATOR_EMAIL='operator@example.test' \
OPERATOR_DISPLAY_NAME='Điều phối viên' \
OPERATOR_PASSWORD="$operator_password" npm run operator:create
unset operator_password
~~~

Đăng nhập tài khoản vừa cấp tại `/login`, sau đó mở **Vận hành**. Khi dùng SQLite riêng, chạy lệnh cấp tài khoản với cùng `DATABASE_URL` của ứng dụng.

### Đường dẫn chính

| Đường dẫn | Nội dung |
| --- | --- |
| `/` và `/user` | Trang chủ, danh sách Hub và bản đồ. |
| `/user/vehicles` và `/user/journey` | Tìm xe và lập hành trình. |
| `/user/bookings` | Lịch sử đặt xe và thao tác nhận, gia hạn hoặc trả xe theo trạng thái. |
| `/user/parking` và `/user/charging` | Đặt chỗ đỗ và đặt lịch sạc. |
| `/user/payments`, `/user/notifications` và `/user/incidents` | Thanh toán mô phỏng, thông báo cá nhân và báo cáo sự cố. |
| `/operator` | Tổng quan mạng lưới và các công cụ vận hành. |
| `/operator/simulation` và `/operator/transfers` | What-if và quản lý điều chuyển thật. |
| `/api/health`, `/api/hubs` và `/api/vehicles` | Kiểm tra API, truy vấn Hub và xe. |

### Hai luồng demo

1. **Thuê xe.** Đăng nhập User → Tìm xe hoặc Lập hành trình → kiểm tra và xác nhận đặt → nhận xe → trả xe → xác nhận kết quả thanh toán mô phỏng.
2. **What-if.** Đăng nhập Operator → chụp snapshot → chỉnh nhu cầu hoặc thêm điều chuyển giả định → chạy mô phỏng → xem bản đồ phát lại và nhật ký. Khi có khuyến nghị phù hợp, mở form điều chuyển thật và xác nhận đề xuất sau khi kiểm tra lại xe và sức chứa. Xem cách tạo kịch bản thiếu xe trong [quy trình What-if](docs/architecture/what-if-workflow.md).

## Kiểm thử và chạy bản build

| Lệnh | Kết quả |
| --- | --- |
| `npm test` | Chạy Vitest và các kiểm thử API bằng Supertest. |
| `npm run build` | Tạo Prisma Client, biên dịch backend và build frontend. |
| `npm run test:e2e` | Chạy ba kịch bản Chrome sau khi build, gồm luồng User, tích hợp giao diện và What-if. |
| `npm start` | Chạy backend đã biên dịch và Vite Preview tại `http://127.0.0.1:4173` sau khi build. |

Kiểm thử E2E khởi động ứng dụng trên các cổng riêng và tạo SQLite tạm từ migrations và seed. Nếu Chrome nằm ngoài vị trí cài mặc định, đặt `CHROME_PATH` thành đường dẫn tệp thực thi. Dừng phiên `npm run dev` trước khi chạy `npm start` trên cùng cổng backend mặc định.

### Xử lý lỗi khi chạy cục bộ

- **Cổng 5173 hoặc 3000 đã được sử dụng.** Dừng phiên ứng dụng cũ bằng `Ctrl+C` trong terminal đã khởi chạy. Có thể kiểm tra tiến trình với `lsof -nP -iTCP:5173 -sTCP:LISTEN` hoặc thay `5173` bằng `3000`.
- **Frontend chạy nhưng không có dữ liệu.** Mở [API health](http://127.0.0.1:5173/api/health), kiểm tra `DATABASE_URL` và khởi tạo database nếu cần.
- **Không tải được nền bản đồ trực tuyến.** Leaflet có thể dùng dữ liệu đường và hồ của khu ĐHQG-HCM đi kèm. Khi demo ngoại tuyến, chạy `VITE_OSM_TILE_URL=off npm run dev`.

## Kiến trúc và tài liệu

| Thư mục | Nội dung |
| --- | --- |
| [`frontend/`](frontend/) | React, TypeScript, Vite, React Router, Tailwind CSS, Leaflet và Recharts. |
| [`backend/`](backend/) | API Express và TypeScript, tách routes, controllers, services, domain và repositories. Kiểm thử backend nằm ở `backend/test/`. |
| [`database/prisma/`](database/prisma/) | Prisma schema, SQLite migrations, seed và script cấp Operator. |
| [`tests/`](tests/) | Các kịch bản kiểm thử trình duyệt. |
| [`docs/`](docs/) | Yêu cầu, UML và tài liệu triển khai. |

- [Đặc tả UML của nhóm](docs/diagrams/README_VI.md) và [bảng truy vết](docs/diagrams/docs/traceability.csv).
- [Danh mục Hub và dữ liệu mẫu](docs/architecture/vnu-hub-locations.md).
- [Luồng What-if và ranh giới với dữ liệu vận hành](docs/architecture/what-if-workflow.md).

## Giấy phép

Mã nguồn theo [giấy phép MIT](LICENSE). Dữ liệu nền bản đồ đi kèm có ghi công OpenStreetMap và dùng ODbL. Xem [nguồn và ghi công dữ liệu bản đồ](docs/architecture/campus-basemap.md).
