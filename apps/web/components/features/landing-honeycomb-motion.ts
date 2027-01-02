// Mesh time follows a slow breathing rhythm. Interactions and the one-shot
// sail drawing use wall time so that a quiet passage never delays a response.
export function createRibbonMotion() {
  let clock = 0;
  let cameraTop = 0;
  let cameraSpeed = 0;
  let previousOffset = 0;
  let twist = 0;
  let velocity = 0;
  let arrival: number | undefined;

  return (dt: number, offset: number, height: number, focus: number, showMark: boolean) => {
    const delta = offset - previousOffset;
    previousOffset = offset;
    clock += dt;
    const wave = 0.5 + 0.5 * Math.cos((clock - 1.4) * Math.PI / 5.7);
    const pace = 0.095 + 1.12 * (1 - (1 - wave) ** 2);
    const elapsed = dt * pace * (1 - 0.45 * focus);

    // Critically damped torsion. Bound both fast wheel impulses and jumps
    // to anchors, with zero kick on first paint or after a suspended frame.
    if (!dt) {
      twist = velocity = 0;
    } else {
      const target = 0.42 * Math.tanh(delta / (height * dt * 1.3));
      const decay = Math.exp(-10 * dt);
      const slope = velocity + 10 * (twist - target);
      twist = target + (twist - target + slope * dt) * decay;
      velocity = (velocity - 10 * slope * dt) * decay;
    }
    if (showMark && arrival === undefined) arrival = 0;
    if (arrival !== undefined) arrival = Math.min(7, arrival + dt);
    // A separate critically damped carriage never delays document scrolling.
    // Snap to large anchor jumps and clear all momentum for reduced motion.
    if (!dt || Math.abs(offset - cameraTop) > height * 0.45) {
      cameraTop = offset;
      cameraSpeed = 0;
    } else {
      const rate = 19;
      const decay = Math.exp(-rate * dt);
      const slope = cameraSpeed + rate * (cameraTop - offset);
      cameraTop = offset + (cameraTop - offset + slope * dt) * decay;
      cameraSpeed = (cameraSpeed - rate * slope * dt) * decay;
      if (Math.abs(cameraTop - offset) < 0.01 && Math.abs(cameraSpeed) < 0.1) cameraTop = offset;
    }
    return { elapsed, twist, arrival, cameraTop, clock };
  };
}
