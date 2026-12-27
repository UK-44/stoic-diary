import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { StarRating } from "@/components/idea/StarRating";
import { valueToPlainText } from "@/lib/diary/types";
import type { IdeaLabel } from "@/lib/generated/prisma/enums";

export const dynamic = "force-dynamic";

const LABEL_TEXT: Record<IdeaLabel, string> = { FAMILY: "家族", WORK: "仕事", MAN: "Man" };

export default async function IdeaPage() {
  const userId = await requireUserId();
  const ideas = await prisma.idea.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[17px]">Idea</h1>

      {ideas.length === 0 ? (
        <p className="text-sm text-zinc-500">
          まだアイデアがありません。右下の ＋ から追加できます。
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-800 border-y border-zinc-800">
          {ideas.map((idea) => (
            <li key={idea.id}>
              <Link href={`/idea/${idea.id}`} className="flex flex-col gap-1 py-4 hover:text-zinc-50">
                <div className="flex items-center justify-between gap-3">
                  <span className="truncate">{idea.title}</span>
                  {idea.label && (
                    <span className="shrink-0 text-xs text-zinc-500">
                      {LABEL_TEXT[idea.label]}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <StarRating value={idea.rating} readOnly />
                  {idea.content && (
                    <span className="truncate text-xs text-zinc-500">
                      {valueToPlainText(idea.content)}
                    </span>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {/* 追加ボタン（X.com 風の浮遊ボタン） */}
      <Link
        href="/idea/new"
        aria-label="アイデアを追加"
        className="fixed bottom-20 right-5 z-20 flex h-14 w-14 items-center justify-center border border-zinc-500 bg-zinc-950 text-2xl text-zinc-100 transition-colors hover:border-zinc-100 md:bottom-8 md:right-8"
      >
        +
      </Link>
    </div>
  );
}
