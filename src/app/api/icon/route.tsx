import { ImageResponse } from "next/og";

/** App icon (two bongo drums) drawn on the fly, so no image files ship with the app. */
export async function GET(req: Request) {
  const size = Math.min(1024, Math.max(32, Number(new URL(req.url).searchParams.get("size")) || 512));
  const s = size / 512;
  const drum = (x: number, y: number, r: number, fill: string) => (
    <div
      style={{
        position: "absolute",
        left: (x - r) * s,
        top: (y - r) * s,
        width: r * 2 * s,
        height: r * 2 * s,
        borderRadius: 9999,
        background: fill,
        border: `${21 * s}px solid #22114d`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          width: r * 1.15 * s,
          height: r * 1.15 * s,
          borderRadius: 9999,
          border: `${14 * s}px solid rgba(34,17,77,0.25)`,
        }}
      />
    </div>
  );
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", background: "#f3f0ff", display: "flex", position: "relative" }}>
        {drum(179, 263, 119, "#ff6b1a")}
        {drum(354, 277, 91, "#ff4f9a")}
      </div>
    ),
    { width: size, height: size, headers: { "cache-control": "public, max-age=31536000, immutable" } }
  );
}
