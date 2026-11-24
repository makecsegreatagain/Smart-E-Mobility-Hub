# Smart E-Mobility Hub — Tổng hợp review nhóm

Tài liệu ghi lại tám nhóm nội dung review và đối chiếu chúng với đề bài giảng viên và UML chính thức. **Đã rõ** là nội dung review đã nêu cụ thể. **Chờ xác nhận** là phần nhóm còn cần quyết định. Các mã US/FR dùng để truy vết đến UML hiện hành. [Đề bài giảng viên](BTL_SoftwareEngineering_HK261.pdf) · [Quy tắc dự án](../../AGENTS.md) · [Bảng truy vết](../diagrams/docs/traceability.csv)

## 1. Account

- **Đã rõ.** User có thể đăng ký và đăng nhập. Operator đăng nhập bằng tài khoản được cấp. User và Operator có thể xem và chỉnh sửa thông tin tài khoản theo quyền được cấp.
- **Chờ xác nhận.** Rà soát trường thông tin đăng ký, đăng nhập và hồ sơ. Chốt trường nào bắt buộc, trường nào được xem hoặc sửa theo từng vai trò và cách cấp tài khoản Operator.

SD01 và AD01 đã mô tả các luồng này ở cấp hành vi, gồm kiểm tra vai trò và trường được phép. [US01 / FR01–FR03 · SD01](../diagrams/puml/SD01_Account_Management.puml) · [AD01](../diagrams/puml/AD01_Account_Management.puml)

## 2. Find Vehicle

- **Đã rõ.** User nhập địa chỉ hiện tại. Hệ thống gợi ý địa chỉ chính xác nếu khả thi và tìm các Hub gần vị trí đó. User chọn Hub để xem xe khả dụng và lọc theo loại xe, mức pin và nhu cầu. Có thể dùng thông tin đích đến để đánh giá xe phù hợp.
- **Chờ xác nhận.** Chốt khả năng gợi ý địa chỉ, cách xác định Hub gần, ý nghĩa bộ lọc theo nhu cầu và tiêu chí dùng đích đến để đánh giá xe. Chọn Hub trực tiếp là phương án dự phòng đã nêu trong review.

Đề bài nêu tìm Hub và xe phù hợp, xem khả dụng và pin. SD02/AD02 đã vẽ tìm theo vị trí/dịch vụ, xem xe tại Hub và lọc theo loại, pin hoặc tầm hoạt động. Gợi ý địa chỉ và cách dùng đích đến ngay trong Find Vehicle là các chi tiết review bổ sung. [Đề bài, tr. 1–3](BTL_SoftwareEngineering_HK261.pdf) · [US02 / FR04–FR06 · SD02](../diagrams/puml/SD02_Hub_Discovery_and_Journey_Planning.puml) · [AD02](../diagrams/puml/AD02_Hub_Discovery_and_Journey_Planning.puml)

## 3. Plan Your Journey

- **Đã rõ.** User nhập điểm xuất phát và điểm đến. Hệ thống đề xuất Hub gần điểm xuất phát có xe phù hợp, đề xuất Hub gần điểm đến, tính tuyến và thông tin hành trình, rồi hiển thị kế hoạch trên bản đồ.
- **Chờ xác nhận.** Chốt tiêu chí của Hub và xe được đề xuất, các đoạn tuyến cần tính và hiển thị, nguồn dữ liệu tuyến/bản đồ và thông tin tối thiểu cần trình bày.

SD02/AD02 đã mô tả tìm tuyến khả thi, điểm dừng và ước lượng quãng đường, thời gian, năng lượng. Review bổ sung việc đề xuất Hub ở cả hai đầu hành trình và hiển thị trên bản đồ. Đề bài đặt trọng tâm vào điều phối, giữ lựa chọn về cách thể hiện bản đồ cho nhóm. [Đề bài, tr. 2–3](BTL_SoftwareEngineering_HK261.pdf) · [US03 / FR07–FR08 · SD02](../diagrams/puml/SD02_Hub_Discovery_and_Journey_Planning.puml) · [AD02](../diagrams/puml/AD02_Hub_Discovery_and_Journey_Planning.puml)

