# Kế hoạch hoàn thiện theo spec

## Ưu tiên cao — prototype

- [x] **What-if simulation (FR44–FR45):** projection lấy occupancy và resource counts từ Hub snapshot; scenario thay đổi projection và khuyến nghị, không sửa operational state. Có regression tests.
- [x] **Smart charging (FR41–FR42):** allocator xét battery, next-use deadline, connector và slot đã được giữ; đổi slot cũng chặn confirmed charging reservations. Có regression tests.
- [x] **Đăng nhập và phân quyền (FR01–FR03):** giữ ngoài phạm vi MVP; report và slide nêu role switch không phải authentication/authorization. Cần server-side authorization trước khi nối tài khoản thật.

## Hồ sơ và minh chứng

- [x] Tạo slide demo: bài toán, actors, thiết kế, luồng đặt xe, What-if, demo, bài học, giới hạn và AI disclosure.
- [ ] Bổ sung meeting minutes và đánh giá đóng góp thành viên nếu đây là phần cần nộp; cần biên bản và phân công thực tế của nhóm, không suy đoán.
- [x] Hoàn thiện bảng traceability FR → use case → demo/test; trạng thái prototype tách biệt với kiểm thử tự động.

### Traceability FR → use case → minh chứng

`Prototype` nghĩa là luồng có trong demo dùng dữ liệu mô phỏng. `Partial` nghĩa là còn thiếu một phần yêu cầu hoặc chỉ là mô phỏng. `Optional` là yêu cầu được đánh dấu tùy chọn trong spec; vẫn ghi trạng thái triển khai. `Deferred` là chưa có trong prototype.

| FR | Use case | Trạng thái | Minh chứng demo / kiểm tra |
|---|---|---|---|
| FR01–FR03 | US01 Manage account | Partial / deferred | `Demo UI.tex` §7.4: role switch không phải authentication/authorization; không có kiểm thử tài khoản thật. |
| FR04–FR06 | US02 Discover Hubs and resources | Prototype | `report/Sections/Demo UI.tex` §7.2, Figures 18(1–2); `tests/domain.test.js`: hub discovery filters. |
| FR07–FR08 | US03 Plan or revise a journey | Prototype | `report/Sections/Demo UI.tex` §7.2; `tests/domain.test.js`: route estimates from coordinates. |
| FR09–FR10 | US04 View and manage reservations | Prototype | `report/Sections/Demo UI.tex` §7.2: reservation history/cancellation; server state persistence covered by `tests/server.test.js`. |
| FR11–FR12 | US05 Report and track incidents | Prototype | `Demo UI.tex` §7.2: submit and track incident reports. |
| FR13–FR14 | US06 View notifications | Partial | `Demo UI.tex` §7.2–7.3: sample booking and incident notifications; no automated notification coverage. |
| FR15–FR17 | US07 Reserve a vehicle | Prototype | `Demo UI.tex` §7.2, Figures 18(2), 19(3): availability, estimate, confirmation. |
| FR18–FR19 | US08 Pick up a reserved vehicle | Prototype | `report/Sections/Demo UI.tex` §7.2; `tests/domain.test.js`: unclaimed reservation expiry. |
| FR20–FR21 | US09 Extend an active rental (optional) | Optional / prototype | `Demo UI.tex` §7.2: extension and overlap check. |
| FR22–FR23 | US10 Return a vehicle | Prototype | `Demo UI.tex` §7.2: return Hub capacity and simulated final charge. |
| FR24–FR25 | US11 Reserve parking | Prototype | `Demo UI.tex` §7.2: capacity, interval, and conflict validation. |
| FR26–FR28 | US12 Request and track charging | Prototype | `Demo UI.tex` §7.2: connector, availability, schedule, and energy estimate. |
| FR29–FR30 | US13 Monitor network resources | Prototype | `Demo UI.tex` §7.3, Figure 19(4): resource table and alerts. |
| FR31–FR32 | US14 Resolve service incidents | Prototype | `Demo UI.tex` §7.3: classify/resolve incident and notify affected user. |
| FR33 | US15 Review usage statistics | Prototype | `report/Sections/Demo UI.tex` §7.3; `tests/domain.test.js`: statistics aggregate reservations and date window. |
| FR34 | US15 Estimate demand (optional) | Partial / optional | `Demo UI.tex` §7.3: estimates derive from demonstration dataset; no forecasting test. |
| FR35 | US16 Manage Hubs and services | Prototype | `Demo UI.tex` §7.3: add/edit Hub and restrict/suspend services. |
| FR36 | US16 Identify affected reservations | Partial | `Demo UI.tex` §7.3: service change reports associated confirmed-reservation count; downstream handling is limited. |
| FR37–FR38 | US17 Configure tariffs (optional) | Optional / prototype | `Demo UI.tex` §7.3: effective dates and stored tariff on existing bookings. |
| FR39–FR40 | US18 Review vehicle transfers | Prototype | `Demo UI.tex` §7.3: capacity checks and approve/reject decisions. |
| FR41–FR42 | US19 Schedule charging | Prototype | `report/Sections/Demo UI.tex` §7.3; `tests/domain.test.js`: compatibility, priority, occupied slots, and confirmed reservations. |
| FR43 | US20 Manage service notices (optional) | Optional / prototype | `Demo UI.tex` §7.3: create, edit, publish, withdraw. |
| FR44–FR45 | US21 Run what-if scenarios | Prototype | `report/Sections/Demo UI.tex` §7.3, Figure 20; `tests/domain.test.js`: copied-state projection and outage scenario. |
| FR46 | US22 Operate charging sessions | Prototype | `Demo UI.tex` §7.3: confirm/start/stop/interrupt session actions. |

HTTP smoke check served `/`, the app module, the role-page template, and the address-search module successfully. Visual browser smoke test remains incomplete because the browser access host was unavailable. PDF pages 45–51 were checked; no duplicate consecutive pages found.

## Ngoài phạm vi prototype hiện tại

- Telemetry/IoT thời gian thực, phát hiện lỗi phần cứng, backup/recovery tự động, log vận hành và background rebalancing vẫn là yêu cầu tài liệu; hiện ghi là deferred.
