import {
  Camera,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderer,
} from "three";

import type { Wire } from "./landing-honeycomb-geometry";

// Each instance is a curved wire's projected subsegment. Keep the two endpoint
// normals so both the optical highlights and the focus are continuous along it.
const vertexShader = `
  attribute vec4 start;
  attribute vec4 finish;
  attribute vec3 surfaceA;
  attribute vec3 surfaceB;
  attribute vec4 fittings;
  attribute vec2 distanceToEye;
  attribute vec2 opacity;
  varying float signature;
  varying vec2 across;
  uniform vec2 viewport;
  varying vec4 glass;
  varying vec2 eyeDepth;
  varying vec2 local;
  varying vec4 ends;
  varying vec3 lensA;
  varying vec3 lensB;
  varying float span;
  varying float fade;

  void main() {
    vec2 delta = finish.xy - start.xy;
    span = max(length(delta), 0.001);
    vec2 axis = delta / span;
    glass = fittings;
    eyeDepth = distanceToEye;
    float size = max(fittings.x, fittings.y);
    float padding = min(24.0, size * (8.0 + 4.0 * max(start.w, finish.w)) + max(surfaceA.z, surfaceB.z));
    float cap = 1.0 + max(surfaceA.z, surfaceB.z) + 5.0 * size * max(fittings.z, fittings.w);
    local = vec2(mix(-cap, span + cap, position.x), position.y * padding);
    vec2 pixel = start.xy + axis * local.x + vec2(-axis.y, axis.x) * local.y;
    ends = vec4(start.zw, finish.zw);
    lensA = surfaceA;
    lensB = surfaceB;
    fade = opacity.x;
    signature = opacity.y;
    across = vec2(-axis.y, axis.x);
    gl_Position = vec4((pixel / viewport * 2.0 - 1.0) * vec2(1.0, -1.0), 0.0, 1.0);
  }
`;

// Only the opaque center can occlude another wire. Writing depth on a
// translucent halo would cut holes into its neighbor at every join.
const coreShader = `
  varying vec2 local;
  varying vec4 glass;
  varying vec2 eyeDepth;
  varying float span;
  varying float fade;

  void main() {
    float t = local.x / span;
    if (t <= 0.0 || t >= 1.0 || fade < 0.65 || abs(local.y) > 0.43 * mix(glass.x, glass.y, t)) discard;
    gl_FragDepth = clamp(mix(eyeDepth.x, eyeDepth.y, t) / 4096.0, 0.0, 1.0);
    gl_FragColor = vec4(0.0);
  }
`;