## 4. Hub

- **Đã rõ.** Phạm vi giới hạn trong Khu đô thị ĐHQG-HCM. Mỗi trường đại học trong phạm vi có một Hub. Ga Metro ĐHQG có một Hub. Khi tính năng gợi ý địa chỉ chưa hiện thực được, User có thể chọn Hub trực tiếp.
- **Chờ xác nhận.** Chốt danh sách trường, vị trí Hub, cách xử lý điểm nhập ngoài phạm vi và việc đưa các Hub bổ sung như ký túc xá hoặc khu dịch vụ vào dữ liệu của dự án.

Đề bài lấy ga Metro, trường đại học, ký túc xá và khu dịch vụ làm ví dụ về vị trí Hub. Quy tắc một Hub mỗi trường và một Hub tại Ga Metro ĐHQG đến từ review. SD02/AD02 liên quan đến tra cứu Hub, còn SD14/AD08 liên quan đến thông tin và trạng thái dịch vụ của Hub. [Đề bài, tr. 1 và 3](BTL_SoftwareEngineering_HK261.pdf) · [US02 / FR04–FR06 · SD02](../diagrams/puml/SD02_Hub_Discovery_and_Journey_Planning.puml) · [US16 / FR35–FR36 · SD14](../diagrams/puml/SD14_Manage_Hubs_and_Services.puml) · [AD08](../diagrams/puml/AD08_Manage_Hubs_and_Services.puml)

## 5. Parking and Charging

- **Đã rõ.** User nhập địa chỉ hoặc chọn Hub. Parking hiển thị chỗ đỗ và khoảng thời gian khả dụng. Charging hiển thị bộ sạc, khung giờ sạc và loại xe tương thích. Hệ thống không cho phép đặt trùng tài nguyên.
- **Chờ xác nhận.** Chốt cách biểu diễn chỗ đỗ, quy ước biên thời gian và tiêu chí tương thích xe–bộ sạc.

UML đã kiểm tra khả dụng cho toàn khoảng yêu cầu. I01 kiểm tra lại khi xác nhận và giữ trọn gói hoặc hoàn tác phần giữ mới. Với đặt sạc, gói gồm bộ sạc và chỗ đỗ cần thiết. [Đề bài, tr. 1 và 3](BTL_SoftwareEngineering_HK261.pdf) · [US11 / FR24–FR25 · SD10](../diagrams/puml/SD10_Reserve_Parking.puml) · [US12 / FR26–FR28 · SD11](../diagrams/puml/SD11_Reserve_and_Track_Charging.puml) · [AD06](../diagrams/puml/AD06_Parking_and_Charging_Reservations.puml)

## 6. Notifications

- **Đã rõ.** User xem danh sách thông báo theo chủ đề và chọn một thông báo để xem nội dung chi tiết. Service Notices cần hỗ trợ gửi tới `All User` hoặc một User cụ thể.
- **Chờ xác nhận.** Chốt danh mục chủ đề, cách hiển thị theo chủ đề, cách Service Notices xuất hiện trong luồng xem thông báo và liệu phạm vi theo Hub trong UML sẽ tiếp tục được hỗ trợ hay được thay bằng lựa chọn mới.

US06 đã có danh sách và chi tiết thông báo của User. US20 mô tả Operator quản lý Service Notices, với phạm vi Users hoặc Hubs. `All User` là lựa chọn review mới nêu. UML hiện đánh dấu US20/FR43 là tùy chọn. [US06 / FR13–FR14 · SD05](../diagrams/puml/SD05_Personal_Notifications.puml) · [AD05](../diagrams/puml/AD05_Personal_Notifications.puml) · [US20 / FR43 · SD18](../diagrams/puml/SD18_Manage_Targeted_Service_Notices.puml) · [AD12](../diagrams/puml/AD12_Manage_Targeted_Service_Notices.puml)

## 7. Payment

