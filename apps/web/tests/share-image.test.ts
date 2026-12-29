import type { Mission, Project } from "@allaboard/types";
import { describe, expect, it } from "vitest";

import { drawableText, missionShareImage, projectShareImage, requestOrigin } from "@/lib/share-image";

const origin = (values: Record<string, string>) =>
  requestOrigin({ get: (name) => values[name] ?? null });

describe("requestOrigin", () => {
  it("is the address of the visitor, behind a proxy or not", () => {
    expect(
      origin({
        host: "web:3000",
        "x-forwarded-host": "dev.allaboard.fr",
        "x-forwarded-proto": "https",
      }),
    ).toBe("https://dev.allaboard.fr");
    expect(
      origin({ "x-forwarded-host": "allaboard.fr, proxy.internal", "x-forwarded-proto": "https,http" }),
    ).toBe("https://allaboard.fr");
  });

  it("is https for a public site, whatever the last proxy heard", () => {
    // As on dev: Cloudflare, then a proxy reached in http.
    expect(origin({ host: "dev.allaboard.fr", "x-forwarded-proto": "http" })).toBe(
      "https://dev.allaboard.fr",
    );
    expect(origin({ host: "dev.allaboard.fr" })).toBe("https://dev.allaboard.fr");
    for (const host of ["localhost:3000", "127.0.0.1:3000", "192.168.1.10:3000", "web:3000"]) {
      expect(origin({ host })).toBe(`http://${host}`);
    }
  });

  it("refuses what is not a host", () => {
    for (const host of ["evil.example/path", "user@evil.example", "a b", "x?y", ""]) {
      expect(origin({ host }), host).toBeNull();
    }
  });
});

describe("missionShareImage", () => {
  it("changes address with the text and the language", () => {
    const mission = {
      id: "m-1",
      title: "Booking form",
      updatedAt: "2026-12-29T10:00:00.000Z",
    } as Mission;
    expect(missionShareImage(mission, "https://allaboard.fr", "en")).toEqual({
      url: `https://allaboard.fr/api/missions/m-1/share-image?locale=en&v=${Date.parse(mission.updatedAt)}`,
      width: 1200,
      height: 630,
      type: "image/png",
      alt: "Booking form",
    });
  });
});

describe("projectShareImage", () => {
  const project = {
    id: "p-1",
    title: "Bike map",
    updatedAt: "2026-12-25T10:00:00.000Z",
  } as Project;

  it("is the cover, in JPEG, or an image that changes with the text", () => {
    const cover = { version: "v-1", alt: "A map" };
    expect(projectShareImage({ ...project, cover }, "https://allaboard.fr")).toEqual({
      url: "https://allaboard.fr/api/projects/p-1/cover/v-1?format=share",
      width: 1200,
      height: 630,
      type: "image/jpeg",
      alt: "A map",
    });
    expect(projectShareImage(project, "https://allaboard.fr")).toMatchObject({
      url: `https://allaboard.fr/api/projects/p-1/share-image?v=${Date.parse(project.updatedAt)}`,
      type: "image/png",
      alt: "Bike map",
    });
  });
});

/** Anything else would be fetched from Google Fonts or an emoji CDN. */
describe("drawableText", () => {
  it("keeps French, and simplifies or drops what the font does not have", () => {
    const french = "Œuvres d’été : « ça coûte 5 € », où ? Là-bas… 100 %";
    expect(drawableText(french)).toBe(french);
    expect(drawableText("Où\u202f?\nIci")).toBe("Où ? Ici");
    expect(drawableText("🚲 Łódź map ©")).toBe("Lódz map");
    expect(drawableText("e\u0301te\u0301")).toBe("été");
  });

  it("gives nothing rather than a few letters out of context", () => {
    expect(drawableText("自転車の地図 map")).toBe("");
    expect(drawableText("🎉")).toBe("");
  });
});
