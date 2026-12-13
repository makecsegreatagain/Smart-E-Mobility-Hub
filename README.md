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

## Chạy nhanh trên Windows và macOS

Mở **PowerShell** trên Windows hoặc **Terminal (zsh)** trên macOS. Cài **Node.js 22.x từ 22.12.0** cùng npm đi kèm. Cần Git nếu tải dự án bằng `git clone`. Dự án dùng SQLite nên không cần cài máy chủ cơ sở dữ liệu riêng.

### 1. Lấy mã nguồn

Nếu đã có mã nguồn, mở thư mục gốc chứa `package.json` và chuyển sang bước 2. Nếu chưa, chạy hai lệnh sau để lấy nhánh phát triển.

~~~sh
git clone --branch wyghost https://github.com/makecsegreatagain/Smart-E-Mobility-Hub.git
cd Smart-E-Mobility-Hub
~~~

### 2. Cài đặt và khởi động

Chạy lần lượt các lệnh dưới đây từ thư mục gốc trên cả hai hệ điều hành. Nếu PowerShell báo chặn `npm.ps1`, thay `npm` bằng `npm.cmd` trong các lệnh, ví dụ `npm.cmd run dev`.

> Nếu đã có dữ liệu cần giữ riêng, xem mục **Tùy chọn dùng SQLite riêng cho buổi demo** bên dưới trước khi chạy `npm run db:setup`.

~~~sh
node --version
npm --version
npm ci
npm run db:setup
npm run dev
~~~

Mở [ứng dụng](http://127.0.0.1:5173) và kiểm tra [danh sách Hub](http://127.0.0.1:5173/api/hubs). Trên database mới, bạn sẽ thấy 10 Hub. Vite chuyển tiếp các yêu cầu `/api` đến Express ở cổng 3000.

Nhấn **Ctrl+C** để dừng. Những lần sau, nếu mã nguồn và cấu hình không đổi, chỉ cần chạy `npm run dev`.

### 3. Tạo tài khoản demo

**User** đăng ký tại [Đăng ký](http://127.0.0.1:5173/register), sau đó [đăng nhập](http://127.0.0.1:5173/login).

**Operator** cần được cấp mật khẩu lần đầu sau khi khởi tạo database. Mở thêm một cửa sổ terminal tại thư mục gốc, chạy **một** đoạn lệnh phù hợp bên dưới rồi nhập mật khẩu từ 8 đến 128 ký tự khi được hỏi. Nếu dùng SQLite riêng, đặt cùng `DATABASE_URL` trong cửa sổ này trước khi cấp tài khoản.

**Windows · PowerShell**

~~~powershell
try {
    $secret = Read-Host 'Mật khẩu Operator' -AsSecureString
    $env:OPERATOR_EMAIL = 'operator@example.test'
    $env:OPERATOR_DISPLAY_NAME = 'Điều phối viên'
    $env:OPERATOR_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
    npm.cmd run operator:create
} finally {
    $env:OPERATOR_PASSWORD = $null
    $env:OPERATOR_EMAIL = $null
    $env:OPERATOR_DISPLAY_NAME = $null
    if ($secret) { $secret.Dispose() }
}
~~~

**macOS · Terminal (zsh)**

~~~zsh
(
  printf 'Mật khẩu Operator: '
  IFS= read -rs operator_password
  printf '\n'
  OPERATOR_EMAIL='operator@example.test' \
  OPERATOR_DISPLAY_NAME='Điều phối viên' \
  OPERATOR_PASSWORD="$operator_password" npm run operator:create
)
~~~

Khi thấy `Đã cấp tài khoản Operator.`, đăng nhập bằng `operator@example.test` và mật khẩu vừa nhập, rồi mở **Vận hành**. Lệnh trên không đặt lại mật khẩu của tài khoản đã được cấp.

### Tùy chọn dùng SQLite riêng cho buổi demo

`npm run db:setup` tạo Prisma Client, áp dụng migrations và nạp dữ liệu mẫu vào `database/prisma/dev.db` theo mặc định. Để giữ nguyên dữ liệu này, đặt biến dưới đây **trước khi chạy** `npm run db:setup` ở bước 2. Các lệnh tiếp theo trong cùng cửa sổ sẽ dùng `database/prisma/demo.db`.

| Môi trường | Lệnh chạy tại thư mục gốc |
| --- | --- |
| Windows · PowerShell | `$env:DATABASE_URL = "file:$PWD/database/prisma/demo.db"` |
| macOS · Terminal | `export DATABASE_URL="file:$PWD/database/prisma/demo.db"` |

Khi mở cửa sổ mới, đặt lại biến nếu muốn tiếp tục dùng `demo.db`. Đóng cửa sổ không xóa dữ liệu đã lưu.

## Sử dụng ứng dụng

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

Dừng `npm run dev` trước khi chạy `npm start` để tránh trùng cổng backend. Chỉ kiểm thử E2E cần Google Chrome. Bộ kiểm thử này khởi động ứng dụng trên các cổng riêng và tạo SQLite tạm.

- **macOS** dùng Chrome trong `/Applications` theo mặc định. Nếu cài ở nơi khác, đặt `CHROME_PATH` trỏ đến tệp thực thi.
- **Windows** đặt đường dẫn Chrome trong PowerShell trước khi chạy E2E, ví dụ `$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'`. [Script E2E](tests/browser-support.mjs) gọi trực tiếp `npm` nên có thể báo `spawnSync npm ENOENT` nếu máy chỉ có `npm.cmd`. Khi đó, bạn vẫn có thể chạy `npm.cmd test` để kiểm tra backend và API trên Windows. Lệnh này không bao gồm kiểm thử trình duyệt.

### Xử lý lỗi khi chạy cục bộ

- **Cổng 5173 hoặc 3000 đã được sử dụng.** Kiểm tra cổng theo bảng dưới đây và dừng phiên ứng dụng cũ bằng `Ctrl+C` trong cửa sổ đã khởi chạy.
- **Frontend chạy nhưng không có dữ liệu.** Mở [API health](http://127.0.0.1:5173/api/health), kiểm tra `DATABASE_URL` và khởi tạo database nếu cần.
- **Không tải được nền bản đồ trực tuyến.** Ứng dụng có sẵn dữ liệu đường và hồ của khu ĐHQG-HCM. Để chủ động dùng nền này khi demo, dừng ứng dụng rồi chạy lệnh ở cột cuối.

| Môi trường | Kiểm tra cổng | Chạy với bản đồ ngoại tuyến |
| --- | --- | --- |
| Windows · PowerShell | `Get-NetTCPConnection -State Listen -LocalPort 5173,3000` | `$env:VITE_OSM_TILE_URL = 'off'` rồi `npm.cmd run dev` |
| macOS · Terminal | `lsof -nP -iTCP:5173,3000 -sTCP:LISTEN` | `VITE_OSM_TILE_URL=off npm run dev` |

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
