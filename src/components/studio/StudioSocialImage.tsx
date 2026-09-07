import { ImageResponse } from "next/og";
export function studioSocialImage() {
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        width: "100%",
        height: "100%",
        padding: 80,
        background: "#090a0d",
        color: "#f8fafc",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ fontSize: 68 }}>DreamBees Rooms</div>
      <div style={{ fontSize: 32, color: "#94a3b8", marginTop: 24 }}>
        Create together. Keep every idea connected.
      </div>
    </div>,
    { width: 1200, height: 630 },
  );
}
