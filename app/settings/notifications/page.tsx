import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { MISSED_DAY_LABEL } from "@/lib/notification/missed-day";
import { getVapidPublicKey } from "@/lib/notification/push";
import { NotificationList } from "@/components/settings/NotificationList";
import { PushToggle } from "@/components/settings/PushToggle";

export const dynamic = "force-dynamic";

export default async function NotificationSettingsPage() {
  const userId = await requireUserId();
  const notifications = await prisma.notification.findMany({
    where: { userId },
    orderBy: [{ time: "asc" }, { createdAt: "asc" }],
    select: { id: true, kind: true, message: true, time: true, enabled: true },
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/settings" className="text-xs text-zinc-500 hover:text-zinc-300">
          ← Settings
        </Link>
        <h1 className="text-xl">通知</h1>
        <p className="text-xs text-zinc-500">
          好きな文言を、毎日決まった時刻（日本時間）に届けます。
        </p>
      </div>
      <PushToggle publicKey={getVapidPublicKey()} />
      <NotificationList
        notifications={notifications.map((n) =>
          n.kind === "MISSED_DAY" ? { ...n, message: MISSED_DAY_LABEL } : n,
        )}
      />
    </div>
  );
}
