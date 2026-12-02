import "server-only";
import { prisma } from "@/lib/db";

export async function notify(userIds: string[], data: { title: string; body?: string; link?: string }) {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return;
  await prisma.notification.createMany({
    data: unique.map((userId) => ({ userId, title: data.title, body: data.body ?? null, link: data.link ?? null })),
  });
}

export async function unreadNotificationCount(userId: string): Promise<number> {
  return prisma.notification.count({ where: { userId, readAt: null } });
}
