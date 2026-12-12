// 文本截断工具
//
// 直接 str.slice(0, n) 会把 emoji 这类代理对切成半个字符，
// 拼进 JSON 时产生非法的 \uD83C 单独代理，服务端解析直接报
// "unexpected end of hex escape"（实测踩到）。按码点截断就没这问题。

export function clip(text: unknown, n: number): string {
  const s = String(text ?? '');
  const chars = Array.from(s);
  return chars.length <= n ? s : chars.slice(0, n).join('');
}
