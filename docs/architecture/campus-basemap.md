# Nền bản đồ ĐHQG-HCM

File `frontend/public/maps/vnu-campus.geojson` chứa đường và hồ từ OpenStreetMap, lưu kèm frontend để Leaflet hiển thị khi không tải được tile qua mạng. Lớp này bao phủ khu ĐHQG-HCM và vùng giáp ranh, với các nhãn địa danh lấy từ dữ liệu gốc. Ghi công OpenStreetMap nằm trên bản đồ. Dữ liệu địa lý theo giấy phép ODbL. [Nguồn OpenStreetMap](https://www.openstreetmap.org/copyright) · [Giấy phép ODbL](https://opendatacommons.org/licenses/odbl/1-0/)

Bản trích dùng mốc dữ liệu `2026-11-28T16:54:51Z` (UTC) từ Overpass. Giữ các tuyến đường chính, đường dân cư, đường dịch vụ và các đa giác hồ có hình học khép kín. Các đường phụ ngắn chưa có tên được lược bớt để dễ đọc. Hình học làm tròn đến năm chữ số thập phân và giữ mã way OSM để đối chiếu. Các điểm nhãn nằm dọc tuyến hoặc gần giữa hồ tương ứng. [Máy chủ trích xuất Overpass](https://maps.mail.ru/osm/tools/overpass/api/interpreter)

```overpass
[out:json][timeout:25];
(
  way["highway"~"^(trunk|primary|secondary|tertiary|unclassified|residential|service|pedestrian|living_street|trunk_link|primary_link)$"](10.8605,106.774,10.891,106.813);
  way["natural"="water"](10.8605,106.774,10.891,106.813);
);
out geom(10.859,106.772,10.893,106.815);
```
