import type { ComponentType } from "./types";

/**
 * 必ずこの順で日記に並ぶ固定の項目。名前・位置は変えられず、削除もできない。
 * （画面全体の流れ: 目指す姿 → 長期目標 → 総合評価 → 座右の銘 → 習慣 → メモ → 自由に追加した項目）
 */
export const FIXED_COMPONENTS: {
  key: string;
  name: string;
  type: ComponentType;
  /** 使うのをやめた項目。書いた内容は残し、記録のある日にだけ出す。 */
  retired?: boolean;
}[] = [
  { key: "motto", name: "座右の銘", type: "FIXED_MESSAGE" },
  { key: "abstain", name: "習慣", type: "ABSTAIN" },
  { key: "shingitai", name: "心技体", type: "SHINGITAI", retired: true },
  { key: "memo", name: "メモ", type: "RICH_TEXT" },
];
export const FIXED_KEYS = FIXED_COMPONENTS.map((c) => c.key);

export function isRetired(key: string): boolean {
  return FIXED_COMPONENTS.some((c) => c.key === key && c.retired === true);
}

/** 固定の項目を先頭に決まった順・決まった名前で並べ、残りは元の並び順のまま後ろに続ける。 */
export function arrangeComponents<T extends { key: string; name: string }>(
  components: T[],
): { fixed: T[]; custom: T[] } {
  return {
    fixed: FIXED_COMPONENTS.flatMap(({ key, name }) =>
      components.filter((c) => c.key === key).map((c) => ({ ...c, name })),
    ),
    custom: components.filter((c) => !FIXED_KEYS.includes(c.key)),
  };
}
