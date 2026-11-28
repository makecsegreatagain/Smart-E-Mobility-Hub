# Vị trí Hub dùng cho demo

Các điểm WGS 84 thuộc Khu đô thị ĐHQG-HCM. Cột điểm tham chiếu ghi vị trí dùng để đặt marker demo. Vị trí lắp thiết bị ngoài thực địa cần được nhóm khảo sát.

| Mã | Địa điểm | Vĩ độ, kinh độ | Xe | Điểm tham chiếu và nguồn |
| --- | --- | --- | ---: | --- |
| H01 | Bách khoa, Cơ sở 2 | `10.87974, 106.80619` | 12 | Điểm trường trong khuôn viên Cơ sở 2. [Địa chỉ HCMUT](https://hcmut.edu.vn/contact?lang=en), [OpenStreetMap](https://www.openstreetmap.org/node/4531657492) |
| H02 | Khoa học Tự nhiên, Cơ sở Linh Trung | `10.875322, 106.797505` | 11 | Điểm cơ sở 2, mục 27 trong phụ lục khảo sát tọa độ. [HCMUS](https://en.hcmus.edu.vn/overview/), [Khảo sát GIS Đại học Nông Lâm](https://gis.hcmuaf.edu.vn/data/file/KhoaLuanTotNghiep_DH12GI/ThuyKieu.pdf) |
| H03 | Khoa học Xã hội và Nhân văn, Cơ sở Linh Xuân | `10.87025, 106.80096` | 10 | Điểm trường cơ sở nội khu. [USSH](https://hcmussh.edu.vn/contact), [OpenStreetMap](https://www.openstreetmap.org/node/3069793576) |
| H04 | Công nghệ Thông tin | `10.86999, 106.80343` | 11 | Điểm đại diện trong ranh giới campus. [OpenStreetMap](https://www.openstreetmap.org/way/1303838982), [tọa độ hiển thị](https://mapcarta.com/W1303838982) |
| H05 | Quốc tế | `10.8771098, 106.8028659` | 12 | Điểm buýt ở cổng ra đường Lê Quý Đôn. [Địa chỉ campus của IU](https://sites.google.com/hcmiu.edu.vn/hr-recruitment/home), [Điểm buýt](https://wikiroutes.info/en/stops/1497434) |
| H06 | Kinh tế – Luật | `10.87120, 106.77844` | 10 | Điểm đại diện campus tại 669 Quốc lộ 1A. [OpenStreetMap](https://www.openstreetmap.org/way/1024454546), [tọa độ hiển thị](https://mapcarta.com/W1024454546) |
| H07 | Khoa học Sức khỏe | `10.88504, 106.79737` | 10 | Mốc khảo sát **KK12** giữa khu Khoa Y và trạm thực hành giải phẫu. Cổng đón tại YA1 chưa có tọa độ kiểm chứng. [Báo cáo ĐHQG-HCM, bảng vị trí lấy mẫu](https://static.vnuhcm.edu.vn/images/062020%20%C4%90HQG-HCM%20Bao%20cao%20ESIA-200701081238.pdf), [Địa chỉ trường](https://www.uhsvnu.edu.vn/) |
| H08 | Ký túc xá Khu A | `10.87483, 106.80779` | 14 | Điểm đón xe tại bến Khu A. [Trung tâm KTX](https://www.ktxhcm.edu.vn/), [OpenStreetMap](https://www.openstreetmap.org/node/11755528621) |
| H09 | Ký túc xá Khu B | `10.8841870, 106.7787300` | 15 | Điểm đón xe tại bến Khu B. [Trung tâm KTX](https://www.ktxhcm.edu.vn/), [Điểm buýt](https://wikiroutes.info/en/stops/2156188) |
| H10 | Ga Đại học Quốc gia, Metro số 1 | `10.8661895, 106.8004695` | 14 | Điểm buýt đối diện ga trên đường song hành. [Vị trí ga](https://www.openstreetmap.org/node/11586280332), [Điểm buýt](https://wikiroutes.info/en/stops/2029097) |

Mốc H07 dùng `X=1203938.901` (northing), `Y=614307.854` (easting). Chuyển từ VN-2000 TM-3 kinh tuyến 105°45′ ([EPSG:9210](https://epsg.io/9210), phép đổi 6960) sang WGS 84 và làm tròn đến 5 chữ số thập phân. Mốc KK1 tại UEL trong cùng bảng được dùng để đối chiếu vùng chiếu.

SQLite mới có **119 xe**, **200 chỗ đỗ** và **200 cổng sạc**. Mỗi xe khởi tạo nằm ở một chỗ đỗ và mỗi cổng sạc gắn với một chỗ đỗ. Một lịch sạc giữ cả cổng và chỗ liên kết. Dữ liệu mới có một booking, một lịch đỗ và một lịch sạc đặt trong giờ đầu sau seed. Chạy lại seed giữ giờ đã tạo và các cam kết tồn tại. Với dữ liệu cũ, seed bổ sung tài nguyên còn thiếu khi có chỗ hợp lệ. Bốn Hub cũ giữ ID và slug, chỉ thay tọa độ khi còn đúng cặp giá trị seed cũ. Xe và tài nguyên do người dùng đã vận hành được giữ nguyên trạng.
