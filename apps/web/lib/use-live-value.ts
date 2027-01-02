"use client";

import { useEffect, useState } from "react";

import { subscribeInboxChannel } from "@/lib/inbox-channel";

/**
 * A server-rendered value, loaded again each time the inbox channel reports a
 * change. `load` returns null when it has nothing newer (failed request).
 */
export function useLiveValue<T>(
  initial: T,
  load: () => Promise<T | null>,
  enabled = true,
): T {
  const [value, setValue] = useState(initial);

  useEffect(() => setValue(initial), [initial]);

  useEffect(() => {
    if (!enabled) return;
    let latest = 0;
    const unsubscribe = subscribeInboxChannel(() => {
      const id = ++latest;
      load()
        .then((next) => {
          if (id === latest && next !== null) setValue(next);
        })
        .catch(() => {
          /* the next event or reconnection tries again */
        });
    });
    return () => {
      latest = -1;
      unsubscribe();
    };
  }, [load, enabled]);

  return value;
}
