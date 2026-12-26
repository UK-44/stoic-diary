import { cache } from "react";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { createClient } from "@/lib/supabase/server";
import { ensureUserDefaults } from "@/lib/diary/defaults";

/**
 * セッション（JWT）だけから分かるログイン情報。DB もネットワークも使わないので速い。
 *
 * トークン更新は proxy.ts に任せ、ここでも getClaims()（ローカル JWT 検証・
 * ネットワーク往復なし）で sub/email を読む。
 * 同一リクエスト内の重複呼び出しは cache で 1 回にまとめる。
 */
const getSession = cache(async function getSession() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  return {
    id: claims.sub,
    email: (claims.email as string | undefined) ?? "",
    name: (claims.user_metadata?.name as string | undefined) ?? null,
  };
});

/** ログイン中のユーザー ID（未ログインなら null）。User 行が要らないならこちらを使う。 */
export async function getCurrentUserId(): Promise<string | null> {
  return (await getSession())?.id ?? null;
}

/**
 * ユーザー ID だけの認証必須ヘルパ。DB を待たないので、ページのクエリを
 * User 行の取得と並列に始められる。未ログインなら /login へリダイレクト。
 */
export async function requireUserId(): Promise<string> {
  const id = await getCurrentUserId();
  if (!id) redirect("/login");
  return id;
}

/** 現在ログイン中のオーナーユーザー（User 行）を返す（未ログインなら null）。 */
export const getCurrentUser = cache(async function getCurrentUser() {
  const session = await getSession();
  if (!session) return null;
  const { id, email, name } = session;

  const existing = await prisma.user.findUnique({ where: { id } });
  if (existing) {
    if (email && existing.email !== email) {
      await prisma.user.update({ where: { id }, data: { email } });
    }
    return existing;
  }

  // 新規ユーザーのみ作成し、既定の日記構成をブートストラップする。
  const created = await prisma.user.create({
    data: { id, email, name },
  });
  await ensureUserDefaults(created.id);
  return created;
});

/** 認証必須のヘルパ。未ログインなら /login へリダイレクト（多層防御）。 */
export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}
