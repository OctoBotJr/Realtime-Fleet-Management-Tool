const STATS = [
  { value: "80", label: "Equipment" },
  { value: "9", label: "Active Sites" },
  { value: "3", label: "ML Models" },
  { value: "6", label: "Anomaly Types" },
  { value: "3", label: "Kafka Topics" },
  { value: "10s", label: "Telemetry Tick" },
];

// group accent colors
const G = {
  ai: "#FFCD11",
  data: "#60A5FA",
  ops: "#34D399",
  ux: "#C084FC",
};

const FEATURES = [
  {
    group: "AI & Machine Learning",
    color: G.ai,
    items: [
      {
        name: "Breakdown Prediction",
        tag: "XGBoost ",
        line: "Predicts failure probability per unit before it happens.",
      },
      {
        name: "Anomaly Detection",
        tag: "Isolation Forest ",
        line: "Flags unusual telemetry patterns across the live fleet.",
      },
      {
        name: "AI Reallocation Agent",
        line: "Tool-calling loop picks best moves, computes ROI per transfer.",
      },
      {
        name: "Demand Forecasting",
        tag: "Exponential Smoothing · per site & type",
        line: "Scores equipment demand before site shortfalls occur.",
      },
    ],
  },
  {
    group: "Real-Time Data Pipeline",
    color: G.data,
    items: [
      {
        name: "Kafka Ingestion",
        tag: "kafkajs · KRaft · 3 topics",
        line: "Producers and consumers fully decoupled from database writes.",
      },
      {
        name: "RFID Operator Tracking",
        tag: "Auto-registration",
        line: "Badge scan ties every shift to an operator — unknown tags self-register.",
      },
      {
        name: "Geofencing Alerts",
        tag: "Haversine · 5 km radius",
        line: "Live in-range / out-of-range status per equipment on every site card.",
      },
    ],
  },
  {
    group: "Fleet Operations",
    color: G.ops,
    items: [
      {
        name: "Site Reallocation",
        line: "Moves idle equipment to high-demand sites across lessee's own fleet.",
      },
      {
        name: "Cost Optimisation",
        line: "Net benefit = 7-day revenue gain minus haversine transport cost.",
      },
      {
        name: "Carbon Tracking",
        line: "Fleet-wide and per-client emissions from live fuel-burn telemetry.",
      },
      {
        name: "Site Performance Rank",
        line: "Every active site scored by utilisation %, labelled High / Low Usage.",
      },
    ],
  },
  {
    group: "Access & Workflow",
    color: G.ux,
    items: [
      {
        name: "JWT Role Auth",
        tag: "Dealer · Client",
        line: "Role-gated routes and Bearer-token API calls out of the box.",
      },
      {
        name: "Fault Diagnostics",
        line: "Live fault list with one-tap acknowledge and unread badge counter.",
      },
      {
        name: "Equipment Request Queue",
        line: "Client requests equipment; dealer approves or denies in real time.",
      },
    ],
  },
];

const STACK = [
  "PostgreSQL 16",
  "Express ESM",
  "React 18 + Vite",
  "kafkajs 2.2",
  "XGBoost",
  " ",
  "Gemini 2.0 Flash",
  "jsonwebtoken",
  "Recharts",
];