const fragmentShader = `
  varying vec4 glass;
  varying vec2 eyeDepth;
  varying vec2 local;
  varying vec4 ends;
  varying vec3 lensA;
  varying vec3 lensB;
  varying float span;
  varying float fade;
  uniform float seconds;
  uniform float closeShot;
  varying float signature;
  varying vec2 across;
  uniform float weight;

  void main() {
    float t = clamp(local.x / span, 0.0, 1.0);
    vec2 point = mix(ends.xy, ends.zw, t);
    vec3 surface = mix(lensA, lensB, t);
    vec3 n = normalize(vec3(surface.xy, point.x));
    float front = smoothstep(-0.75, 0.94, n.z);
    float pulse = point.y * (0.28 + 0.72 * front);

    // Mint key, indigo fill and a cool backlight grazing the silhouette.
    vec3 keyDir = normalize(vec3(-0.52, -0.65, 0.84));
    vec3 fillDir = normalize(vec3(0.84, 0.28, 0.16));
    vec3 rimDir = normalize(vec3(-0.25, 0.96, -0.5));
    float key = max(0.0, dot(n, keyDir));
    float fill = max(0.0, dot(n, fillDir));
    float rim = pow(1.0 - abs(n.z), 2.4) * (0.55 + 0.45 * dot(n, rimDir));
    vec3 eye = vec3(0.14 * sin(seconds * 0.63), 0.09 * cos(seconds * 0.52), 1.0);
    float gleam = pow(max(0.0, dot(n, normalize(keyDir + eye))), 42.0);
    vec3 tint = mix(vec3(0.21, 0.28, 0.46), vec3(0.28, 0.76, 0.65), front);
    tint += vec3(0.18, 0.19, 0.19) * key + vec3(0.2, 0.11, 0.42) * fill;
    tint += vec3(0.27, 0.38, 0.45) * rim;
    // A pearly grazing band follows the normal as the cylinder twists.
    float cosine = clamp(dot(n, normalize(eye)), 0.0, 1.0);
    float band = smoothstep(0.06, 0.46, cosine) * (1.0 - smoothstep(0.56, 0.96, cosine));
    vec3 pearl = mix(vec3(0.47, 0.75, 1.0), vec3(0.90, 0.97, 1.0),
                     smoothstep(-0.55, 0.8, n.y - n.x * 0.42));
    tint = mix(tint, pearl, band * (0.32 + 0.35 * key + 0.18 * fill));
    vec3 hot = mix(vec3(0.86, 1.0, 0.95), pearl, 0.38 * band);

    // A bright core inside a translucent jacket. Spread the same light over
    // more pixels outside the focal plane, including across segment joins.
    float size = mix(glass.x, glass.y, t);
    float d = abs(local.y);
    float blur = surface.z;
    float aa = max(0.32, 0.55 * fwidth(local.y));
    float feather = aa + blur;
    float radius = weight * size * (0.34 + 0.21 * front + 0.08 * gleam + 0.39 * pulse);
    radius *= 1.0 + 0.13 * signature + 0.18 * closeShot;
    // Analytic round cross-section of a filament. The highlight travels
    // across its jacket as the wire changes direction under three softboxes.
    float u = clamp(local.y / radius, -1.0, 1.0);
    float face = sqrt(max(0.0, 1.0 - u * u));
    vec3 tube = normalize(vec3(across * u, face) + n * 0.13);
    vec3 ray = reflect(-normalize(eye), tube);
    float satin = 0.97 + 0.03 * sin(94.0 * n.x + 37.0 * n.y + n.z * 49.0);
    float whiteBox = pow(max(0.0, dot(ray, keyDir)), 12.0);
    float mintBox = pow(max(0.0, dot(ray, fillDir)), 8.0);
    float blueBox = pow(max(0.0, dot(ray, rimDir)), 5.0);
    vec3 studio = vec3(0.94, 0.98, 1.0) * whiteBox + vec3(0.28, 0.9, 0.76) * mintBox
                + vec3(0.22, 0.44, 1.0) * blueBox;
    // Brand swatch Miel doré (#FFC76B), in the display space of this shader.
    vec3 honey = vec3(255.0, 199.0, 107.0) / 255.0;
    tint = mix(tint, honey * (0.81 + front * 0.19), signature);
    hot = mix(hot, vec3(1.0, 0.91, 0.69), signature);
    float core = 1.0 - smoothstep(radius - feather, radius + feather, d);
    float jacket = exp(-d * d / (2.1 * size * size + 1.8 * blur + pulse));
    // Keep the entire halo inside its strip, even at macro magnification.
    float variance = (14.0 + 13.0 * pulse + blur * 4.0) * size * size;
    float glow = exp(-d * d / min(145.0, variance)) * (1.0 - smoothstep(13.0, 23.5, d));
    float join = smoothstep(-feather, feather, local.x) - smoothstep(-feather, feather, local.x - span);
    float energy = 0.42 + 0.37 * front + 0.2 * key + 0.3 * rim + 0.22 * gleam + pulse;
    energy += 0.15 * signature;
    float alpha = (core * min(1.0, energy) + jacket * 0.15 * energy) / (1.0 + blur * 0.66);
    alpha += glow * (0.027 * front + 0.082 * gleam + 0.21 * pulse + 0.05 * rim);
    vec3 color = mix(tint, hot, min(1.0, core * (0.11 + 0.50 * gleam) + 0.86 * pulse));
    vec3 jacketTint = color * satin * (0.53 + 0.49 * face + 0.09 * pow(abs(u), 6.0));
    jacketTint += studio * mix(0.58, 0.28, signature) + hot * 0.13 * pow(face, 18.0);
    color = mix(color, jacketTint, core * closeShot);
    alpha += glow * signature * (0.075 + 0.037 * gleam);
    alpha *= 1.0 - smoothstep(18.0, 23.5, d);
    // Composite fractional coverage in transmittance space. Two adjoining
    // half-segments should be just as bright as one uninterrupted fiber.
    float coverage = 1.0 - pow(max(0.001, 1.0 - alpha * fade), max(0.0, join));
    // A small rounded pool of glass fuses the three incoming arms. Preserve
    // a clear center and concentrate the reflection on the key-light side.
    if (glass.z + glass.w > 0.0) {
      vec2 joint = vec2(local.x - (glass.w > 0.0 ? span : 0.0), local.y) / size;
      float weld = max(glass.z, glass.w) * fade / (1.0 + blur);
      float bead = 1.0 - smoothstep(0.75, 1.9, length(joint));
      vec2 highlight = joint + 0.38;
      float specular = exp(-dot(highlight, highlight) * 1.6);
      float spill = exp(-dot(joint, joint) * 0.17);
      color = mix(color, hot, weld * (0.38 * bead + 0.62 * specular));
      coverage = max(coverage, weld * (0.82 * bead + 0.18 * spill));
    }
    if (coverage < 0.002) discard;
    // Keep incident segments at the same glass joint in one depth layer.
    gl_FragDepth = clamp((mix(eyeDepth.x, eyeDepth.y, t) - 12.0 * size) / 4096.0, 0.0, 1.0);
    gl_FragColor = vec4(color, coverage);
  }
`;

