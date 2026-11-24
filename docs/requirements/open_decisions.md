# Smart E-Mobility Hub — Quyết định cần nhóm xác nhận

Các mục dưới đây đang chờ nhóm xác nhận. Mỗi mục ghi rõ nội dung cần chốt để có thể đặc tả hoặc đối chiếu luồng liên quan. [Tổng hợp review nhóm](team_review.md) · [Đề bài giảng viên](BTL_SoftwareEngineering_HK261.pdf) · [Bảng truy vết](../diagrams/docs/traceability.csv)

## Account

| Quyết định | Cần xác nhận |
|---|---|
| Trường tài khoản | Các trường dùng khi đăng ký, đăng nhập và xem hồ sơ là gì? Trường nào bắt buộc và quy tắc kiểm tra của từng trường là gì? |
| Quyền xem/sửa và cấp tài khoản | User và Operator được xem hoặc sửa trường nào? Tài khoản Operator do ai cấp và được cấp theo quy trình nào? |
| Tiền điều kiện | Chốt xác thực theo từng thao tác. Chỉ mục gắn điều kiện đã đăng nhập cho toàn AD01 dù sơ đồ có đăng ký/đăng nhập. Chỉ mục AD02 cũng gắn đăng nhập, trong khi README nêu rõ US02/US03 không bị thêm điều kiện này. Review chưa quyết định lại điểm lệch này. |

