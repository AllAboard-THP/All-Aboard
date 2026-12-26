"use client";

import { use } from "react";

/** Settles when the browser has read the whole document. Null when it already has, and on the server. */
const wholeDocument =
  typeof document !== "undefined" && document.readyState === "loading"
    ? new Promise<void>((resolve) => {
        document.addEventListener("readystatechange", () => resolve(), { once: true });
      })
    : null;

/**
 * Holds hydration until the whole document has arrived.
 *
 * The end of the HTML carries the RSC payload, row by row. When a row lands just
 * as React hydrates the element waiting for it, the React bundled with Next 15.5
 * retries that element from the wrong DOM node: error #418, the server HTML is
 * thrown away and the page flashes. Fixed by
 * https://github.com/react/react/pull/35494, which Next bundles since 16.2:
 * remove this hook and its test with that upgrade.
 *
 * No Suspense boundary here, on purpose: the server would send the shell, and a
 * 200, before it knows that the page redirects or does not exist.
 *
 * Beware of `loading.tsx` and slow Suspense sections: the whole page would stay
 * inert until their last byte.
 */
export function useWholeDocument(): void {
  if (wholeDocument) use(wholeDocument);
}
