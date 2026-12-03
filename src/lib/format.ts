/** 毫秒时间戳 → 本地时间字符串 */
export function formatTime(ms?: number | null): string {
  if (!ms) return "—";
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 长路径中段省略，保留开头与结尾 */
export function ellipsisPath(path: string, max = 52): string {
  if (!path) return "";
  if (path.length <= max) return path;
  const keepTail = Math.floor((max - 3) * 0.55);
  const keepHead = max - 3 - keepTail;
  return `${path.slice(0, keepHead)}…${path.slice(path.length - keepTail)}`;
}
