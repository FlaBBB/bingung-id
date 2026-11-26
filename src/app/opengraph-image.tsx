import { ImageResponse } from "next/og";

export const alt = "bingung.id: confused shouldn't mean silent.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Uses ImageResponse's built-in font: no network fetch, so the build stays offline-safe.
export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 96px",
          background: "#6c4dff",
          color: "#ffffff",
        }}
      >
        <div style={{ fontSize: 96, fontWeight: 800, letterSpacing: -2 }}>bingung.id</div>
        <div style={{ display: "flex", flexDirection: "column", alignSelf: "flex-start", marginTop: 24 }}>
          <div style={{ fontSize: 48 }}>Confused shouldn&apos;t mean silent.</div>
          <div style={{ height: 14, marginTop: 8, borderRadius: 4, background: "#d4f53c" }} />
        </div>
      </div>
    ),
    { ...size },
  );
}
