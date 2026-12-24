import { cn } from "@allaboard/ui/lib/utils";

import phoneRibbon from "../assets/honeycomb-ribbon-phone.svg";
import ribbonStill from "../assets/honeycomb-ribbon.svg";

/** Next returns `{ src }`, Vite a URL. */
function background(asset: string | { src: string }) {
  return { backgroundImage: `url("${typeof asset === "string" ? asset : asset.src}")` };
}

/**
 * Stage of every page behind the header: the light and the grain of the landing,
 * and a still of its honeycomb ribbon on the right. No script, no animation.
 * The sign-in and sign-up pages draw the ribbon itself instead (`ribbon={false}`).
 */
export function AppAbstractBackground({
  className,
  ribbon = true,
}: {
  className?: string;
  ribbon?: boolean;
}) {
  return (
    <>
      <div
        className={cn("pointer-events-none fixed inset-0 z-0 overflow-hidden", className)}
        aria-hidden
      >
        <div className="stage-light absolute inset-0" />
        {ribbon ? (
          <div className="stage-ribbon absolute inset-0" style={background(ribbonStill)} />
        ) : null}
        <div className="stage-grain absolute inset-0" />
      </div>
      {/* On a phone and above a dense page: the narrow ribbon of the opening, which scrolls away with the title. */}
      {ribbon ? <div className="stage-ribbon-edge" style={background(phoneRibbon)} aria-hidden /> : null}
    </>
  );
}
