# Smart E-Mobility Hub - UML diagrams

Bộ mã bám theo User Stories, Functional Requirements và Use-case Details (mục 2.3, 3.1, 3.2) trong PDF nhóm cung cấp ngày 19/11/2026; không lấy các phần kiến trúc hay yêu cầu nền chưa chốt làm căn cứ bổ sung nghiệp vụ.

## Có gì trong bộ này?

- 20 sequence diagram và 13 activity diagram bao phủ US01-US22, kèm 1 class diagram bao phủ US01-US22 và FR01-FR46; phân biệt lớp đã triển khai, lớp mô hình theo đặc tả và các yêu cầu tùy chọn.
- `puml/`: 34 mã PlantUML độc lập. Mỗi file có đầy đủ màu, font, nét vẽ; không cần include hay theme bên ngoài.
- `png/`: 34 ảnh dùng ngay; `svg/`: 34 ảnh vector để phóng lớn.
- `index.html`: mở bằng trình duyệt để xem hình, mã nguồn, tải SVG/PNG và tìm theo US, FR hoặc mã diagram.
- `CD01_Domain_Class_Model.puml` mô hình hóa đầy đủ domain cho US01-US22 và FR01-FR46. Nhãn `implemented` chỉ sáu lớp hiện có trong `src/shared/domain.js`; `specified` là khái niệm domain theo đặc tả, không khẳng định đã có lớp JavaScript tương ứng; `optional` đánh dấu các FR tùy chọn.
- `docs/traceability.csv`: bảng ánh xạ từng US sang FR và file diagram.
- `docs/all_sources.md`: toàn bộ mã nguồn trong một tài liệu.
- `Smart_EMobility_Diagram_Atlas.pdf`: atlas sequence/activity; class diagram có riêng ở gallery. Mỗi hình một trang, kích thước trang theo hình; không phải bản dàn trang A4 để nộp nguyên trạng.

US20: `SD18_Manage_Targeted_Service_Notices.puml`, `AD12_Manage_Targeted_Service_Notices.puml`.
US21: `SD19_Run_and_Compare_What_If_Scenarios.puml`, `AD13_Run_and_Compare_What_If_Scenarios.puml`.
SD18 là số thứ tự sequence diagram, KHÔNG phải US18. Luôn đọc thêm caption US/FR dưới hình hoặc bảng traceability.

## Cách chạy nhanh trên web

1. Mở https://www.plantuml.com/plantuml/uml/ .
2. Mở file `.puml` bằng VS Code hoặc trình soạn thảo văn bản, sao chép toàn bộ từ `@startuml` tới `@enduml`.
3. Dán vào ô mã của PlantUML, chọn Submit.
4. Mở liên kết PNG hoặc SVG của kết quả để lưu. Với báo cáo cần phóng lớn, ưu tiên SVG nếu phần mềm soạn thảo hỗ trợ; PNG là lựa chọn đơn giản.
5. Mỗi lần dán một diagram. Không dán cả nội dung `all_sources.md` vào ô mã một hình.

Tài liệu chính thức: https://plantuml.com/server , https://plantuml.com/sequence-diagram , https://plantuml.com/activity-diagram-beta .

## Chạy trên máy

Cần Java và file `plantuml.jar` từ https://plantuml.com/download . Đứng tại thư mục giải nén:

```bash
java -jar /path/to/plantuml.jar -tsvg -o ../svg puml
java -jar /path/to/plantuml.jar -tpng -o ../png puml
```

Hoặc `bash render_all.sh /path/to/plantuml.jar`. Trên Mac có thể dùng VS Code để sửa mã; cách chạy web không cần cài Java. Nếu máy không có font DejaVu Sans, thay `defaultFontName` bằng Arial để giữ chữ dễ đọc.

## Quy ước và mức độ thiết kế

