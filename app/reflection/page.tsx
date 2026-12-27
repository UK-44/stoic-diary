import { Suspense } from "react";
import { ReflectionResult } from "@/components/ai/ReflectionResult";

export const metadata = { title: "AI振り返り · Stoic Diary" };

// 回答で URL が長くなるため、サーバーでは searchParams を読まず静的なページのままにする。
export default function ReflectionPage() {
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-bold tracking-tight">AI振り返り</h1>
      <Suspense>
        <ReflectionResult />
      </Suspense>
    </div>
  );
}
