import { ImageResponse } from "next/og";

export const size = {
  width: 512,
  height: 512,
};
export const contentType = "image/png";

export default function Icon() {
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
          borderRadius: 112,
        }}
      >
        <div
          style={{
            width: 372,
            height: 372,
            borderRadius: 56,
            border: "16px solid #4F7CFF",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            position: "relative",
          }}
        >
          <div
            style={{
              width: "100%",
              height: 12,
              background: "#4F7CFF",
              position: "absolute",
              top: "50%",
              marginTop: -6,
            }}
          />
          <div
            style={{
              width: 112,
              height: 112,
              borderRadius: 999,
              border: "12px solid #FFFFFF",
              background: "#0B0B0D",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                width: 28,
                height: 28,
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
