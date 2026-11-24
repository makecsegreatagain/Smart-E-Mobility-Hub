export const simulationDefaults = {
  durationHours: 12,
  seed: 2026,
  syntheticRequestsPerHour: 2,
} as const;

export const simulationLimits = {
  minDurationHours: 1,
  maxDurationHours: 48,
  maxSyntheticRequestsPerHour: 8,
  maxEvents: 4096,
  minDemandPercent: -100,
  maxDemandPercent: 200,
  minSpeedPercent: -80,
  maxSpeedPercent: 150,
  maxVehicleDelta: 40,
  maxParkingDelta: 50,
  maxHubPowerKw: 1000,
  maxChargerPowerKw: 100,
  maxDisabledChargers: 30,
} as const;

export const simulationAssumptions = [
  "Kỳ dự báo bắt đầu tại thời điểm snapshot. Giờ cao điểm và hồ sơ theo giờ dùng giờ Việt Nam (UTC+7). Chọn Hub giới hạn nơi xuất phát của nhu cầu mới. Hành trình vẫn có thể trả xe tại Hub khác.",
  "Thời gian chạy dùng khoảng cách Haversine chia tốc độ. Xe đạp và xe máy điện có tốc độ mẫu 18 và 25 km/h, tầm hoạt động đầy pin 30 và 60 km, dự phòng 10 điểm phần trăm pin.",
  "Lượt mới được phục vụ khi có thể bắt đầu hành trình và giữ chỗ trả. Nhu cầu thiếu tài nguyên được ghi nhận tại thời điểm đến. Số liệu không có hàng đợi.",
  "Hệ thống giữ các cam kết có trong snapshot. Một lượt thuê hoặc chỗ đỗ đã quá hạn mà chưa xác nhận rời vẫn chiếm tài nguyên.",
  "Hồ sơ nhu cầu dùng ít nhất 8 lượt đặt giữa hai Hub khác nhau trong 28 ngày gần nhất. Khi ít mẫu, hệ thống sinh nhu cầu theo seed và số lượt mỗi giờ trên mỗi Hub xuất phát.",
  "Năng lượng sạc là tổng công suất phân bổ nhân thời gian giao nhau với kỳ mô phỏng, với hiệu suất giả định 100%.",
];

export const simulationLimitations = [
  "Tuyến đường, thời gian và pin là ước tính vận hành mẫu. Hành trình lịch sử trả cùng Hub chưa có quãng đường để tái tạo. Ảnh hưởng thời tiết chưa có hệ số được chốt.",
  "Nhu cầu đỗ và sạc dùng các cam kết trong snapshot. Hiện chưa sinh nhu cầu độc lập cho hai dịch vụ này.",
  "Schema hiện tại chưa nối lịch sạc cá nhân với pin xe thuê. Chỉ số sạc dùng lịch sạc thực có và không cộng pin hoặc suy ra giờ sạc xong của xe thuê.",
  "Giờ rời thực tế của chỗ đỗ chưa check-out và thời gian hoàn tất của điều chuyển đang mở chưa được xác nhận. Mô phỏng giữ phần tài nguyên đó.",
  "Chỉ số sử dụng tính trên tổng thời gian dung lượng mô hình. Chỉ số thiếu mẫu số hiển thị không xác định.",
];
