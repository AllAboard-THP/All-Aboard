import { ImageResponse } from "next/og";

import { fetchProject } from "@/lib/api-server";
import { drawableText, SHARE_IMAGE_SIZE } from "@/lib/share-image";

type RouteContext = { params: Promise<{ id: string }> };

/** Values of `globals.css`: the image has no stylesheet. */
const STAGE = "#06080d";
const PAPER = "#f2f4f7";
const COPY = "#c1cede";
const ARRIVAL = "#c2ffed";

/** A few cells of the ribbon, in the corner of the picture. */
function Cells() {
  const cell = (cx: number, cy: number) =>
    [30, 90, 150, 210, 270, 330]
      .map((deg) => (deg * Math.PI) / 180)
      .map((a) => `${(cx + 74 * Math.cos(a)).toFixed(1)},${(cy + 74 * Math.sin(a)).toFixed(1)}`)
      .join(" ");
  const cells = [
    [60, 40, 0.75],
    [188, 40, 0.5],
    [316, 40, 0.3],
    [124, 151, 0.55],
    [252, 151, 0.35],
    [188, 262, 0.25],
  ] as const;
  return (
    <svg
      width="480"
      height="350"
      viewBox="-100 0 480 350"
      style={{ position: "absolute", top: 0, right: 0 }}
    >
      {cells.map(([x, y, opacity]) => (
        <polygon
          key={`${x}-${y}`}
          points={cell(x, y)}
          fill="none"
          stroke="#5fd9c4"
          strokeWidth="2"
          strokeOpacity={opacity}
        />
      ))}
    </svg>
  );
}

const clamped = {
  display: "block",
  lineClamp: 2,
  textOverflow: "ellipsis",
  overflow: "hidden",
} as const;

/**
 * Share image of a project without a cover (projects.md, slice 13): its title
 * and summary. No member name and no count, so that it does not go stale.
 */
export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const result = await fetchProject(id);
  if (!result.ok) {
    const missing = result.status === 404 || result.status === 400;
    return Response.json(
      { error: missing ? "project_not_found" : "service_unavailable" },
      { status: missing ? 404 : 502 },
    );
  }
  const title = drawableText(result.data.item.title);
  const summary = drawableText(result.data.item.summary);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          color: PAPER,
          backgroundColor: STAGE,
          backgroundImage: "linear-gradient(200deg, #0e2c2e 0%, #0a1020 38%, #06080d 72%)",
        }}
      >
        <Cells />
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <svg width="46" height="60" viewBox="8 12 28 36">
            <polygon points="22,13 22,44 10,44" fill="#2f5fd0" />
            <polygon points="25,13 25,44 35,44" fill="#dd3465" />
            <path d="M9 45 L30 46 L29 47 L16 47 Z" fill="#2f5fd0" />
          </svg>
          <div style={{ display: "flex", fontSize: 38, color: PAPER }}>All-Aboard</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{ width: 96, height: 4, marginBottom: 30, backgroundColor: ARRIVAL }}
          />
          {title ?
            <div
              style={{
                ...clamped,
                fontSize: title.length <= 44 ? 76 : 60,
                lineHeight: 1.25,
                letterSpacing: "-0.02em",
              }}
            >
              {title}
            </div>
          : null}
          {summary ?
            <div
              style={{ ...clamped, marginTop: 24, fontSize: 33, lineHeight: 1.4, color: COPY }}
            >
              {summary}
            </div>
          : null}
        </div>
      </div>
    ),
    {
      ...SHARE_IMAGE_SIZE,
      headers: { "Cache-Control": "private, max-age=86400" },
    },
  );
}