- **Đã rõ.** Nhóm ghi nhận thiếu bước thanh toán và yêu cầu đề xuất điểm tích hợp. Việc dùng cổng thanh toán thực tế còn chờ quyết định.
- **Đối chiếu.** UML hiện có báo giá mô phỏng khi đặt xe, giá tăng thêm khi gia hạn và phí mô phỏng cuối khi trả xe. SD15/AD09 mô tả cấu hình biểu phí mô phỏng. Bảng truy vết hiện chưa có US/FR riêng cho giao dịch thanh toán. [US07 · SD06](../diagrams/puml/SD06_Reserve_Vehicle.puml) · [US09 · SD08](../diagrams/puml/SD08_Extend_Active_Rental.puml) · [US10 · SD09](../diagrams/puml/SD09_Return_Vehicle.puml) · [US17 · SD15](../diagrams/puml/SD15_Configure_Prototype_Tariffs.puml) · [AD09](../diagrams/puml/AD09_Configure_Prototype_Tariffs.puml)

Các vị trí dưới đây là phương án để nhóm thảo luận. Điểm nên xem xét trước là **sau khi trả xe hợp lệ và đã tính phí cuối** ở SD09, vì luồng này đã có mốc xác định số tiền theo điều khoản được chấp nhận.

| Luồng | Vị trí tích hợp đề xuất nếu nhóm chọn thu phí |
|---|---|
| Trả xe · SD09/AD03 | Sau khi xác nhận trả hợp lệ và tính phí cuối. Chốt ảnh hưởng của kết quả thanh toán tới việc hoàn tất lượt thuê và cập nhật tài nguyên. |
| Đặt xe · SD06/AD03; gia hạn · SD08/AD03 | Nếu thu trước, đặt bước thanh toán ở giai đoạn xác nhận báo giá đã chấp nhận. Chốt thứ tự giữa kiểm tra/giữ tài nguyên, thanh toán và xác nhận đặt xe hoặc gia hạn. |
| Đặt đỗ và sạc · SD10, SD11/AD06 | Nếu thu theo đặt chỗ, xem xét tại bước xác nhận khung giờ sau khi kiểm tra khả dụng. Nếu thu theo sử dụng, xem xét tại mốc kết thúc dịch vụ sau khi nhóm chốt nguồn dữ liệu tính phí. |
| Hủy đặt chỗ · SD03/AD03 | Nếu đã thu tiền, xem xét xử lý khoản đã thu sau khi xác nhận đủ điều kiện hủy. Chính sách hoàn tiền và quan hệ với giải phóng tài nguyên còn chờ quyết định. |

## 8. What-if Simulation

- **Đã rõ.** Operator có thể thay đổi số lượng xe, tốc độ trung bình, số lượt đặt xe, số lượt đặt chỗ đỗ, số lượt đặt lịch sạc, số bộ sạc và điều kiện thời tiết. Các số lượt đặt có thể tăng hoặc giảm.
- **Đã rõ.** Kết quả mỗi lần chạy phải được tính từ đầu vào bằng các hàm và quy luật do developer định nghĩa, không hardcode kết quả. Mỗi dạng mô phỏng có thể sử dụng nhóm tham số và thuật toán riêng.
- **Chờ xác nhận.** Chốt các dạng mô phỏng cần hiện thực trước, tham số của từng dạng, đơn vị/phạm vi, cách mỗi tham số tác động đến kết quả và các chỉ số cần so sánh.

Đề bài nêu mô phỏng tác động đến khả năng phục vụ và sinh khuyến nghị điều phối. SD19/AD13 dùng cùng snapshot và khoảng thời gian cho baseline và scenario trong một lần so sánh. Mô phỏng chỉ đọc dữ liệu vận hành và lưu kết quả riêng. Các tham số cụ thể trong review cần được gắn với từng dạng mô phỏng khi thiết kế chi tiết. [Đề bài, tr. 1–3](BTL_SoftwareEngineering_HK261.pdf) · [US21 / FR44–FR45 · SD19](../diagrams/puml/SD19_Run_and_Compare_What_If_Scenarios.puml) · [AD13](../diagrams/puml/AD13_Run_and_Compare_What_If_Scenarios.puml)

[Danh sách quyết định cần nhóm xác nhận](open_decisions.md)
