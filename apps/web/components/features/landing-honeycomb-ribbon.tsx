"use client";

import { useEffect, useRef } from "react";

import {
  type GlassFace,
  cameraAt,
  createHoneycombRibbon,
  exciteWire,
  type Interaction,
  type RibbonFrame,
  honeycombFrame,
  paintHoneycombRibbon,
  stepRibbonTension,
} from "./landing-honeycomb-geometry";
import { createFocusPull, paintDepth, paintGlass, paintReply, type ReplyPulse } from "./landing-honeycomb-glass";
import { createRibbonMotion } from "./landing-honeycomb-motion";
import { createReflection } from "./landing-honeycomb-reflection";
import { planFades, sectionFrame } from "./landing-section-fades";
import type { createWireRenderer } from "./landing-honeycomb-webgl";

export function LandingHoneycombRibbon({ className, replying }: { className: string; replying: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const reply = useRef<ReplyPulse | null>(null);

  useEffect(() => {
    reply.current = replying ? { start: performance.now() } : null;
  }, [replying]);

  useEffect(() => {
    const layer = ref.current;
    const stage = layer?.parentElement;
    if (!layer || !stage) return;
    const [bounce, underlay, surface] = layer.querySelectorAll("canvas");
    const reflection = createReflection(bounce);
    const context = underlay.getContext("2d");
    const stops = Array.from(stage.querySelectorAll<HTMLElement>("[data-ribbon-stop]"));
    const chapters = Array.from(stage.querySelectorAll<HTMLElement>("section[data-reveal]"));
    const cueStarts = chapters.map(() => Infinity);
    const [hero, first, second, end] = stops;
    if (!context || !hero || !first || !second || !end) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let renderer: ReturnType<typeof createWireRenderer> | undefined;
    let ribbon: ReturnType<typeof createHoneycombRibbon>;
    let width = 0;
    let height = 0;
    let stageHeight = 0;
    let endTop = 0;
    let markX = 0;
    let markY = 0;
    const tick = createRibbonMotion();
    const pullFocus = createFocusPull();
    const card = stage.querySelector<HTMLElement>("[data-ribbon-destination]");
    let time = 0;
    let frame = 0;
    let last = 0;
    let lastFocus = -1;
    const panels = [hero, ...chapters, end];
    const slots = panels.map(panel => panel.parentElement!);
    const footer = stage.closest("main")?.parentElement?.querySelector("footer");
    let stopsForReading: ReturnType<typeof planFades> = [];
    let lastPosition = NaN;
    let bounds: { left: number; right: number }[] = [];
    let endOpacity = 0;
    const visibility = chapters.map(() => 0);

    function resetPanels() {
      panels.forEach((panel, i) => {
        const slot = slots[i];
        slot.removeAttribute("data-pinned");
        slot.style.removeProperty("--slot-height");
        slot.style.removeProperty("--panel-top");
        slot.style.removeProperty("--panel-left");
        slot.style.removeProperty("--panel-width");
        slot.style.removeProperty("--panel-scale");
        if (motion.matches || disposed) panel.removeAttribute("data-honey");
        panel.style.removeProperty("opacity");
        panel.style.removeProperty("pointer-events");
        if (panel.hasAttribute("data-split")) {
          panel.removeAttribute("data-split");
          panel.style.removeProperty("--backdrop-opacity");
          for (const child of Array.from(panel.children)) {
            if (!(child instanceof HTMLElement)) continue;
            child.style.removeProperty("opacity");
            child.style.removeProperty("pointer-events");
          }
        }
      });
      layer?.style.removeProperty("mask-image");
      lastPosition = NaN;
      endOpacity = 0;
    }

    // Reserve the original layout for the camera, then pin each panel once.
    // The browser can scroll independently of the WebGL frame rate.
    function pinPanels(rects: DOMRect[], header: number, viewport: number) {
      panels.forEach((panel, i) => {
        const slot = slots[i];
        const rect = rects[i];
        slot.style.setProperty("--slot-height", rect.height + "px");
        slot.style.setProperty("--panel-left", rect.left + "px");
        slot.style.setProperty("--panel-width", rect.width + "px");
        slot.setAttribute("data-pinned", "");
        panel.toggleAttribute("data-split", !!stopsForReading[i].split);
      });

      const sizes = panels.map(panel => panel.getBoundingClientRect().height);
      const footerHeight = footer?.getBoundingClientRect().height ?? 0;
      const endContent = end.firstElementChild?.getBoundingClientRect();
      const endBottom = endContent ? endContent.bottom - end.getBoundingClientRect().top : sizes.at(-1)!;
      panels.forEach((panel, i) => {
        const chapter = panel !== hero && panel !== end;
        const inset = chapter ? header + 16 : header;
        const bottom = panel === end ? footerHeight + 16 : chapter ? 24 : 0;
        const room = Math.max(1, viewport - inset - bottom);
        const scale = Math.min(1, room / (panel === end ? endBottom : sizes[i]));
        const top = chapter ? inset + (room - sizes[i] * scale) / 2 : inset;
        slots[i].style.setProperty("--panel-top", Math.round(top) + "px");
        slots[i].style.setProperty("--panel-scale", String(scale));
      });
    }

    function present(position: number) {
      if (lastPosition === position) return;
      lastPosition = position;
      let mask = "";
      panels.forEach((panel, i) => {
        const stop = stopsForReading[i];
        const { opacity, copy, example } = sectionFrame(stop, position);
        panel.style.opacity = opacity.toFixed(4);
        // Follow the title on split screens. Rearm only after it has faded
        // out so a small scroll reversal cannot restart the reflection.
        if (panel !== end) {
          const titleOpacity = opacity * copy;
          if (titleOpacity >= 0.24) panel.toggleAttribute("data-honey", true);
          else if (titleOpacity < 0.06) panel.removeAttribute("data-honey");
        }
        if (stop.split) {
          if (ribbon.compact) panel.style.setProperty("--backdrop-opacity", String(Math.max(copy, example)));
          [copy, example].forEach((alpha, index) => {
            const child = panel.children[index] as HTMLElement;
            child.style.opacity = alpha.toFixed(4);
            child.style.pointerEvents = alpha < 0.35 ? "none" : "";
          });
        }
        panel.style.pointerEvents = opacity < 0.35 ? "none" : "";
        // Desktop shades the text column. On phones the panel itself
        // carries a soft backdrop that fades with its contents.
        if (!ribbon.compact && opacity > 0 && panel !== end && panel !== hero) {
          const right = first.contains(panel);
          const margin = right ? bounds[i].left : width - bounds[i].right;
          const fade = Math.min(110, margin * 0.43);
          const shade = (1 - 0.95 * Math.min(1, opacity * 3.2)).toFixed(3);
          mask = "linear-gradient(to " + (right ? "right" : "left") + ", black "
            + (margin - fade) + "px, rgb(0 0 0 / " + shade + ") " + margin + "px)";
        }
        if (panel === end) {
          endOpacity = opacity;
        } else if (i > 0) visibility[i - 1] = opacity;
      });
      if (layer) layer.style.maskImage = mask;
    }

    // Keep links and the discussion controls in the native tab order. Bring
    // an offstage chapter into its reading interval when tabbing into it.
    function onFocus(event: FocusEvent) {
      if (motion.matches || !(event.target instanceof HTMLElement)) return;
      const target = event.target;
      const index = panels.findIndex(panel => panel.contains(target));
      const stop = stopsForReading[index];
      if (!stop || !stage || !target.matches(":focus-visible")) return;
      const top = stage.getBoundingClientRect().top;
      const current = sectionFrame(stop, -top);
      const example = stop.split && panels[index].lastElementChild?.contains(target);
      if (current.opacity < 0.9 || (example ? current.example : current.copy) < 0.9) {
        const destination = stop.split ? stop.split[example ? 2 : 0] : stop.start;
        window.scrollBy({ top: top + destination, behavior: "instant" });
        requestPaint();
      }
    }
    let visible = true;
    let disposed = false;
    let target: { x: number; y: number } | undefined;
    let interaction: Interaction | undefined;

    function trackPointer(event: PointerEvent) {
      if (event.pointerType === "mouse" && !motion.matches) {
        target = { x: event.clientX, y: event.clientY };
      }
    }

    function releasePointer() {
      target = undefined;
    }

    function followPointer(left: number, top: number, dt: number) {
      if (motion.matches) {
        target = undefined;
        interaction = undefined;
        return;
      }
      if (target) {
        const x = target.x - left;
        const y = target.y - top;
        interaction ??= { x, y, strength: 0 };
        const ease = 1 - Math.exp(-dt * 13);
        interaction.x += (x - interaction.x) * ease;
        interaction.y += (y - interaction.y) * ease;
        interaction.strength += (1 - interaction.strength) * ease;
      } else if (interaction) {
        interaction.strength *= Math.exp(-dt * 6);
        if (interaction.strength < 0.001 && !interaction.ripple) interaction = undefined;
      }
      if (interaction?.ripple && time - interaction.ripple.start > 1.8) {
        interaction.ripple = undefined;
      }
    }

    function requestPaint() {
      if (visible && !disposed && !frame) frame = requestAnimationFrame(paint);
    }

    const paint = (now: number) => {
      frame = 0;
      if (!width || !height || !ribbon) return;

      const box = stage.getBoundingClientRect();
      const offset = Math.max(0, Math.min(stageHeight - height, -box.top));
      const arrivalHeight = Math.min(height, stageHeight - endTop);
      const focus = Math.max(0, Math.min(1, (offset + height - endTop) / arrivalHeight));
      const dt = motion.matches || !last ? 0 : Math.min((now - last) / 1000, 0.08);
      if (!motion.matches) present(Math.min(-box.top, stageHeight - height));
      const sailY = markY - offset - (motion.matches ? 0 : box.top);
      const showMark = (motion.matches || endOpacity > 0.25) && sailY < height - 50;
      const { elapsed: step, twist, arrival, cameraTop, clock } = tick(dt, offset, height, focus, showMark);
      const scene: RibbonFrame = {
        top: offset, height, time, focus, cameraTop, cueStarts, parallax: motion.matches ? 0 : 0.13,
        scrollTwist: twist,
        arrival: showMark && arrival !== undefined
          ? { x: markX, y: sailY, elapsed: motion.matches ? 2.6 : arrival }
          : undefined,
      };
      const lens = cameraAt(ribbon, scene);
      // Pause the lattice near the apex, keeping the studio lights alive.
      const elapsed = step * (1 - 0.84 * lens.hold);
      time += elapsed;
      scene.time = time;
      stepRibbonTension(ribbon, time, elapsed);
      followPointer(box.left, box.top + offset, dt);
      last = motion.matches ? 0 : now;
      layer.style.transform = "translateY(" + offset + "px)";
      if (lastFocus !== focus) {
        end.style.setProperty("--focus", focus.toFixed(3));
        lastFocus = focus;
      }
      if (focus > 0) {
        const light = motion.matches || arrival === undefined ? 0 : Math.exp(-(((arrival - 3.28) / 0.8) ** 2));
        end.style.setProperty("--arrival-light", light.toFixed(3));
      }
      // Light each chapter's cell as its copy becomes legible in either direction.
      visibility.forEach((opacity, index) => {
        if (motion.matches || opacity < 0.12) cueStarts[index] = Infinity;
        else if (opacity > 0.55 && cueStarts[index] === Infinity) cueStarts[index] = time;
      });
      const faces: GlassFace[] = [];
      scene.pointer = interaction;
      const wires = honeycombFrame(ribbon, scene, faces, lens);
      if (target && interaction && !interaction.ripple) exciteWire(wires, interaction, time);

      pullFocus(wires, lens, width, height, dt);
      reflection?.draw(wires, lens.hold);
      context.clearRect(0, 0, width, height);
      paintDepth(context, lens, width, height, clock);
      paintGlass(context, faces);
      if (card && reply.current) {
        const age = Math.max(0, (now - reply.current.start) / 1000);
        if (motion.matches || age > 1.6) reply.current = null;
        else {
          const rect = card.getBoundingClientRect();
          const destination = { x: rect.left - box.left, y: rect.top - box.top - offset + rect.height * 0.45 };
          paintReply(context, reply.current, age, wires, destination, offset);
        }
      }
      if (renderer) renderer.draw(wires, clock, lens.macro);
      else paintHoneycombRibbon(context, wires, width);
      surface.hidden = !renderer;
      if (!motion.matches) requestPaint();
    };

    const measure = () => {
      // Measure the resting layout, including when a viewport resizes mid-shot.
      resetPanels();
      const stageBox = stage.getBoundingClientRect();
      width = stage.clientWidth;
      height = layer.clientHeight;
      stageHeight = stageBox.height;
      if (!width || !height) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2, 2560 / width, 8192 / height);
      reflection?.resize(width, height);
      renderer?.resize(width, height, ratio);
      underlay.width = Math.round(width * ratio);
      underlay.height = Math.round(height * ratio);
      context.setTransform(underlay.width / width, 0, 0, underlay.height / height, 0, 0);
      const span = (element: HTMLElement) => {
        const rect = element.getBoundingClientRect();
        return { top: rect.top - stageBox.top, bottom: rect.bottom - stageBox.top };
      };
      const rects = panels.map(panel => panel.getBoundingClientRect());
      bounds = rects.map(rect => {
        return { left: rect.left - stageBox.left, right: rect.right - stageBox.left };
      });
      const endSpan = span(end);
      const chapterSpans = chapters.map(span);
      const heroSpan = span(hero);
      const header = stageBox.top + window.scrollY;
      const viewport = Math.min(height, window.innerHeight);
      stopsForReading = planFades(heroSpan, chapterSpans, endSpan, height, header, viewport);
      endTop = endSpan.top;
      if (!motion.matches) pinPanels(rects, header, viewport);
      const copy = end.firstElementChild?.getBoundingClientRect() ?? end.getBoundingClientRect();
      markX = copy.left - stageBox.left + copy.width / 2;
      const sailGap = !motion.matches && viewport <= 500 ? 48 : width <= 720 ? 65 : 81;
      markY = copy.top - (motion.matches ? stageBox.top : 0) - sailGap;
      ribbon = createHoneycombRibbon(
        width, heroSpan, span(first), span(second), endSpan, chapterSpans,
      );
      // ResizeObserver runs before paint. Restore the current fade immediately
      // so a reflow (e.g. toggling the reply) never flashes the other panels.
      if (!motion.matches) present(Math.min(-stageBox.top, stageHeight - height));
      requestPaint();
    };

    const resize = new ResizeObserver(measure);
    for (const element of [stage, layer, ...stops, ...chapters]) resize.observe(element);
    if (footer) resize.observe(footer);
    for (const panel of panels) {
      for (const child of Array.from(panel.children)) resize.observe(child);
    }
    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) requestPaint();
      else {
        cancelAnimationFrame(frame);
        frame = 0;
        last = 0;
      }
    });
    intersection.observe(stage);

    stage.addEventListener("focusin", onFocus);

    const useFallback = () => {
      if (disposed) return;
      renderer?.dispose();
      renderer = undefined;
      measure();
    };
    surface.addEventListener("webglcontextlost", useFallback);
    window.addEventListener("pointermove", trackPointer, { passive: true });
    document.documentElement.addEventListener("pointerleave", releasePointer);
    window.addEventListener("blur", releasePointer);
    window.addEventListener("scroll", requestPaint, { passive: true });
    motion.addEventListener("change", measure);
    measure();

    if (window.WebGL2RenderingContext) {
      void import("./landing-honeycomb-webgl").then(({ createWireRenderer }) => {
        if (disposed) return;
        const gl = surface.getContext("webgl2", { alpha: true, depth: true });
        if (!gl) return;
        renderer = createWireRenderer(surface, gl);
        measure();
      }).catch(useFallback);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      intersection.disconnect();
      stage.removeEventListener("focusin", onFocus);
      surface.removeEventListener("webglcontextlost", useFallback);
      window.removeEventListener("pointermove", trackPointer);
      document.documentElement.removeEventListener("pointerleave", releasePointer);
      window.removeEventListener("blur", releasePointer);
      window.removeEventListener("scroll", requestPaint);
      motion.removeEventListener("change", measure);
      resetPanels();
      renderer?.dispose();
    };
  }, []);

  return (
    <div ref={ref} className={className} aria-hidden="true">
      <canvas data-landing-reflection />
      <canvas data-landing-honeycomb />
      <canvas data-landing-webgl hidden />
    </div>
  );
}
