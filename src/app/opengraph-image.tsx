import { ImageResponse } from "next/og";

export const runtime = "edge";

export const alt = "QR MASTER — QR Codes Dinâmicos e Estáticos • Comece grátis";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          background: "linear-gradient(135deg, #050A16 0%, #0A1F44 55%, #050A16 100%)",
          color: "#F8FAFC",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "14px",
            }}
          >
            <div
              style={{
                width: "44px",
                height: "44px",
                borderRadius: "12px",
                background: "linear-gradient(135deg, #006CFF 0%, #00E0FF 100%)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 900,
                fontSize: "22px",
                color: "#050A16",
              }}
            >
              QR
            </div>
            <span style={{ fontSize: "30px", fontWeight: 800, letterSpacing: "-0.5px", color: "#FFFFFF" }}>
              QR MASTER
            </span>
          </div>

          <div
            style={{
              display: "flex",
              padding: "8px 18px",
              borderRadius: "999px",
              background: "rgba(0, 224, 255, 0.12)",
              border: "1px solid rgba(0, 224, 255, 0.35)",
              color: "#38BDF8",
              fontSize: "18px",
              fontWeight: 700,
            }}
          >
            qrmasterdigital.com
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px", maxWidth: "960px" }}>
          <div style={{ fontSize: "52px", fontWeight: 800, lineHeight: 1.12, color: "#FFFFFF" }}>
            QR Codes inteligentes para conectar, editar e medir resultados.
          </div>
          <div style={{ fontSize: "24px", color: "#CBD5E1", lineHeight: 1.4 }}>
            Altere o link sem reimprimir, acompanhe acessos em tempo real e gerencie seus códigos com sua marca.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(148, 163, 184, 0.25)",
            paddingTop: "24px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "12px 22px",
              borderRadius: "14px",
              background: "rgba(16, 185, 129, 0.14)",
              border: "1px solid rgba(16, 185, 129, 0.35)",
              color: "#34D399",
              fontSize: "20px",
              fontWeight: 700,
            }}
          >
            Comece grátis: 1 QR dinâmico + 5 estáticos • Planos pagos a partir de R$ 19,90/mês
          </div>

          <div style={{ fontSize: "18px", color: "#94A3B8", fontWeight: 600 }}>
            Pix ou cartão • Sem renovação automática
          </div>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
