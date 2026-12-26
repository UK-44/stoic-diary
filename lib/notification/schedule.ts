// 通知の時刻は日本時間（JST）で扱う。JST は夏時間が無いので固定オフセットで計算できる。
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** "HH:MM"（00:00〜23:59）かどうか */
export function isTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** now より後で、最初に JST の time（"HH:MM"）になる日時を返す。 */
export function nextOccurrence(time: string, now: Date): Date {
  const [h, m] = time.split(":").map(Number);
  const jstMidnight = Math.floor((now.getTime() + JST_OFFSET_MS) / DAY_MS) * DAY_MS - JST_OFFSET_MS;
  const today = jstMidnight + (h * 60 + m) * 60 * 1000;
  return new Date(today > now.getTime() ? today : today + DAY_MS);
}
