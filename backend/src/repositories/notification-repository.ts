import type { NotificationTopic, Prisma, PrismaClient } from "@prisma/client";
import type { NotificationEvent } from "../domain/notification-events.js";

const notificationFields = {
  id: true,
  topic: true,
  referenceId: true,
  title: true,
  summary: true,
  body: true,
  href: true,
  createdAt: true,
} satisfies Prisma.NotificationSelect;

export async function recordNotification(database: Prisma.TransactionClient, event: NotificationEvent): Promise<void> {
  const { userId, eventKey } = event;
  await database.notification.upsert({
    where: { userId_eventKey: { userId, eventKey } },
    create: event,
    update: {},
    select: { id: true },
  });
}

export function createNotificationRepository(prisma: PrismaClient) {
  return {
    list(userId: string, topic?: NotificationTopic) {
      return prisma.notification.findMany({
        where: { userId, topic },
        select: notificationFields,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
    },
    findOwned(userId: string, id: string) {
      return prisma.notification.findUnique({ where: { id, userId }, select: notificationFields });
    },
  };
}

export type NotificationRepository = ReturnType<typeof createNotificationRepository>;
