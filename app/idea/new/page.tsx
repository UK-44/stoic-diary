import Link from "next/link";
import { IdeaForm } from "@/components/idea/IdeaForm";

// ユーザーのデータを含まないので静的に配信する（未ログインは proxy.ts が /login へ送る）。
export default function NewIdeaPage() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <Link href="/idea" className="text-xs text-zinc-500 hover:text-zinc-300">
          ← Idea
        </Link>
        <h1 className="text-xl font-bold tracking-tight">アイデアを追加</h1>
      </div>
      <IdeaForm />
    </div>
  );
}
