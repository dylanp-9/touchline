import { ImageResponse } from "next/og";

export async function GET() {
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
          borderRadius: 42,
        }}
      >
        <div
          style={{
            width: 140,
            height: 140,
            borderRadius: 24,
            border: "7px solid #4F7CFF",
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
              width: 46,
              height: 46,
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
      width: 192,
      height: 192,
    }
  );
}
