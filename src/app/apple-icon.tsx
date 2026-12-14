import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};
export const contentType = "image/png";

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
          background: "linear-gradient(145deg, #16161A 0%, #0B0B0D 100%)",
        }}
      >
        <div
          style={{
            width: 132,
            height: 132,
            borderRadius: 24,
            border: "6px solid #4F7CFF",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            position: "relative",
          }}
        >
          <div
            style={{
              width: "100%",
              height: 5,
              background: "#4F7CFF",
              position: "absolute",
              top: "50%",
              marginTop: -2.5,
            }}
          />
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 999,
              border: "5px solid #FFFFFF",
              background: "#0B0B0D",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                width: 12,
                height: 12,
                borderRadius: 999,
                background: "#4F7CFF",
              }}
            />
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
