import type { HubKind } from "@prisma/client";

type HubFixture = {
  site: string;
  slug: string;
  prefix: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  kind: HubKind;
  fleetSize: number;
  previousCoordinates?: readonly [number, number];
};

// Source links and the placement of proposed pickup points are documented in docs/architecture/vnu-hub-locations.md.
export const hubs: readonly HubFixture[] = [
  { site: "H01", slug: "dai-hoc-bach-khoa", prefix: "HCMUT", name: "Đại học Bách khoa", address: "Cơ sở 2, Khu đô thị ĐHQG-HCM",
    latitude: 10.87974, longitude: 106.80619, kind: "UNIVERSITY", fleetSize: 12, previousCoordinates: [10.8809, 106.8062] },
  { site: "H02", slug: "dai-hoc-khoa-hoc-tu-nhien", prefix: "HCMUS", name: "Đại học Khoa học Tự nhiên", address: "Cơ sở Linh Trung, Khu đô thị ĐHQG-HCM",
    latitude: 10.875322, longitude: 106.797505, kind: "UNIVERSITY", fleetSize: 11, previousCoordinates: [10.8755, 106.7989] },
  { site: "H03", slug: "dai-hoc-khoa-hoc-xa-hoi-va-nhan-van", prefix: "USSH", name: "Đại học Khoa học Xã hội và Nhân văn", address: "Cơ sở Linh Xuân, Khu đô thị ĐHQG-HCM",
    latitude: 10.87025, longitude: 106.80096, kind: "UNIVERSITY", fleetSize: 10 },
  { site: "H04", slug: "dai-hoc-cong-nghe-thong-tin", prefix: "UIT", name: "Đại học Công nghệ Thông tin", address: "Khu đô thị ĐHQG-HCM",
    latitude: 10.86999, longitude: 106.80343, kind: "UNIVERSITY", fleetSize: 11, previousCoordinates: [10.8701, 106.8030] },
  { site: "H05", slug: "dai-hoc-quoc-te", prefix: "IU", name: "Đại học Quốc tế", address: "Cổng ra đường Lê Quý Đôn, Khu đô thị ĐHQG-HCM",
    latitude: 10.8771098, longitude: 106.8028659, kind: "UNIVERSITY", fleetSize: 12 },
  { site: "H06", slug: "dai-hoc-kinh-te-luat", prefix: "UEL", name: "Đại học Kinh tế – Luật", address: "Cơ sở Quốc lộ 1A, Khu đô thị ĐHQG-HCM",
    latitude: 10.87120, longitude: 106.77844, kind: "UNIVERSITY", fleetSize: 10 },
  { site: "H07", slug: "dai-hoc-khoa-hoc-suc-khoe", prefix: "UHS", name: "Đại học Khoa học Sức khỏe", address: "Khu Khoa Y, đường Hải Thượng Lãn Ông, Khu đô thị ĐHQG-HCM",
    latitude: 10.88504, longitude: 106.79737, kind: "UNIVERSITY", fleetSize: 10 },
  { site: "H08", slug: "ky-tuc-xa-khu-a", prefix: "KTXA", name: "Ký túc xá Khu A", address: "Điểm đón khách Khu A, Khu đô thị ĐHQG-HCM",
    latitude: 10.87483, longitude: 106.80779, kind: "DORMITORY", fleetSize: 14 },
  { site: "H09", slug: "ky-tuc-xa-khu-b", prefix: "KTXB", name: "Ký túc xá Khu B", address: "Bến xe buýt Khu B, Khu đô thị ĐHQG-HCM",
    latitude: 10.8841870, longitude: 106.7787300, kind: "DORMITORY", fleetSize: 15 },
  { site: "H10", slug: "metro-dhqg", prefix: "METRO", name: "Ga Metro ĐHQG", address: "Điểm đón khách Ga Đại học Quốc gia, tuyến Metro 1",
    latitude: 10.8661895, longitude: 106.8004695, kind: "METRO", fleetSize: 14, previousCoordinates: [10.8669, 106.8047] },
];
