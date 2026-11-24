# Smart E-Mobility Hub

## Chạy ứng dụng trên macOS

Cần Node.js 22 bản 22.12 trở lên và npm đi kèm. Từ thư mục gốc của repository, chạy:

```bash
npm ci
npm run db:setup
npm run dev
```

Mở [ứng dụng](http://127.0.0.1:5173). Backend dùng cổng `3000` và frontend chuyển tiếp yêu cầu `/api` đến backend. Lệnh `db:setup` tạo Prisma Client, áp dụng migration và chèn các bản ghi mẫu còn thiếu vào SQLite tại `database/prisma/dev.db`. Lượt chạy tiếp theo giữ các bản ghi và cấu hình đã có. Trên database có dữ liệu, có thể dùng `npm run db:generate` và `npm run db:migrate` nếu chỉ cần áp dụng migration.

Để thử toàn bộ luồng trên dữ liệu riêng, đặt một đường dẫn SQLite tuyệt đối trong cùng cửa sổ terminal rồi dùng cửa sổ đó để khởi tạo, cấp Operator và chạy ứng dụng.

```bash
demo_dir=$(mktemp -d "${TMPDIR:-/tmp}/smart-mobility-demo.XXXXXX")
export DATABASE_URL="file:$demo_dir/demo.db"
npm run db:setup
```

| Đường dẫn | Chức năng |
|---|---|
| `/` | Tổng quan mạng lưới Hub |
| `/user` | Tìm và chọn Hub, xem dữ liệu xe |
| `/user/vehicles` | Tìm Hub gần vị trí, lọc xe và đánh giá pin theo nhu cầu |
| `/user/journey` | Đề xuất và xem sơ đồ hành trình ba chặng |
| `/user/bookings` | Lịch sử đặt xe của tài khoản User |
| `/user/bookings/new` và `/user/bookings/:id` | Xác nhận đặt xe, xem lượt thuê và thực hiện thao tác theo trạng thái |
| `/user/parking` và `/user/charging` | Tìm Hub, lọc theo khung giờ, xem tài nguyên và xác nhận đặt đỗ hoặc đặt sạc |
| `/user/parking/reservations` và `/user/charging/reservations` | Lịch sử và chi tiết lượt đặt, hủy hoặc check-in/check-out theo trạng thái |
| `/user/payments` và `/user/payments/:service/:id` | Lịch sử giao dịch và thanh toán khoản thu demo |
| `/user/notifications` và `/user/notifications/:id` | Hộp thư cá nhân, lọc theo chủ đề và mở thông báo |
| `/user/incidents`, `/user/incidents/new` và `/user/incidents/:id` | Báo sự cố, xem lịch sử và theo dõi kết quả |
| `/login` và `/register` | Đăng nhập và đăng ký User |
| `/profile` và `/profile/edit` | Xem và sửa tên hiển thị của tài khoản hiện tại |
| `/unauthorized` | Thông báo khi tài khoản thiếu quyền truy cập |
| `/operator` | Tổng quan tài nguyên theo Hub dành cho Operator đã đăng nhập |
| `/operator/statistics` | Thống kê theo Hub, khoảng thời gian và độ phủ dữ liệu |
| `/operator/hubs`, `/operator/hubs/:slug` | Danh sách, thông tin Hub, cấu hình dịch vụ và xem lượt đặt bị ảnh hưởng |
| `/operator/resources`, `/operator/resources/:kind/:id` | Theo dõi xe, chỗ đỗ, bộ sạc và hồ sơ liên quan |
| `/operator/tariffs` | Xem biểu giá hiện hành, lịch sử và tạo phiên bản biểu giá demo |
| `/operator/transfers` và `/operator/transfers/:id` | Phân tích thiếu/dư xe, duyệt và theo dõi điều chuyển |
| `/operator/charging` | Năng lực sạc, lập lịch phân bổ, theo dõi và vận hành phiên sạc mô phỏng |
| `/operator/notices`, `/operator/notices/new` và `/operator/notices/:id` | Quản lý, công bố và thu hồi thông báo vận hành |
| `/operator/simulation` | Thiết lập kịch bản và so sánh Baseline với Scenario |
| `/operator/incidents` và `/operator/incidents/:id` | Lọc, phân loại và xử lý báo cáo sự cố |
| `/api/health` | Kiểm tra backend |
| `/api/hubs` và `/api/hubs/:slug` | Danh sách và chi tiết Hub |
| `/api/vehicles` | Danh sách xe, có bộ lọc `hub`, `type`, `minBattery` và `status` |
| `GET /api/locations?q=...` | Tìm tên/địa chỉ trong danh mục Hub cục bộ; bỏ `q` để lấy danh mục |
| `POST /api/hubs/nearby` | Tìm Hub quanh `{latitude, longitude}`; đặt `onlyRentable: true` để chỉ lấy Hub có xe thuê được |
| `POST /api/journeys/plan` | Tìm phương án từ `{origin, destination, vehicleType?}`; mỗi điểm có `latitude` và `longitude` |
| `POST /api/journeys/assess` | Ước tính pin cần cho xe có thể thuê tại `hubSlug`; gửi một trong hai trường `destination` hoặc `tripKm` |
| `/api/auth/register`, `/api/auth/login`, `/api/auth/logout` | Đăng ký User, đăng nhập, đăng xuất bằng `POST` |
| `/api/auth/me` | Xem tài khoản hiện tại bằng `GET`, sửa tên hiển thị bằng `PATCH` |
| `/api/operator/hubs` | `GET` tổng quan Hub với phiên có vai trò `OPERATOR` |
| `GET /api/operator/overview`, `GET /api/operator/statistics` | Snapshot tài nguyên và thống kê theo `startsAt`, `endsAt` và `hubId` tùy chọn |
| `GET /api/operator/hubs/:slug`, `PATCH /api/operator/hubs/:slug` | Chi tiết Hub và cập nhật tên, địa chỉ theo `expectedVersion` |
| `GET /api/operator/hubs/:slug/services/:service/affected?status=…` | Xem trước cam kết chịu ảnh hưởng khi đổi trạng thái |
| `PATCH /api/operator/hubs/:slug/services/:service` | Lưu trạng thái, lý do tùy chọn và trả danh sách ảnh hưởng mới nhất |
| `GET /api/operator/resources`, `GET /api/operator/resources/:kind/:id` | Lọc và xem chi tiết tài nguyên |
| `GET /api/operator/tariffs`, `GET /api/operator/tariffs/current`, `POST /api/operator/tariffs` | Xem phiên bản, biểu giá đang áp dụng và tạo biểu giá theo dịch vụ |
| `GET /api/operator/transfers/distribution`, `POST /api/operator/transfers/suggestions` | Phân bố xe và tạo đề xuất dựa trên dữ liệu |
| `GET /api/operator/transfers`, `GET /api/operator/transfers/:id`, `POST /api/operator/transfers/:id/{approve,reject,start,complete,cancel}` | Lịch sử và quyết định điều chuyển |
| `GET /api/operator/charging`, `GET /api/operator/charging/hubs/:hubId`, `PATCH /api/operator/charging/hubs/:hubId/config` | Năng lực sạc, danh sách yêu cầu và cấu hình demo |
| `POST /api/operator/charging/plan/preview`, `POST /api/operator/charging/plan` | Tính trước và lưu phân bổ công suất |
| `GET /api/operator/charging/sessions`, `POST /api/operator/charging/sessions/:reservationId/{start,stop,interrupt,release}` | Xem lịch sử và vận hành phiên sạc |
| `GET /api/charging/:id/session` | Theo dõi phiên sạc của lượt đặt thuộc User |
| `GET /api/operator/notices`, `GET /api/operator/notices/targets`, `POST /api/operator/notices` | Danh sách, chọn đối tượng và tạo bản nháp |
| `GET /api/operator/notices/:id`, `PATCH /api/operator/notices/:id`, `POST /api/operator/notices/:id/{publish,withdraw}` | Chi tiết, chỉnh sửa, công bố và thu hồi |
| `GET /api/operator/simulation/config`, `POST /api/operator/simulation/snapshots`, `GET /api/operator/simulation/snapshots/:id` | Tham số, chụp snapshot trong RAM và đọc tóm tắt của Operator hiện tại |
| `POST /api/operator/simulation/validate`, `POST /api/operator/simulation/run` | Kiểm tra và chạy so sánh với `{snapshotId, scenario}` |
| `GET /api/bookings` và `GET /api/bookings/:id` | Danh sách và chi tiết lượt đặt của User hiện tại |
| `POST /api/bookings/preview` | Kiểm tra lựa chọn, cửa sổ nhận xe và báo giá mô phỏng |
| `POST /api/bookings` | Xác nhận báo giá bằng `expectedTariffCode` và `expectedAmountVnd`, yêu cầu `Idempotency-Key` |
| `GET /api/bookings/:id/rental` | Trạng thái và thời gian thực tế của lượt thuê, kèm thông tin booking |
| `POST /api/bookings/:id/{cancel,pickup,return}` | Hủy, nhận hoặc trả xe |
| `PATCH /api/bookings/:id/extend` | Cập nhật giờ kết thúc cho lượt thuê đang hoạt động |
| `POST /api/{parking,charging}/{availability,preview}` | Xem tài nguyên theo khung giờ và kiểm tra lựa chọn |
| `GET /api/{parking,charging}` và `GET /api/{parking,charging}/:id` | Lịch sử và chi tiết lượt đặt của User |
| `POST /api/{parking,charging}` | Đặt tài nguyên, yêu cầu `Idempotency-Key` |
| `POST /api/{parking,charging}/:id/cancel` | Hủy lượt đặt đủ điều kiện |
| `POST /api/parking/:id/{check-in,check-out}` | Ghi nhận xe vào và rời chỗ đỗ |
| `GET /api/payments/quote?service=…&referenceId=…` | Xem khoản thu demo của một dịch vụ |
| `GET /api/payments` và `POST /api/payments` | Xem lịch sử hoặc khởi tạo giao dịch mô phỏng với `Idempotency-Key` |
| `POST /api/payments/:id/confirm` | Chọn kết quả mô phỏng `SUCCESS`, `FAILURE` hoặc `CANCEL` |
| `GET /api/notifications?topic=…`, `GET /api/notifications/:id` | Đọc hộp thư và chi tiết thuộc User hiện tại |
| `GET /api/incidents/resources?kind=…` | Danh mục tài nguyên có thể báo cáo theo loại |
| `GET /api/incidents`, `GET /api/incidents/:id`, `POST /api/incidents` | Theo dõi hoặc gửi báo cáo sự cố. Gửi `Idempotency-Key` khi tạo |
| `GET /api/operator/incidents`, `GET /api/operator/incidents/:id`, `PATCH /api/operator/incidents/:id` | Xem, phân loại và xử lý sự cố. PATCH cần `expectedVersion` và `Idempotency-Key` |

### Cấp tài khoản Operator

Sau khi chạy `npm run db:setup`, nhập mật khẩu tại terminal macOS để mật khẩu không hiện trên màn hình hoặc đi vào lịch sử lệnh. Thay email và tên hiển thị bằng thông tin muốn cấp cho Operator.

```bash
printf 'Mật khẩu Operator: '
IFS= read -rs operator_password
printf '\n'
OPERATOR_EMAIL='dieu-phoi@example.test' OPERATOR_DISPLAY_NAME='Điều phối viên' \
  OPERATOR_PASSWORD="$operator_password" npm run operator:create
unset operator_password
```

Đăng nhập tài khoản vừa cấp tại `/login`. Lệnh cấp tài khoản có thể đặt mật khẩu lần đầu cho hồ sơ `OPERATOR` mẫu chưa có thông tin đăng nhập. Nếu email đã thuộc một User hoặc một Operator đã được cấp mật khẩu, hãy dùng email khác. Hai hồ sơ mẫu của Giai đoạn 1 chưa có mật khẩu sau khi migrate.

### Phiên và thông tin hồ sơ

Đăng ký yêu cầu email, tên hiển thị và mật khẩu từ 8 đến 128 ký tự. Email dùng để đăng nhập, được chuẩn hóa về chữ thường. User và Operator được sửa tên hiển thị của chính mình. Vai trò do backend xác định. Danh sách Hub, phương tiện và sơ đồ vị trí vẫn truy cập công khai.

Phiên có thời hạn 8 giờ và được lưu trong SQLite. Frontend gọi API qua cùng origin. Các request thay đổi tài khoản hoặc phiên cần header `X-CSRF-Protection: 1`. Khi chạy sau reverse proxy HTTPS, cấu hình backend với `SESSION_COOKIE_SECURE=true` để cookie chỉ truyền qua HTTPS. `NODE_ENV=production` cũng bật cờ `Secure`.

Để kiểm tra hoặc chạy thử bản build:

```bash
npm test
npm run build
npm start
```

`npm start` chạy API và Vite Preview tại `http://127.0.0.1:4173`. Dữ liệu Hub, tọa độ và trạng thái tài nguyên là dữ liệu mẫu nội khu.

Với Chrome đã cài, chạy `npm run build` rồi `npm run test:e2e` để kiểm tra luồng User và các lỗi tích hợp giao diện bằng trình duyệt. Bộ kiểm thử cấp tài khoản ngẫu nhiên và dùng SQLite tạm có migration và seed riêng. Có thể đặt `CHROME_PATH` đến tệp thực thi Chrome nếu trình duyệt được cài ở đường dẫn khác. Bài kiểm thử sạc dùng khung giờ ngắn được tạo trên database này để kiểm tra đúng thời điểm bắt đầu phiên.

### Tìm xe và lập hành trình

Tra cứu công khai dùng danh mục và tọa độ Hub hiện có trong SQLite. Vị trí do người dùng chọn hoặc cấp qua trình duyệt được gửi trong JSON và chỉ dùng để tính kết quả của yêu cầu. Phạm vi tìm gần tạm thời là 3 km quanh mạng lưới Hub, dựa trên công thức Haversine. Danh mục và ranh giới phục vụ chính thức vẫn chờ nhóm chốt.

Hành trình kiểm tra Hub nhận xe có dịch vụ thuê mở và xe khả dụng, rồi tìm Hub trả khác Hub nhận có dịch vụ đỗ mở và còn chỗ. Kết quả ưu tiên tổng thời gian ước tính, sau đó ưu tiên quãng đi bộ ngắn và pin cao. Tốc độ tạm tính là 4,5 km/h khi đi bộ, 18 km/h cho xe đạp điện và 25 km/h cho xe máy điện. Tầm hoạt động giả định khi đầy pin lần lượt là 30 km và 60 km, với 10 điểm phần trăm pin dự phòng. Đây là ước tính từ khoảng cách đường chim bay và trạng thái tài nguyên tại thời điểm truy vấn.

Frontend dùng Leaflet với nền OpenStreetMap có ghi công. Đặt `VITE_OSM_TILE_URL=off` khi cần chạy ngoại tuyến, hoặc đặt URL tile tương thích trước khi khởi động Vite hay build. Khi nền bản đồ lỗi, các điểm Hub và sơ đồ nét đứt vẫn hiển thị. [Chính sách tile OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/)

MVP dùng gợi ý cục bộ vì Nominatim công cộng không hỗ trợ autocomplete. Ba chặng trên bản đồ là sơ đồ đường chim bay. Chiều dài và hướng đi trên đường giao thông cần dữ liệu định tuyến theo từng phương thức di chuyển. [Chính sách Nominatim](https://operations.osmfoundation.org/policies/nominatim/) · [Hồ sơ định tuyến OSRM](https://project-osrm.org/docs/v6.0.0/api/profiles.html)

### Thử luồng thuê xe

1. Đăng ký hoặc đăng nhập tài khoản User. Trong **Tìm xe**, chọn xe có thể thuê và mở trang đặt xe. Có thể đi từ một phương án trong **Lập hành trình** để điền sẵn hai Hub.
2. Chọn Hub trả còn chỗ, chọn **Lấy xe ngay** hoặc lịch hẹn. Chọn **Kiểm tra lựa chọn**, xem khung giờ và giá thuê mô phỏng rồi xác nhận. Nếu biểu giá đổi trước lúc xác nhận, xem lại số tiền mới trước khi gửi. Trang chi tiết hiển thị mã booking, Hub, giá đã chấp nhận và các thao tác được phép.
3. Đến khung nhận, nhập mã xe hiển thị trong lượt đặt và xác nhận tại Hub lấy xe. Trong lượt thuê đang hoạt động, nhập giờ kết thúc mới để thử gia hạn.
4. Nhập lại mã xe và xác nhận trả tại Hub đã thỏa thuận. Mở lại Tìm xe hoặc Dashboard Operator để xem xe và chỗ đỗ ở hai Hub sau khi trả.

API nhận thời gian có múi giờ, ví dụ `2026-11-24T10:00:00+07:00`, và trả thời gian UTC. Giao diện nhập và hiển thị theo giờ Việt Nam. Có thể bỏ `startsAt` để nhận ngay. Trạng thái đi từ `CONFIRMED` đến `ACTIVE` rồi `COMPLETED`. Lượt chưa dùng có thể chuyển thành `CANCELLED` hoặc hiển thị `EXPIRED` khi hết cửa sổ nhận. Khóa idempotency thuộc từng User và phải giữ nguyên khi gửi lại cùng yêu cầu tạo lượt đặt.

**Giả định MVP.** Cửa sổ nhận xe tối đa 30 phút từ giờ bắt đầu và kết thúc sớm hơn nếu đã tới giờ trả. Khoảng lịch dùng biên `[bắt đầu, kết thúc)`. Booking giữ một chỗ trả cụ thể cho đến khi hủy, hết hạn hoặc trả thành công. Các lượt liên tiếp của cùng xe phải giữ được Hub lấy xe ngay cả khi lượt trước bị hủy, nên lượt đổi Hub phải đứng cuối lịch đã cam kết. Xác nhận nhận/trả dùng mã xe, Hub và thao tác đồng ý mô phỏng. Chỗ đỗ vật lý chỉ được nhả khi hệ thống biết chỗ nào đang gắn với xe. Sau khi trả, User có thể tự chọn thử khoản thu demo.

### Thử đặt đỗ, đặt sạc và thanh toán mô phỏng

1. Đăng nhập User, mở **Chỗ đỗ xe**, chọn Hub trực tiếp hoặc tìm Hub từ địa chỉ trong danh mục nội khu. Chọn loại xe điện cá nhân và nhận chỗ ngay hoặc chọn giờ hẹn. Kiểm tra khung giờ, chọn chỗ và xác nhận.
2. Từ chi tiết lượt đỗ, xác nhận **Check-in** trong cửa sổ nhận chỗ. Xác nhận **Check-out** khi đã đưa xe ra khỏi chỗ. Trang chi tiết có liên kết đến khoản thu demo sau khi check-out.
3. Mở **Sạc xe**, chọn loại xe và khung giờ. Chọn bộ sạc tương thích cùng chỗ đỗ đi kèm, kiểm tra rồi xác nhận. Từ chi tiết lượt đặt có thể hủy trước giờ bắt đầu hoặc thử thanh toán khoản thu demo cho lượt đặt.
4. Tại **Thanh toán mô phỏng**, kiểm tra số tiền và khởi tạo giao dịch. Chọn mô phỏng thất bại để thử lại, hoặc mô phỏng thành công để xem trạng thái đã thanh toán. **Lịch sử thanh toán** lưu từng lần thử.

Các yêu cầu kiểm tra và đặt nhận `hubId`, `vehicleType`, `startsAt`, `endsAt`. Bỏ `startsAt` để đỗ ngay. Gửi thêm `parkingBayId` hoặc `chargerId` tại bước preview và xác nhận. Các mốc API kèm múi giờ và giao diện hiển thị UTC+7. APIs thanh toán dùng `service` là `PARKING`, `CHARGING` hoặc `RENTAL`. Với thuê xe, `referenceId` là mã booking.

**Giả định đỗ và sạc.** Khoảng đặt dùng biên `[bắt đầu, kết thúc)`. Xe đến trễ có thể check-in trong 30 phút từ lúc bắt đầu, giới hạn bởi giờ kết thúc. Quá cửa sổ mà chưa đến thì lượt đặt hiển thị `NO_SHOW` và hết giữ chỗ. Xe đã vào chỗ vẫn chiếm chỗ khi quá giờ, cho đến khi xác nhận check-out. Giữ chỗ trả của thuê xe và tài nguyên đang chiếm dụng được coi là chặn lịch cho đến khi thực sự giải phóng. Bộ sạc tương thích theo loại xe đã cấu hình. Hết khung sạc thì lượt đặt hiển thị `ENDED`. Dữ liệu vận hành phiên sạc và thời gian sạc còn lại thuộc giai đoạn sau.

**Thanh toán demo.** Biểu giá phiên bản đầu là 10.000 VND cho lượt đỗ đã check-out, 20.000 VND cho lượt đặt sạc đã xác nhận còn hạn, và 30.000 VND cho lượt thuê đã trả xe. Operator cập nhật giá qua màn hình **Biểu giá mô phỏng**. Lần khởi tạo khoản thu lưu số tiền và mã biểu giá theo quy tắc chốt giá ở mục **Thử quản lý mạng lưới và biểu giá**. Mỗi lần thử đi từ `PENDING` đến `PAID`, `FAILED` hoặc `CANCELLED`. Các thao tác đặt và sử dụng dịch vụ độc lập với giao dịch demo. Hủy lịch sạc đóng giao dịch đang chờ và giữ lịch sử những giao dịch đã hoàn tất. Nhóm còn cần chốt dịch vụ nào thu tiền, công thức, thời điểm và chính sách hoàn tiền.

### Thử báo cáo sự cố và nhận thông báo

1. Đăng nhập User, vào **Sự cố** và chọn gửi báo cáo. Chọn loại và tài nguyên bị ảnh hưởng, nhập mô tả rồi gửi. Mở **Thông báo** để xem xác nhận tiếp nhận và liên kết về chi tiết sự cố.
2. Đăng nhập Operator trong phiên trình duyệt riêng. Từ Dashboard mở **Sự cố**, tìm mã báo cáo và chọn phân loại. Chuyển sang **Đang xử lý** và nhập tiến độ. Sau đó chuyển sang **Đã giải quyết** và nhập kết quả.
3. Quay lại tài khoản User. Mở hộp thư, lọc theo **Sự cố**, chọn thông báo kết quả và theo liên kết để xem lịch sử tiến độ.

Các trạng thái sự cố lần lượt là `OPEN`, `IN_PROGRESS` và `RESOLVED`. Mỗi cập nhật có nội dung mới được ghi vào lịch sử theo phiên bản. Phiên bản cũ phải tải lại dữ liệu trước khi cập nhật. Ghi chú tiến độ hiển thị cho người báo cáo. Phân loại và bổ sung ghi chú giữ nguyên trạng thái chỉ cập nhật lịch sử. Việc tiếp nhận, chuyển trạng thái và ghi nhận kết quả tạo thông báo cá nhân.

Hộp thư ghi thông báo cùng transaction khi xác nhận hoặc hủy đặt xe, nhận xe, gia hạn, trả xe, xác nhận hoặc hoàn tất lượt đỗ, xác nhận hoặc hủy lịch sạc, và khi trạng thái thanh toán mô phỏng được ghi nhận. Thông báo lưu mã sự kiện và tài khoản nhận. Hộp thư chỉ hiển thị sự kiện đã được ghi nhận. Quyền xem Service Notices theo từng User, theo tất cả User hay theo Hub vẫn cần nhóm xác nhận riêng.

### Thử quản lý mạng lưới và biểu giá

1. Đăng nhập Operator và mở **Tổng quan mạng lưới**. Xem thời điểm truy vấn, cảnh báo và tỷ lệ đang sử dụng của từng Hub. Nhấn **Làm mới dữ liệu** để đọc trạng thái mới nhất từ SQLite. Ngưỡng cảnh báo pin mẫu là từ 20% trở xuống.
2. Từ **Quản lý Hub**, mở một Hub và thử sửa tên hoặc mô tả địa chỉ. Để kiểm tra cam kết hiện có, tạo một lượt đặt xe với tài khoản User, rồi quay lại Hub lấy xe. Chọn dịch vụ thuê xe, trạng thái **Tạm ngưng** và **Xem ảnh hưởng**. Sau khi xác nhận lưu, kiểm tra lượt cũ còn nguyên và yêu cầu mới bị chặn. Mở lại dịch vụ khi thử xong.
3. Mở **Thống kê**, chọn khoảng có giao dịch hoặc chọn một khoảng chưa có dữ liệu. Lượt đặt đếm theo thời điểm tạo, lượt thuê hoàn thành theo giờ trả thực tế, lượt sử dụng chỗ đỗ theo check-in và phiên sạc theo giờ bắt đầu. Thời lượng thuê, đỗ và sạc được cắt theo biên kỳ báo cáo. Tỷ lệ sử dụng lịch sử theo sức chứa cần dữ liệu bổ sung.
4. Trong **Biểu giá**, chọn dịch vụ và tạo một giá có thời điểm hiệu lực sau hiện tại. Kiểm tra giá đang áp dụng và lịch sử. Tạo thêm một giá có hiệu lực ngay để thử báo giá mới. Khoản thu đã khởi tạo tiếp tục dùng số tiền đã lưu.

**Quy tắc dịch vụ MVP.** Chỉ `AVAILABLE` nhận lượt mới hoặc gia hạn. `RESTRICTED` chặn lượt mới và vẫn có thể tiếp nhận khách đã đặt nếu tài nguyên đáp ứng điều kiện. `SUSPENDED` tạm dừng nhận xe, trả xe thuê hoặc check-in tại dịch vụ liên quan. Check-out chỗ đỗ vẫn khả dụng để xe rời chỗ. Đổi trạng thái chỉ ghi cấu hình, nhật ký và kết quả rà soát các cam kết. Đồng hồ hết hạn của lượt đặt vẫn áp dụng theo quy tắc cũ.

**Biểu giá mô phỏng.** Các phiên bản lưu trong SQLite theo dịch vụ. Phiên bản hiện hành là phiên bản có thời điểm hiệu lực gần nhất đã tới. Lượt thuê mới chốt giá trọn lượt khi User chấp nhận báo giá đặt xe. Khoản thu sau khi trả xe dùng giá đã chấp nhận. Lượt thuê cũ chưa có báo giá cùng với đỗ và sạc tiếp tục chốt phiên bản ở lần tạo khoản thu đầu tiên. Giao dịch cũ và các lần thử lại dùng số tiền đã ghi. Công thức gia hạn và chính sách hoàn tiền vẫn chờ nhóm xác nhận.

### Thử điều chuyển, lập lịch sạc và thông báo vận hành

1. Vào **Điều chuyển xe** bằng tài khoản Operator. Chọn mức dự trữ và tạo đề xuất. Nếu chưa có chênh lệch ở dữ liệu mẫu, dùng tài khoản User đặt hai xe đạp điện tại Ga Metro ĐHQG, chọn các Hub trả có chỗ và tạo lại đề xuất với mức dự trữ 1. Mở đề xuất để xem bản đồ, lý do và Hub đích. Duyệt, bắt đầu, sau đó xác nhận mô phỏng xe đã tới chỗ đỗ đích. Kiểm tra xe ở Hub mới trong **Tài nguyên**.
2. Tạo lượt đặt sạc ở Hub còn bộ sạc và chỗ đỗ liên kết. Trong khu Operator, mở **Điều hành sạc**, chọn Hub và kỳ bao trùm lượt đặt, xem phương án rồi lưu. Có thể giới hạn công suất hoặc thay độ ưu tiên của yêu cầu chưa bắt đầu. Khi đến khung giờ đã có công suất, xác nhận kết nối và bắt đầu phiên. User có thể mở chi tiết lượt đặt để theo dõi phiên của mình. Kết thúc phiên, sau đó xác nhận riêng rằng xe đã rời chỗ đỗ. Tài nguyên được trả về khả dụng từ lúc xác nhận rời chỗ nếu các cam kết khác cho phép.
3. Vào **Thông báo vận hành**, tạo bản nháp với phạm vi một Hub, một User hoặc tất cả User. Xem lại nội dung, công bố rồi thu hồi. Lịch sử lưu từng phiên bản. Phạm vi chỉ là dữ liệu áp dụng trong khu Operator, quyền phân phối và đọc của User chưa được bật.

**Điều chuyển MVP.** So sánh theo loại xe với mục tiêu bằng giá trị lớn hơn giữa mức dự trữ và số lượt nhận đã đặt trong 3 ngày tới. Số lượt nhận đã ghi trong 7 ngày qua hỗ trợ xếp ưu tiên. Ưu tiên Hub đích thiếu xe và chọn nguồn khả thi gần nhất theo đường chim bay. Xe có cam kết hoặc dưới 20% pin bị loại. Chỗ đích và xe được giữ sau khi duyệt. Vị trí chỉ đổi khi xác nhận hoàn tất.

**Sạc mô phỏng.** Mặc định 2.000 W mỗi Hub và 1.500 W mỗi bộ sạc, có thể chỉnh trong giới hạn dữ liệu hiện có. Thuật toán chia tại các mốc bắt đầu/kết thúc, giữ phần phân bổ của phiên đang sạc, rồi cấp công suất còn lại theo ưu tiên cao hơn và giờ kết thúc sớm hơn. Năng lượng mô phỏng bằng tổng `W × số mili giây giao nhau / 3.600.000.000` kWh. Thiếu năng lượng yêu cầu thì hiển thị công suất và năng lượng dự kiến, với thời điểm hoàn thành để trống. Gián đoạn giữ bộ sạc ở trạng thái không khả dụng. Dừng phiên và giải phóng chỗ là hai thao tác riêng.

### Thử What-if Simulation

1. Đăng nhập Operator, mở **Mô phỏng What-if** và chụp snapshot. Kỳ dự báo bắt đầu tại thời điểm chụp, với độ dài 1–48 giờ. Dùng cùng snapshot và seed để so sánh các phương án. Snapshot lưu trong RAM tối đa 30 phút hoặc đến khi phiên bị thay thế trong bộ nhớ giới hạn.
2. Chọn preset **Tăng nguồn xe**, **Giờ cao điểm**, **Di chuyển chậm** hoặc **Đổi công suất sạc**, sau đó kiểm tra và chạy. Các preset chỉ điền đầu vào. Đặt kỳ 24 giờ trở lên để demo khoảng cao điểm 07:00–09:00 ở bất kỳ thời điểm chụp nào. Với preset sạc, tạo trước một lượt đặt sạc hợp lệ trong kỳ tại Hub được chọn để nhìn thấy thay đổi năng lượng. Xe giả định cần chỗ tiếp nhận ở Hub được chọn.
3. So sánh các KPI toàn mạng và từng Hub, xem biến động theo thời gian và đọc khuyến nghị. Chọn một Hub sẽ giới hạn **nơi xuất phát của nhu cầu mới**. Các đích đến và tài nguyên liên Hub vẫn nằm trong snapshot để tính chuyến đi nhất quán. Phần nguồn xe hiển thị số xe thực tế theo Hub và loại, số xe sẵn sàng trước khi xét pin theo tuyến, và mức thay đổi giả định.

**Nguồn nhu cầu.** Hồ sơ lịch sử dùng ít nhất 8 lượt đặt giữa hai Hub khác nhau trong 28 ngày gần nhất, phân theo Hub xuất phát, giờ Việt Nam, loại xe và điểm trả quan sát được. Khi thiếu mẫu, hệ thống tạo lượt mới theo seed và mức lượt mỗi giờ. Kịch bản nhu cầu giữ cùng các lượt nền rồi bổ sung hoặc lấy bớt sự kiện trong phạm vi chọn. Booking và lịch đỗ/sạc đang giữ được mô hình hóa riêng khỏi số lượt phát sinh.

**Thuật toán.** Engine duyệt sự kiện theo thời gian, giữ xe và chỗ trả khi nhận lượt, cập nhật vị trí sau hành trình. Thời gian chạy là `Haversine km / tốc độ hiệu dụng km/h`. Tiêu hao pin theo phần trăm là `quãng đường / tầm hoạt động đầy pin × 100`, cộng dự phòng 10 điểm phần trăm khi kiểm tra đủ pin. Giá trị mẫu là 18/25 km/h và 30/60 km cho xe đạp/xe máy điện. Cam kết đủ thông tin dự kiến diễn ra trong khung đã đặt. Lượt thuê đã quá hạn và chỗ đang chiếm dụng chưa có giờ rời tiếp tục giữ tài nguyên. Phần sạc dùng lịch thật có, giữ phân bổ của phiên đang sạc và chạy bộ lập lịch công suất trên bản sao.

**Chỉ số và giới hạn.** Lượt được phục vụ là lượt có thể bắt đầu và giữ chỗ trả. Tỷ lệ phục vụ dùng tổng nhu cầu làm mẫu số. Sử dụng xe/chỗ đỗ dùng thời gian đang dùng chia tổng thời gian đội xe/sức chứa trong mô hình. Sạc dùng thời gian cấp điện chia thời gian của thiết bị còn khả dụng hoặc đang dùng, và báo năng lượng kWh từ tích công suất và thời gian. Breakdown theo nơi xuất phát thể hiện nhu cầu. Nút thắt được gắn nơi thiếu tài nguyên, ví dụ chỗ đỗ ở Hub trả. Khi mẫu số bằng 0, API trả `null`. Các delta hiển thị chênh lệch tuyệt đối, tương đối và điểm phần trăm cho tỷ lệ. Khoảng cách đường chim bay, tương quan sạc–pin xe thuê, thời tiết và nhu cầu đỗ/sạc độc lập là các giới hạn được nêu trên màn hình. Tất cả thay đổi được áp dụng trong bộ nhớ riêng của lần mô phỏng.

## Hướng dẫn bản demo trước đây

Nội dung bên dưới ghi lại cách chạy và cấu trúc của bản demo trước Giai đoạn 1.

## Project layout

- `report/`: LaTeX report source, figures, and bibliography.
- `ui/`: standalone UI demo (`Submit2-UI-Design.html` + `app.js`).
- `server.js`: local Node.js server and JSON state API. No npm dependencies required.
- `references/`: assignment/specification PDFs.
- `archive/`: original source ZIP.

## Run the UI with the local backend

```bash
OPERATOR_EMAILS=operator@example.com node server.js
```

Open http://127.0.0.1:3000, create the listed operator account, then create user accounts as needed. Operator emails are comma-separated; all other registrations receive the User role. The backend stores shared hub/inventory state and account data under the ignored `data/` directory. User bookings update shared vehicle availability; Operators see bookings, while Users see only their own.

## Demo walkthrough

1. Create/sign in to a User account, open **Find a vehicle**, choose **Reserve**, and confirm the booking.
2. Open **My reservations** to demonstrate pickup, return, cancellation, and the 15-minute unclaimed-booking expiry.
3. Sign in to the configured Operator account; report hub resource counts, review incidents, then run a **What-if simulation**.

Address lookup uses OpenStreetMap Nominatim; route geometry uses OSRM. Hub locations and reported inventory are operator-entered demo data. Reservations and costs are simulated; inventory changes and bookings persist across accounts.

For a temporary public preview, run these commands in two terminals:

```bash
PORT=4173 DEMO_EPHEMERAL=1 OPERATOR_EMAILS=operator@example.com node server.js
cloudflared tunnel --url http://127.0.0.1:4173
```

The tunnel prints a temporary public URL. Ephemeral account/state data resets when the server stops; only the UI page, its scripts, and the state API are served.

## Run backend checks

```bash
node --test
```

## Build the report

```bash
cd report
latexmk -pdf -interaction=nonstopmode main.tex
```

The final report includes the requirements, use-case model, design views, workflow diagrams, demo screen sequence, test-case summary, and AI-use disclosure.
