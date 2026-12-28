import { startTransition, useEffect, type ReactNode } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

/** The module reads the state of the document once, when it loads: import it again for each state. */
async function loadProviders(readyState: DocumentReadyState) {
  setReadyState(readyState);
  vi.resetModules();
  return (await import("@/app/providers")).Providers;
}

function setReadyState(readyState: DocumentReadyState) {
  Object.defineProperty(document, "readyState", { configurable: true, value: readyState });
  document.dispatchEvent(new Event("readystatechange"));
}

/**
 * A child sent in a later row of the RSC payload, as React receives it: a lazy
 * node around the row, a promise that carries its own status. The row lands just
 * after React asks for it, or on `land()`.
 */
function payloadRow(value: ReactNode) {
  let settle = () => {};
  const landing = new Promise<void>((resolve) => {
    settle = resolve;
  });
  const row = Object.assign(landing, { status: "pending", value });
  const land = () => {
    row.status = "fulfilled";
    settle();
  };
  const node = {
    $$typeof: Symbol.for("react.lazy"),
    _payload: row,
    _init: () => {
      if (row.status === "fulfilled") return value;
      queueMicrotask(land);
      throw row;
    },
  } as unknown as ReactNode;
  return { node, land };
}

describe("Providers during hydration", () => {
  let root: Root | undefined;

  afterEach(() => {
    root?.unmount();
    root = undefined;
    document.body.replaceChildren();
    Reflect.deleteProperty(document, "readyState");
  });

  async function hydrate(readyState: DocumentReadyState, child: ReactNode) {
    const ServerProviders = await loadProviders("complete");
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderToString(
      <ServerProviders>
        <main>
          <p>content</p>
        </main>
      </ServerProviders>,
    );
    const paragraph = container.querySelector("p");

    const Providers = await loadProviders(readyState);
    const errors: unknown[] = [];
    const hydrated = vi.fn();
    function Page() {
      useEffect(hydrated);
      return <main>{child}</main>;
    }
    // In a transition, as Next does: React may then pause and resume the render.
    startTransition(() => {
      root = hydrateRoot(
        container,
        <Providers>
          <Page />
        </Providers>,
        { onRecoverableError: (error) => errors.push(error) },
      );
    });
    const keptServerHtml = () => container.querySelector("p") === paragraph;
    return { errors, hydrated, keptServerHtml };
  }

  it("keeps the server HTML when the payload is still arriving", async () => {
    const row = payloadRow(<p>content</p>);
    const { errors, hydrated, keptServerHtml } = await hydrate("loading", row.node);

    // Time for React to hydrate if nothing holds it, then the end of the document.
    await new Promise((resolve) => setTimeout(resolve, 50));
    row.land();
    setReadyState("interactive");

    await vi.waitFor(() => expect(hydrated).toHaveBeenCalled());
    expect(errors).toEqual([]);
    expect(keptServerHtml()).toBe(true);
  });

  it("hydrates at once when the whole document is already there", async () => {
    const { errors, hydrated, keptServerHtml } = await hydrate("interactive", <p>content</p>);

    await vi.waitFor(() => expect(hydrated).toHaveBeenCalled());
    expect(errors).toEqual([]);
    expect(keptServerHtml()).toBe(true);
  });
});
