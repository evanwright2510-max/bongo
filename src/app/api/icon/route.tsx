import { ImageResponse } from "next/og";

/** App icon (the Bongo mark: a solid blue drum head and an ink outline) drawn on the fly. */
export async function GET(req: Request) {
  const size = Math.min(1024, Math.max(32, Number(new URL(req.url).searchParams.get("size")) || 512));
  const s = size / 512;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", background: "#f6f5f0", display: "flex", position: "relative" }}>
        <div
          style={{
            position: "absolute",
            left: (178 - 118) * s,
            top: (256 - 118) * s,
            width: 236 * s,
            height: 236 * s,
            borderRadius: 9999,
            background: "#2f4f8f",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: (352 - 88) * s,
            top: (268 - 88) * s,
            width: 176 * s,
            height: 176 * s,
            borderRadius: 9999,
            border: `${20 * s}px solid #1d2433`,
          }}
        />
      </div>
    ),
    { width: size, height: size, headers: { "cache-control": "public, max-age=31536000, immutable" } }
  );
}
