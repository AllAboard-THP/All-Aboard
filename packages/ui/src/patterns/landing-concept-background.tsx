import { cn } from "@allaboard/ui/lib/utils";

import { LandingNetworkField } from "./landing-network-field";

/**
 * Previous landing stage, kept for the Storybook screens: a node mesh on the
 * light of the current landing. The pages use `AppAbstractBackground`.
 */
export function LandingConceptBackground({ className }: { className?: string }) {
  return (
    <div
      className={cn("stage-light pointer-events-none fixed inset-0 z-0 overflow-hidden", className)}
      aria-hidden
      data-testid="landing-concept-background"
    >
      <LandingNetworkField />
      <div className="landing-network-vignette absolute inset-0" />
    </div>
  );
}