- Sequence diagram trả lời ai tương tác với ai, theo thứ tự nào. Đọc từ trên xuống, theo mũi tên.
- Activity diagram trả lời quy trình đi qua hành động nào, gặp điều kiện gì, ai chịu trách nhiệm. Các lane là trách nhiệm, không phải các bước chạy đồng thời.
- `alt`: chọn một nhánh theo điều kiện; `opt`: chỉ thực hiện khi điều kiện đúng; `loop`: lặp. Số mũi tên đánh số theo vị trí trong toàn bộ hình, bao gồm cả nhánh loại trừ; không có nghĩa mọi số đều chạy trong một lần.
- Mũi tên liền trong sequence biểu diễn yêu cầu/lời gọi; mũi tên đứt biểu diễn kết quả trả về theo quy ước của bộ hình. Không suy ra thời gian xử lý từ khoảng cách dọc.
- `ref I01` là hành vi dùng chung đã được chốt: kiểm tra lại và giữ toàn bộ gói tài nguyên hoặc hoàn tác tất cả phần giữ mới; giữ nguyên cam kết cũ. Với extension, chỉ thêm tài nguyên cho khoảng gia hạn.
- `E01` chỉ được gọi khi User chủ động yêu cầu phương án thay thế tại EP09/EP10; chọn phương án chưa tạo đặt chỗ, phải quay lại kiểm tra/xác nhận.
- Các participant Service, Resolver, Store, Resource Coordinator và Simulation Context là cách phân chia trách nhiệm logic đề xuất. Chưa phải tên class, API, microservice, database hay kiến trúc đã được nhóm chốt. Biểu tượng database chỉ diễn tả nơi lưu trạng thái logic; đề bài không bắt buộc triển khai CSDL backend.
- Quyền truy cập/đăng nhập là precondition ở các US cần xác thực, không vẽ lại màn hình login trong mọi hình. US02/US03 không bị tự ý thêm điều kiện đăng nhập.
- Các activity gộp diễn tả vòng đời hoặc các thao tác lựa chọn. Chúng không bắt người dùng phải chạy đủ mọi thao tác: không bắt gia hạn trước khi trả xe, không bắt chạy scheduling trước mỗi lần vận hành phiên sạc, không bắt User ở lại màn hình trong lúc Operator xử lý incident.
- Các mục optional vẫn được vẽ để cả nhóm có mẫu đối chiếu. US20/FR43 optional; US17/FR37-FR38 optional; FR34 optional; US09 được gắn optional ở use-case detail; FR46 optional trong danh sách FR, dù use-case US22 không lặp lại nhãn optional. Bộ này giữ rõ các khác biệt đó, không tự quyết định phạm vi MVP cho nhóm.

## US20 - Manage Targeted Service Notices

Mục tiêu là Operator tạo, công bố, sửa và rút thông báo dịch vụ cho đúng Users hoặc Hubs, theo FR43 và use-case ở trang in 22. Ví dụ minh họa: thông báo tạm ngừng sạc ở một Hub. US20 quản lý nội dung/vòng đời thông báo; US06 là luồng User xem thông báo được gửi tới mình. FR43 không bắt buộc email, SMS hay push notification, nên hình không thêm các kênh này.

Sequence có năm lifeline:

1. Operator: người thao tác và xác nhận.
2. Web Interface: giao diện chuyển yêu cầu và hiển thị kết quả.
3. Notice Service: kiểm tra và điều phối nghiệp vụ.
4. Target Scope Resolver: kiểm tra Users/Hubs được chọn có tạo phạm vi nhận hợp lệ.
5. Notice Store: lưu nội dung, đối tượng và trạng thái.

Nhánh `Withdraw` nằm trước để thể hiện lựa chọn độc lập: mở thông báo, xác nhận rút, lưu trạng thái Withdrawn, loại khỏi danh sách active, trả xác nhận. Nó không có nghĩa lần nào cũng phải rút rồi mới tạo. Rút khỏi active không đòi xóa hẳn record.

Nhánh tạo/sửa: nếu sửa thì tải nội dung hiện tại. Operator nhập nội dung và chọn đối tượng; hệ thống kiểm tra. Lỗi nội dung hoặc scope thì nêu phần cần sửa và quay lại vòng lặp. Hợp lệ thì hiện preview cùng audience. Chỉ sau xác nhận công bố mới lưu Published và cho audience phù hợp truy cập.

Activity có hai lane Operator/System: bắt đầu ở chấm tròn; rẽ nhánh rút hay tạo/sửa; nhánh tạo/sửa hợp nhất trước nhập liệu; kiểm tra và vòng sửa lỗi; xác nhận công bố hoặc kết thúc mà không công bố thay đổi. Các hình thoi không có câu hỏi chỉ hợp nhất luồng, không tạo thêm điều kiện.

Những điểm giữ đúng phạm vi: không có trường lịch phát hành/hạn dùng bắt buộc, không bắt duyệt bởi người thứ hai, không hứa thu hồi thông báo đã được người dùng đọc, không ép sửa thông báo thành thao tác tạo mới. Cách xác định Users liên quan một Hub còn cần nhóm quyết định ở thiết kế chi tiết; diagram chỉ kiểm tra và lưu phạm vi Users/Hubs đã chọn.

