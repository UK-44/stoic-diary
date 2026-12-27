/** iPhone / iPad かどうか（ブラウザ専用）。iPadOS は Mac を名乗るため、タッチ対応かどうかも見る。 */
export function isIos(): boolean {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  );
}
