/**
 * Plain start of a text written in Markdown, for lists: no code block, backtick,
 * heading mark or link syntax. The full page shows the text as written.
 */
export function excerpt(text: string | null | undefined, max = 180): string {
  const source = text ?? "";
  const words = source.replace(/```[\s\S]*?(?:```|$)/g, " ");
  // Only code: better a line of it than nothing.
  const plain = (words.trim() ? words : source.replace(/```[^\n]*\n?/g, ""))
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, "")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length <= max ? plain : `${plain.slice(0, max).trimEnd()}…`;
}