## US21 - Run and Compare What-if Scenarios

Mục tiêu FR44-FR45 là thử kịch bản từ snapshot và đánh giá tác động tới tài nguyên/công suất dịch vụ, sinh khuyến nghị theo luật, không thay đổi trạng thái vận hành.

Snapshot là bản ghi nhất quán trạng thái bắt đầu của phạm vi chọn. Baseline là điều kiện/kết quả tham chiếu khi không chèn sự kiện giả định. Scenario lấy cùng snapshot và khoảng thời gian nhưng thêm sự kiện cấu hình. Bộ hình đề xuất đánh giá baseline và scenario trên cùng khoảng thời gian để so sánh tương ứng; không tự chọn thuật toán mô phỏng, mô hình ML hay metric cố định ngoài yêu cầu.

Sequence gồm Operator, Web Interface, Simulation Service, Operational Network và Isolated Simulation Context. Operational Network chỉ nhận yêu cầu đọc snapshot. Mọi lần chạy và kết quả nằm trong Simulation Context. Một implementation có thể dùng bản sao dữ liệu trong RAM hoặc vùng lưu riêng; hình không yêu cầu dịch vụ hạ tầng mới.

Đọc nhánh thành công: cấu hình scope/period/events/parameters; validate; đọc snapshot; tạo context; hiển thị ready; Operator nhấn Run; đánh giá baseline và scenario; trả outcomes; so sánh availability/capacity; sinh rule-based recommendations; lưu trong context; hiển thị. Vòng ngoài cho phép đổi tham số rồi chạy lại từ cấu hình.

Ba nhóm lỗi được thể hiện riêng: cấu hình không hợp lệ; thiếu dữ liệu đầu vào snapshot; chạy mô phỏng thất bại. Mỗi nhánh hiển thị nguyên nhân và cho sửa/thử lại; không đi tiếp sang trình bày kết quả thành công. Nếu Operator không nhấn Run thì không chạy kịch bản.

Activity chia ba lane: Operator cấu hình và quyết định chạy lại; System kiểm tra, đọc snapshot, so sánh, sinh khuyến nghị và hiển thị; Isolated Simulation giữ bản sao, đánh giá và lưu kết quả riêng. Luồng có vòng sửa dữ liệu/cấu hình trước khi chạy và vòng rerun ở cuối.

Ví dụ minh họa (không phải số liệu benchmark): cùng Hub và khung 07:00-08:00; baseline phục vụ 90 yêu cầu và còn thiếu 10; scenario tăng nhu cầu khiến phục vụ 95 và thiếu 55. Scenario có thể phục vụ nhiều hơn về số tuyệt đối nhưng tỷ lệ đáp ứng giảm. Khuyến nghị có thể là xem xét chuyển thêm xe hoặc hướng người dùng tới Hub khác. Hiển thị khuyến nghị chưa phải phê duyệt điều chuyển US18 hoặc sửa lịch sạc US19.

Trong mỗi lần so sánh, baseline/scenario phải cùng snapshot và time horizon. Use-case nói điều chỉnh rồi trở lại bước 1, vì vậy bộ hình cho phép chụp snapshot mới cho một lần rerun. Nếu muốn so sánh nhiều scenario A/B qua nhiều lần chạy, nên khóa cùng snapshot/version cho cả nhóm chạy đó; đây là gợi ý thiết kế thêm, chưa được áp thành yêu cầu bắt buộc.

## Tự kiểm trước khi nộp

- Đối chiếu mã US/FR trên từng hình và ngoại lệ trong use-case.
- Nhóm thống nhất tên component theo thiết kế cuối cùng rồi sửa nhãn nếu cần.
- Các hình rộng/dài nên đặt ngang trang hoặc dùng phụ lục; không thu nhỏ tới mức chữ không đọc được. Dùng SVG/PNG riêng thay vì chụp lại màn hình PDF.
- Đề bài yêu cầu khai báo dùng Generative AI. Cần tự đọc, kiểm tra và hiểu mã trước khi dùng trong bài nộp.

Bộ mã đã được kiểm tra cú pháp và render bằng PlantUML 1.2025.10. Số liệu trong phần giải thích chỉ là ví dụ minh họa. Các quy tắc kiểm tra cụ thể (độ dài nội dung, phạm vi target, thuật toán mô phỏng, ngưỡng khuyến nghị) chưa được đặc tả thì không tự bổ sung thành luật bắt buộc.
