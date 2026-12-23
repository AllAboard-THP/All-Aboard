/**
 * Two rules of French typography that a browser does not know: "?" stays with
 * the word before it, and a line never ends on "à", "a" or "y".
 */
export function typeset(text: string): string {
  return text
    .replace(/ (?=[?!:;»])/g, "\u00a0")
    .replace(/« /g, "«\u00a0")
    .replace(/(?<![^\s(«])([àay]) (?=\S)/gi, "$1\u00a0");
}

/**
 * Title written by a member: same rules, plus the curved apostrophe. Not for a
 * message or a description, which may hold code that someone will copy.
 */
export function typesetTitle(title: string): string {
  return typeset(title).replace(/(?<=\p{L})'(?=\p{L})/gu, "’");
}