export default function Overview() {
  return (
    <div
      style={{ padding: "32px 24px 64px", maxWidth: 1080, margin: "0 auto" }}
    >
      {/* ── Hero ── */}
      <div style={{ marginBottom: 40 }}>
        <div
          style={{
            display: "inline-block",
            marginBottom: 12,
            background: "var(--cat-yellow)",
            color: "#1A1A1A",
            fontFamily: "var(--font-label)",
            fontSize: 10,
            fontWeight: 700,
            textTransform: "uppercase",
            letterSpacing: "0.16em",
            padding: "3px 10px",
            borderRadius: 2,
          }}
        >
          Caterpillar Hackathon 2025
        </div>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontWeight: 700,
            margin: "0 0 8px",
            fontSize: "clamp(40px, 6vw, 68px)",
            textTransform: "uppercase",
            letterSpacing: "0.04em",
            color: "var(--cat-off-white)",
            lineHeight: 1,
          }}
        >
          AssetPulse
        </h1>
        <p
          style={{
            fontSize: 15,
            color: "#C5C4BF",
            margin: 0,
            maxWidth: 560,
            lineHeight: 1.6,
          }}
        >
          Heavy-fleet intelligence — live telemetry, ML failure prediction,
          AI-guided reallocation, and dual-role dashboards for Cat Regional.
        </p>
      </div>

      {/* ── Stats strip ── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: `repeat(${STATS.length}, 1fr)`,
          border: "1px solid var(--cat-steel)",
          borderRadius: 4,
          overflow: "hidden",
          marginBottom: 52,
        }}
      >
        {/* {STATS.map((s, i) => ( */}
        {/*   <div key={s.label} style={{ */}
        {/*     background: 'var(--cat-charcoal)', */}
        {/*     borderRight: i < STATS.length - 1 ? '1px solid var(--cat-steel)' : 'none', */}
        {/*     padding: '20px 12px', textAlign: 'center', */}
        {/*   }}> */}
        {/*     <div style={{ */}
        {/*       fontFamily: 'var(--font-data)', fontWeight: 700, */}
        {/*       fontSize: 34, color: 'var(--cat-yellow)', lineHeight: 1, marginBottom: 5, */}
        {/*     }}> */}
        {/*       {s.value} */}
        {/*     </div> */}
        {/*     <div style={{ */}
        {/*       fontFamily: 'var(--font-label)', textTransform: 'uppercase', */}
        {/*       letterSpacing: '0.09em', fontSize: 10, color: '#8A8A85', */}
        {/*     }}> */}
        {/*       {s.label} */}
        {/*     </div> */}
        {/*   </div> */}
        {/* ))} */}
      </div>

      {/* ── Feature groups ── */}
      {FEATURES.map((group) => (
        <div key={group.group} style={{ marginBottom: 48 }}>
          {/* group header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              marginBottom: 18,
            }}
          >
            <div
              style={{
                width: 3,
                height: 18,
                background: group.color,
                borderRadius: 2,
                flexShrink: 0,
              }}
            />
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontWeight: 700,
                textTransform: "uppercase",
                letterSpacing: "0.1em",
                fontSize: 12,
                color: group.color,
              }}
            >
              {group.group}
            </span>
          </div>

          {/* cards */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
              gap: 10,
            }}
          >
            {group.items.map((f) => (
              <div
                key={f.name}
                style={{
                  background: "#242120",
                  border: "1px solid #3A3735",
                  borderTop: `2px solid ${group.color}`,
                  borderRadius: 4,
                  padding: "18px 16px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                }}
              >
                <div
                  style={{
                    fontFamily: "var(--font-display)",
                    fontWeight: 700,
                    fontSize: 16,
                    textTransform: "uppercase",
                    letterSpacing: "0.03em",
                    color: "var(--cat-off-white)",
                    lineHeight: 1.2,
                  }}
                >
                  {f.name}
                </div>
                <p
                  style={{
                    fontSize: 12,
                    color: "#C5C4BF",
                    lineHeight: 1.55,
                    margin: 0,
                    flex: 1,
                  }}
                >
                  {f.line}
                </p>
                <div
                  style={{
                    fontFamily: "var(--font-data)",
                    fontSize: 10,
                    color: group.color,
                    opacity: 0.75,
                    letterSpacing: "0.03em",
                  }}
                >
                  {f.tag}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* ── Stack footer ── */}
      <div
        style={{
          borderTop: "1px solid #3A3735",
          paddingTop: 24,
          display: "flex",
          flexWrap: "wrap",
          gap: 8,
          alignItems: "center",
        }}
      >
        <span
          style={{
            fontFamily: "var(--font-label)",
            fontSize: 10,
            textTransform: "uppercase",
            letterSpacing: "0.12em",
            color: "#8A8A85",
            marginRight: 6,
          }}
        >
          Stack
        </span>
        {STACK.map((t) => (
          <span
            key={t}
            style={{
              fontFamily: "var(--font-data)",
              fontSize: 11,
              color: "#C5C4BF",
              background: "rgba(255,255,255,0.04)",
              border: "1px solid #3A3735",
              borderRadius: 2,
              padding: "3px 9px",
            }}
          >
            {t}
          </span>
        ))}
      </div>
    </div>
  );
}