function makeGeometry(capacity: number) {
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex([0, 2, 1, 2, 3, 1]);
  const corners = [0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0];
  geometry.setAttribute("position", new Float32BufferAttribute(corners, 3));
  const sizes = {
    start: 4, finish: 4, surfaceA: 3, surfaceB: 3, fittings: 4, distanceToEye: 2, opacity: 2,
  };
  for (const [name, size] of Object.entries(sizes)) {
    const attribute = new InstancedBufferAttribute(new Float32Array(capacity * size), size);
    geometry.setAttribute(name, attribute.setUsage(DynamicDrawUsage));
  }
  return geometry;
}

export function createWireRenderer(canvas: HTMLCanvasElement, context: WebGL2RenderingContext) {
  const renderer = new WebGLRenderer({ canvas, context, alpha: true });
  const scene = new Scene();
  const camera = new Camera();
  const uniforms = {
    viewport: { value: new Vector2() },
    weight: { value: 1 },
    seconds: { value: 0 },
    closeShot: { value: 0 },
  };
  const material = new ShaderMaterial({
    vertexShader, fragmentShader, uniforms, transparent: true, depthTest: true, depthWrite: false,
  });
  const coreMaterial = new ShaderMaterial({
    vertexShader, fragmentShader: coreShader, uniforms, colorWrite: false,
  });
  const mesh = new Mesh(makeGeometry(4096), material);
  const core = new Mesh(mesh.geometry, coreMaterial);
  core.frustumCulled = false;
  mesh.frustumCulled = false;
  scene.add(core, mesh);

  return {
    resize(width: number, height: number, ratio: number) {
      uniforms.viewport.value.set(width, height);
      uniforms.weight.value = width <= 720 ? 0.85 : 1;
      renderer.setSize(Math.round(width * ratio), Math.round(height * ratio), false);
    },
    draw(wires: Wire[], time: number, macro: number) {
      if (mesh.geometry.getAttribute("start").count < wires.length) {
        mesh.geometry.dispose();
        mesh.geometry = makeGeometry(wires.length * 2);
        core.geometry = mesh.geometry;
      }
      const start = mesh.geometry.getAttribute("start");
      const finish = mesh.geometry.getAttribute("finish");
      const surfaceA = mesh.geometry.getAttribute("surfaceA");
      const surfaceB = mesh.geometry.getAttribute("surfaceB");
      const fittings = mesh.geometry.getAttribute("fittings");
      const distance = mesh.geometry.getAttribute("distanceToEye");
      const opacity = mesh.geometry.getAttribute("opacity");
      wires.forEach(({ a, b, fade, fibre }, i) => {
        start.setXYZW(i, a.x, a.y, a.depth, a.light);
        finish.setXYZW(i, b.x, b.y, b.depth, b.light);
        surfaceA.setXYZ(i, a.nx, a.ny, a.blur);
        surfaceB.setXYZ(i, b.nx, b.ny, b.blur);
        fittings.setXYZW(i, a.thickness, b.thickness, a.weld, b.weld);
        distance.setXY(i, a.plane, b.plane);
        opacity.setXY(i, fade, fibre ? 1 : 0);
      });
      start.needsUpdate = true;
      finish.needsUpdate = true;
      surfaceA.needsUpdate = true;
      surfaceB.needsUpdate = true;
      fittings.needsUpdate = true;
      distance.needsUpdate = true;
      opacity.needsUpdate = true;
      mesh.geometry.instanceCount = wires.length;
      uniforms.seconds.value = time;
      uniforms.closeShot.value = macro;
      renderer.render(scene, camera);
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      coreMaterial.dispose();
      renderer.dispose();
    },
  };
}
