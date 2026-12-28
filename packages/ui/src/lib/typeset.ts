/**
 * Three rules of French typography that a browser does not know: "?" stays with
 * the word before it, a line never ends on "à", "a" or "y", and the apostrophe
 * between two letters is curved.
 */
export function typeset(text: string): string {
  return text
    .replace(/ (?=[?!:;»])/g, "\u00a0")
    .replace(/« /g, "«\u00a0")
    .replace(/(?<![^\s(«])([àay]) (?=\S)/gi, "$1\u00a0")
    .replace(/(?<=\p{L})'(?=\p{L})/gu, "’");
}

/** Title or excerpt written by a member: on one line, `code` loses its marks. */
export function typesetTitle(title: string): string {
  return typeset(title.replace(/`([^`]+)`/g, "$1"));
}