[SD01](../diagrams/puml/SD01_Account_Management.puml) · [AD01](../diagrams/puml/AD01_Account_Management.puml) · [Chỉ mục sơ đồ](../diagrams/docs/diagram_index.json) · [Quy ước UML](../diagrams/README_VI.md#quy-ước-và-mức-độ-thiết-kế)

## Find Vehicle và Plan Your Journey

| Quyết định | Cần xác nhận |
|---|---|
| Gợi ý địa chỉ | Nguồn dữ liệu và tiêu chí để coi gợi ý là khả thi. Khi địa chỉ không tìm được hoặc có nhiều kết quả, các luồng nào chuyển sang chọn Hub trực tiếp theo phương án dự phòng đã nêu? |
| Hub gần và xe phù hợp | Cách đo và xếp Hub gần điểm xuất phát hoặc điểm đến. Cách biểu diễn “nhu cầu” trong bộ lọc và tiêu chí dùng đích đến, mức pin hoặc tầm hoạt động để đánh giá xe. |
| Tuyến và bản đồ | Các đoạn hành trình cần tính, thông tin nào phải hiển thị từ quãng đường/thời gian/năng lượng đã có trong UML, dữ liệu tuyến và bản đồ dùng cho phạm vi ĐHQG-HCM. |

[SD02](../diagrams/puml/SD02_Hub_Discovery_and_Journey_Planning.puml) · [AD02](../diagrams/puml/AD02_Hub_Discovery_and_Journey_Planning.puml)

## Hub

| Quyết định | Cần xác nhận |
|---|---|
| Danh mục và vị trí | Danh sách trường thuộc phạm vi, tên và vị trí của từng Hub trường và Hub Ga Metro ĐHQG. Có đưa thêm Hub tại ký túc xá hoặc khu dịch vụ như ví dụ trong đề bài vào phạm vi hiện thực không? |
| Ranh giới phục vụ | Cách xác định một địa chỉ, điểm xuất phát hoặc đích đến thuộc phạm vi. Hệ thống phản hồi thế nào khi dữ liệu nhập nằm ngoài phạm vi? |

[Đề bài, tr. 1 và 3](BTL_SoftwareEngineering_HK261.pdf) · [SD02](../diagrams/puml/SD02_Hub_Discovery_and_Journey_Planning.puml) · [SD14](../diagrams/puml/SD14_Manage_Hubs_and_Services.puml)

## Parking and Charging

| Quyết định | Cần xác nhận |
|---|---|
| Chỗ đỗ và thời gian | Theo dõi từng vị trí đỗ hay sức chứa theo Hub? Khoảng đỗ được chọn thế nào, slot sạc có độ dài ra sao và hai khoảng tiếp giáp được xét trùng thế nào? |
| Tương thích và chống đặt trùng | Xác định loại xe–bộ sạc tương thích theo dữ liệu nào? Chốt cách xử lý hai xác nhận cùng tranh tài nguyên và lỗi ghi sau khi giữ gói, theo quy tắc I01 bảo toàn cam kết cũ. |

[SD10](../diagrams/puml/SD10_Reserve_Parking.puml) · [SD11](../diagrams/puml/SD11_Reserve_and_Track_Charging.puml) · [AD06](../diagrams/puml/AD06_Parking_and_Charging_Reservations.puml)

## Notifications

| Quyết định | Cần xác nhận |
|---|---|
| Chủ đề và danh sách | Những chủ đề nào được dùng? Hiển thị theo chủ đề bằng cách nhóm, lọc hay cách khác? Service Notices xuất hiện cùng danh sách thông báo cá nhân hay ở mục riêng? |
| Đối tượng nhận Service Notices | Chốt ý nghĩa `All User` và cách chọn một User cụ thể. Hai lựa chọn này bổ sung hay thay cho đối tượng Users/Hubs trong SD18/AD12? Nếu giữ theo Hub, nhóm xác định người nhận ra sao? |
| Phạm vi hiện thực | US20/FR43 đang có nhãn tùy chọn trong UML. Chốt phần Service Notices thuộc phạm vi hiện thực lần này. |

[SD05](../diagrams/puml/SD05_Personal_Notifications.puml) · [SD18](../diagrams/puml/SD18_Manage_Targeted_Service_Notices.puml) · [AD12](../diagrams/puml/AD12_Manage_Targeted_Service_Notices.puml)

## Payment

| Quyết định | Cần xác nhận |
|---|---|
| Phạm vi và hình thức | MVP cần giữ phí mô phỏng đang có, thêm luồng thanh toán mô phỏng hay tích hợp thực tế? Dịch vụ nào thuộc phạm vi thu phí và số tiền căn cứ vào đâu? |
| Thời điểm và trạng thái | Duyệt vị trí theo từng luồng liên quan. Nếu thu trước, chốt thứ tự giữ tài nguyên, thanh toán và xác nhận đặt chỗ. Nếu thu khi kết thúc, chốt quan hệ giữa hoàn tất dịch vụ, phí cuối và kết quả thanh toán. |
| Trường hợp thanh toán không thành công và hủy | Nếu có thanh toán, chốt trạng thái đặt chỗ/lượt thuê và phần giữ tài nguyên khi thanh toán thất bại. Nếu đã thu tiền rồi hủy, chốt cách xử lý khoản đã thu. |

[Các vị trí tích hợp đề xuất](team_review.md#7-payment) · [SD06](../diagrams/puml/SD06_Reserve_Vehicle.puml) · [SD09](../diagrams/puml/SD09_Return_Vehicle.puml) · [AD09](../diagrams/puml/AD09_Configure_Prototype_Tariffs.puml)

## What-if Simulation

| Quyết định | Cần xác nhận |
|---|---|
| Các dạng mô phỏng | Dạng nào cần hiện thực trước? Mỗi dạng dùng nhóm tham số nào trong số lượng xe, tốc độ trung bình, lượt đặt xe/đỗ/sạc, số bộ sạc và thời tiết? |
| Đơn vị và phạm vi tham số | Dùng giá trị tuyệt đối hay mức tăng/giảm so với baseline cho từng đầu vào? Chốt đơn vị, giới hạn, cách áp theo Hub và khoảng thời gian, cũng như dữ liệu dùng khi chưa nhập giá trị. |
| Hàm, thuật toán và đầu ra | Chốt cách từng tham số làm thay đổi kết quả, đặc biệt là tốc độ và thời tiết. Xác định chỉ số so sánh và luật sinh khuyến nghị cho từng dạng. Kết quả được tính từ đầu vào cho mỗi lượt chạy theo review. |

[SD19](../diagrams/puml/SD19_Run_and_Compare_What_If_Scenarios.puml) · [AD13](../diagrams/puml/AD13_Run_and_Compare_What_If_Scenarios.puml) · [Quy ước mô phỏng](../diagrams/README_VI.md#us21---run-and-compare-what-if-scenarios)
