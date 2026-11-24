import type { BookingStatus, FacilityKind, FacilityReservationStatus, NotificationTopic, PaymentStatus } from "@prisma/client";
import type { PaymentReference } from "./mock-payment.js";

export interface NotificationEvent {
  userId: string;
  topic: NotificationTopic;
  eventKey: string;
  referenceId: string;
  title: string;
  summary: string;
  body: string;
  href: string;
}

const bookingMessages: Record<BookingStatus, { title: string; body: string }> = {
  CONFIRMED: {
    title: "Đã xác nhận đặt xe",
    body: "Xe đã được giữ cho lượt đặt của bạn. Xem chi tiết để biết khung giờ và Hub nhận xe.",
  },
  CANCELLED: {
    title: "Đã hủy lượt đặt xe",
    body: "Lượt đặt đã được hủy và hệ thống đã giải phóng tài nguyên giữ cho lượt này.",
  },
  ACTIVE: {
    title: "Đã nhận xe",
    body: "Hệ thống đã ghi nhận việc nhận xe. Bạn có thể xem giờ nhận thực tế và thời hạn trả xe trong chi tiết lượt thuê.",
  },
  COMPLETED: {
    title: "Đã hoàn tất trả xe",
    body: "Hệ thống đã ghi nhận việc trả xe. Xem chi tiết lượt thuê để biết Hub trả và thời điểm hoàn thành.",
  },
};

export function bookingNotification({ id, userId, status, vehicle, pickupHub, returnHub }: {
  id: string;
  userId: string;
  status: BookingStatus;
  vehicle: { code: string };
  pickupHub: { name: string };
  returnHub: { name: string };
}): NotificationEvent {
  const { title, body } = bookingMessages[status];
  const hub = status === "COMPLETED" ? returnHub : pickupHub;
  return {
    userId,
    topic: "BOOKING",
    eventKey: `booking:${id}:${status}`,
    referenceId: id,
    title,
    summary: `Xe ${vehicle.code} · ${hub.name}`,
    body,
    href: `/user/bookings/${encodeURIComponent(id)}`,
  };
}

export function bookingExtensionNotification(booking: Parameters<typeof bookingNotification>[0] & { endsAt: Date }): NotificationEvent {
  return {
    ...bookingNotification(booking),
    eventKey: `booking:${booking.id}:EXTENDED:${booking.endsAt.toISOString()}`,
    title: "Đã gia hạn lượt thuê",
    body: "Thời hạn trả xe đã được cập nhật. Mở chi tiết lượt thuê để xem giờ trả mới.",
  };
}

const facilityMessages: Record<FacilityKind, Partial<Record<FacilityReservationStatus, { title: string; body: string }>>> = {
  PARKING: {
    CONFIRMED: {
      title: "Đã xác nhận chỗ đỗ",
      body: "Chỗ đỗ đã được giữ. Mở chi tiết để xem giờ đến và hạn check-in.",
    },
    COMPLETED: {
      title: "Đã kết thúc lượt đỗ",
      body: "Hệ thống đã ghi nhận check-out. Chi tiết lượt đỗ hiển thị thời điểm xe rời chỗ.",
    },
  },
  CHARGING: {
    CONFIRMED: {
      title: "Đã xác nhận lịch sạc",
      body: "Bộ sạc và chỗ đỗ liên kết đã được giữ trong khung giờ đặt lịch.",
    },
    CANCELLED: {
      title: "Đã hủy lịch sạc",
      body: "Lịch sạc đã được hủy và các tài nguyên giữ cho lịch này đã được giải phóng.",
    },
  },
};

export function facilityNotification({ id, userId, kind, status, hub, parkingBay, charger }: {
  id: string;
  userId: string;
  kind: FacilityKind;
  status: FacilityReservationStatus;
  hub: { name: string };
  parkingBay: { code: string };
  charger: { code: string } | null;
}): NotificationEvent | undefined {
  const message = facilityMessages[kind][status];
  if (!message) return undefined;
  const resource = charger ? `Bộ sạc ${charger.code}` : `Chỗ đỗ ${parkingBay.code}`;
  return {
    userId,
    topic: kind,
    eventKey: `facility:${id}:${status}`,
    referenceId: id,
    title: message.title,
    summary: `${hub.name} · ${resource}`,
    body: message.body,
    href: `/user/${kind.toLowerCase()}/reservations/${encodeURIComponent(id)}`,
  };
}

const paymentMessages: Record<PaymentStatus, { title: string; body: string }> = {
  PENDING: {
    title: "Giao dịch mô phỏng chờ xác nhận",
    body: "Giao dịch đã được khởi tạo. Mở khoản thu để xem thông tin và xác nhận kết quả mô phỏng.",
  },
  PAID: {
    title: "Thanh toán mô phỏng thành công",
    body: "Kết quả thành công đã được ghi vào lịch sử thanh toán mô phỏng.",
  },
  FAILED: {
    title: "Thanh toán mô phỏng thất bại",
    body: "Hệ thống đã ghi nhận lần thử thất bại. Mở khoản thu để xem trạng thái và thử lại nếu còn hiệu lực.",
  },
  CANCELLED: {
    title: "Đã hủy giao dịch mô phỏng",
    body: "Giao dịch mô phỏng đã được hủy. Bạn có thể xem kết quả trong lịch sử thanh toán.",
  },
};

const paymentServiceNames: Record<PaymentReference["service"], string> = {
  PARKING: "Đỗ xe",
  CHARGING: "Sạc xe",
  RENTAL: "Thuê xe",
};

export function paymentNotification(
  userId: string,
  reference: PaymentReference,
  { id, status }: { id: string; status: PaymentStatus },
): NotificationEvent {
  const { title, body } = paymentMessages[status];
  return {
    userId,
    topic: "PAYMENT",
    eventKey: `payment:${id}:${status}`,
    referenceId: id,
    title,
    summary: `${paymentServiceNames[reference.service]} · Khoản thu demo`,
    body,
    href: `/user/payments/${reference.service.toLowerCase()}/${encodeURIComponent(reference.referenceId)}`,
  };
}
