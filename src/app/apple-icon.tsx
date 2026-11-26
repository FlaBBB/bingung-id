import { ImageResponse } from "next/og";
import { LOGO_PATHS } from "@/components/landing/LogoMark";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

// iOS home-screen icon: opaque brand tile with the white bubble variant of the mark.
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#6c4dff",
        }}
      >
        <svg width="124" height="124" viewBox="0 0 64 64">
          <path d={LOGO_PATHS.bubble} fill="#ffffff" />
          <path
            d={LOGO_PATHS.hook}
            stroke="#6c4dff"
            strokeWidth={5}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle {...LOGO_PATHS.dot} fill="#d4f53c" />
        </svg>
      </div>
    ),
    { ...size },
  );
}
