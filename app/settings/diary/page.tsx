import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import {
  ComponentManager,
  type ComponentRow,
} from "@/components/settings/ComponentManager";
import type {
  AbstainConfig,
  FixedMessageConfig,
  HabitConfig,
  LabeledTextConfig,
  RichTextConfig,
} from "@/lib/diary/types";

export const dynamic = "force-dynamic";

export default async function DiarySettingsPage() {
  const userId = await requireUserId();
  const components = await prisma.diaryComponent.findMany({
    where: { userId },
    orderBy: { order: "asc" },
  });

  const rows: ComponentRow[] = components.map((c) => {
    const config = (c.config ?? {}) as RichTextConfig &
      LabeledTextConfig &
      FixedMessageConfig &
      HabitConfig &
      AbstainConfig;
    return {
      id: c.id,
      key: c.key,
      name: c.name,
      type: c.type,
      placeholder: config.placeholder ?? "",
      groups: config.groups ?? [],
      message: config.message ?? "",
      habits: config.habits ?? [],
      items: config.items ?? [],
    };
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/settings" className="text-xs text-zinc-500 hover:text-zinc-300">
          ← Settings
        </Link>
        <h1 className="text-[17px]">日記の構成</h1>
        <p className="text-xs text-zinc-500">
          日記の基本の流れは固定です。その下に、好きな項目を追加して並べられます。
        </p>
      </div>
      <ComponentManager components={rows} />
    </div>
  );
}
