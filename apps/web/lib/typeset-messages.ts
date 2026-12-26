import { typeset } from "@allaboard/ui/lib/typeset";

/** The texts of the interface get their typography once, when they are loaded. */
export function typesetMessages<T>(messages: T): T {
  if (typeof messages === "string") return typeset(messages) as T;
  if (Array.isArray(messages)) return messages.map((item) => typesetMessages(item)) as T;
  if (messages && typeof messages === "object") {
    return Object.fromEntries(
      Object.entries(messages).map(([key, value]) => [key, typesetMessages(value)]),
    ) as T;
  }
  return messages;
}
