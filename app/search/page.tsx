import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUserId } from "@/lib/auth";
import { dateToKey } from "@/lib/date";
import { previewFromValues, valueToPlainText, type ComponentValue } from "@/lib/diary/types";

export const dynamic = "force-dynamic";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; c?: string }>;
}) {
  const userId = await requireUserId();
  const { q = "", c = "" } = await searchParams;
  const keyword = q.trim().toLowerCase();
  const componentId = c.trim();

  const hasQuery = keyword !== "" || componentId !== "";

  const [components, entries] = await Promise.all([
    prisma.diaryComponent.findMany({
      where: { userId },
      orderBy: { order: "asc" },
      select: { id: true, name: true },
    }),
    hasQuery
      ? prisma.diaryEntry.findMany({
          where: {
            userId,
            ...(componentId ? { values: { some: { componentId } } } : {}),
          },
          orderBy: { date: "desc" },
          include: { values: true },
          take: 200,
        })
      : [],
  ]);

  const results = entries.filter((e) => {
    if (keyword === "") return true;
    const hay = e.values
      .map((v) => valueToPlainText(v.value as ComponentValue))
      .join(" ")
      .toLowerCase();
    return hay.includes(keyword);
  });

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-[17px]">Search</h1>

      <form method="get" className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          name="q"
          defaultValue={q}
          placeholder="キーワード"
          className="flex-1 border-b border-zinc-700 bg-transparent py-2 text-sm outline-none focus:border-zinc-500"
        />
        <select
          name="c"
          defaultValue={c}
          className="border-b border-zinc-700 bg-transparent py-2 text-sm outline-none focus:border-zinc-500"
        >
          <option value="">すべての項目</option>
          {components.map((comp) => (
            <option key={comp.id} value={comp.id}>
              {comp.name}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="border border-zinc-500 px-4 py-2 text-sm text-zinc-100 hover:border-zinc-100"
        >
          検索
        </button>
      </form>

      {!hasQuery ? (
        <p className="text-sm text-zinc-500">キーワードや項目で過去の日記を検索できます。</p>
      ) : results.length === 0 ? (
        <p className="text-sm text-zinc-500">該当する日記はありません。</p>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-800 border-y border-zinc-800">
          {results.map((e) => {
            const key = dateToKey(e.date);
            return (
              <li key={key}>
                <Link href={`/?d=${key}`} className="flex flex-col gap-1 py-4 hover:text-zinc-50">
                  <span className="text-sm">{key}</span>
                  <span className="truncate text-sm text-zinc-400">{previewFromValues(e.values)}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
