import { ImageResponse } from "next/og";
import { LOGO_PATHS } from "@/components/landing/LogoMark";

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
          background: "#fafaf7",
          color: "#14131a",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 32 }}>
          <svg width="150" height="150" viewBox="0 0 64 64">
            <path d={LOGO_PATHS.bubble} fill="#6c4dff" />
            <path
              d={LOGO_PATHS.hook}
              stroke="#fff"
              strokeWidth={5}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle {...LOGO_PATHS.dot} fill="#d4f53c" />
          </svg>
          <div style={{ display: "flex", fontSize: 112, fontWeight: 800, letterSpacing: -3 }}>
            bingung<span style={{ color: "#6c4dff" }}>.id</span>
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignSelf: "flex-start", marginTop: 40 }}>
          <div style={{ fontSize: 52 }}>Confused shouldn&apos;t mean silent.</div>
          <div style={{ height: 16, marginTop: 6, borderRadius: 4, background: "#d4f53c" }} />
        </div>
      </div>
    ),
    { ...size },
  );
}
