import type { DiagramKind } from "../lib/questGuides";

interface QuestDiagramProps {
  kind: DiagramKind;
  accentHex: string;
}

/**
 * Simple, high-contrast visual blueprint SVGs designed to make each quest's
 * architecture or mental model instantly clear on both phone and desktop.
 */
export function QuestDiagram({ kind, accentHex }: QuestDiagramProps) {
  switch (kind) {
    case "etl_review":
      return (
        <svg
          role="img"
          aria-label="Diagram showing 50 raw synthetic rows passing through validation into 47 clean loaded rows and 3 quarantined anomalies, followed by human review"
          viewBox="0 0 560 156"
          className="h-auto w-full"
        >
          {/* Box 1: Raw Batch */}
          <rect x="8" y="46" width="112" height="62" rx="14" fill="#0F1828" stroke="#38BDF8" strokeOpacity="0.6" strokeWidth="1.5" />
          <text x="64" y="72" textAnchor="middle" fill="#E0F2FE" fontSize="11.5" fontWeight="700">50 Synthetic</text>
          <text x="64" y="89" textAnchor="middle" fill="#94A3B8" fontSize="10">Non-PHI Rows</text>

          {/* Arrow 1 */}
          <line x1="120" y1="77" x2="148" y2="77" stroke="#22D3EE" strokeWidth="2" />
          <polygon points="148,72 157,77 148,82" fill="#22D3EE" />

          {/* Box 2: Validation Guard */}
          <rect x="160" y="34" width="128" height="86" rx="14" fill="#101D30" stroke="#22D3EE" strokeWidth="1.75" />
          <text x="224" y="59" textAnchor="middle" fill="#67E8F9" fontSize="11.5" fontWeight="700">Validation Guard</text>
          <text x="224" y="78" textAnchor="middle" fill="#CBD5E1" fontSize="9.5">• Duplicate IDs</text>
          <text x="224" y="93" textAnchor="middle" fill="#CBD5E1" fontSize="9.5">• Missing CDT Code</text>
          <text x="224" y="108" textAnchor="middle" fill="#CBD5E1" fontSize="9.5">• Negative Amount</text>

          {/* Split Arrows */}
          <path d="M 288 60 L 320 42" stroke="#34D399" strokeWidth="2" fill="none" />
          <polygon points="317,37 327,38 322,47" fill="#34D399" />
          <path d="M 288 96 L 320 114" stroke="#FBBF24" strokeWidth="2" fill="none" />
          <polygon points="322,109 327,118 317,119" fill="#FBBF24" />

          {/* Clean Load */}
          <rect x="330" y="14" width="106" height="50" rx="12" fill="#0B221D" stroke="#34D399" strokeWidth="1.5" />
          <text x="383" y="36" textAnchor="middle" fill="#A7F3D0" fontSize="11" fontWeight="700">47 Clean Load</text>
          <text x="383" y="52" textAnchor="middle" fill="#6EE7B7" fontSize="9.5">Idempotent DB</text>

          {/* Quarantined */}
          <rect x="330" y="92" width="106" height="50" rx="12" fill="#261C0D" stroke="#FBBF24" strokeWidth="1.5" />
          <text x="383" y="114" textAnchor="middle" fill="#FDE68A" fontSize="11" fontWeight="700">3 Quarantined</text>
          <text x="383" y="130" textAnchor="middle" fill="#FCD34D" fontSize="9.5">Logged Anomalies</text>

          {/* Arrow to Review */}
          <line x1="436" y1="117" x2="458" y2="96" stroke="#22D3EE" strokeWidth="2" />
          <polygon points="454,92 464,91 461,100" fill="#22D3EE" />

          {/* Review Box */}
          <rect x="466" y="46" width="86" height="64" rx="14" fill="#132334" stroke="#34D399" strokeWidth="1.75" />
          <text x="509" y="72" textAnchor="middle" fill="#F1F5F9" fontSize="11" fontWeight="700">Review</text>
          <text x="509" y="89" textAnchor="middle" fill="#34D399" fontSize="10.5" fontWeight="700">+150 XP</text>
        </svg>
      );

    case "architecture_diagram":
      return (
        <svg
          role="img"
          aria-label="System architecture diagram showing Client or ETL feeding FastAPI on Cloud Run, splitting between MySQL for structured claims and MongoDB for audit logs"
          viewBox="0 0 560 156"
          className="h-auto w-full"
        >
          {/* Entry */}
          <rect x="10" y="46" width="110" height="64" rx="14" fill="#0F1828" stroke="#94A3B8" strokeOpacity="0.65" strokeWidth="1.5" />
          <text x="65" y="73" textAnchor="middle" fill="#F1F5F9" fontSize="11.5" fontWeight="700">UI / ETL Job</text>
          <text x="65" y="90" textAnchor="middle" fill="#94A3B8" fontSize="9.5">JSON / Webhook</text>

          <line x1="120" y1="78" x2="156" y2="78" stroke="#34D399" strokeWidth="2" />
          <polygon points="156,73 165,78 156,83" fill="#34D399" />

          {/* API Boundary */}
          <rect x="168" y="34" width="144" height="88" rx="16" fill="#0D2322" stroke="#34D399" strokeWidth="1.75" />
          <text x="240" y="61" textAnchor="middle" fill="#6EE7B7" fontSize="12" fontWeight="700">FastAPI Service</text>
          <text x="240" y="79" textAnchor="middle" fill="#CBD5E1" fontSize="10">Google Cloud Run</text>
          <text x="240" y="98" textAnchor="middle" fill="#94A3B8" fontSize="9.5">Schema + Auth Guard</text>

          {/* Split to DBs */}
          <path d="M 312 62 L 364 42" stroke="#22D3EE" strokeWidth="2" fill="none" />
          <polygon points="361,37 371,39 365,47" fill="#22D3EE" />
          <path d="M 312 96 L 364 114" stroke="#A78BFA" strokeWidth="2" fill="none" />
          <polygon points="365,109 371,117 361,119" fill="#A78BFA" />

          {/* MySQL */}
          <rect x="374" y="14" width="174" height="54" rx="13" fill="#0D1E2E" stroke="#22D3EE" strokeWidth="1.5" />
          <text x="461" y="37" textAnchor="middle" fill="#67E8F9" fontSize="11.5" fontWeight="700">MySQL (Relational)</text>
          <text x="461" y="54" textAnchor="middle" fill="#CBD5E1" fontSize="9.5">ACID Claims, Providers, CDT Joins</text>

          {/* MongoDB */}
          <rect x="374" y="88" width="174" height="54" rx="13" fill="#191630" stroke="#A78BFA" strokeWidth="1.5" />
          <text x="461" y="111" textAnchor="middle" fill="#DDD6FE" fontSize="11.5" fontWeight="700">MongoDB (Document)</text>
          <text x="461" y="128" textAnchor="middle" fill="#CBD5E1" fontSize="9.5">Flexible Audit Logs & Call Notes</text>
        </svg>
      );

    case "idempotent_upsert":
      return (
        <svg
          role="img"
          aria-label="Idempotent upsert diagram showing Run 1 inserting 50 rows and Run 2 with the same batch updating by claim_id while keeping the total at 50 rows with zero duplicates"
          viewBox="0 0 560 156"
          className="h-auto w-full"
        >
          {/* Run 1 */}
          <rect x="12" y="18" width="124" height="48" rx="12" fill="#0F1C2E" stroke="#22D3EE" strokeWidth="1.5" />
          <text x="74" y="39" textAnchor="middle" fill="#E0F2FE" fontSize="11" fontWeight="700">Run #1 (Batch A)</text>
          <text x="74" y="54" textAnchor="middle" fill="#94A3B8" fontSize="9.5">50 claim_id keys</text>

          {/* Run 2 */}
          <rect x="12" y="90" width="124" height="48" rx="12" fill="#1B1A2F" stroke="#A78BFA" strokeWidth="1.5" />
          <text x="74" y="111" textAnchor="middle" fill="#EDE9FE" fontSize="11" fontWeight="700">Run #2 (Retry A)</text>
          <text x="74" y="126" textAnchor="middle" fill="#94A3B8" fontSize="9.5">Same claim_id keys</text>

          {/* Arrows into Upsert */}
          <path d="M 136 42 L 194 64" stroke="#22D3EE" strokeWidth="2" fill="none" />
          <polygon points="193,59 202,67 190,68" fill="#22D3EE" />
          <path d="M 136 114 L 194 92" stroke="#A78BFA" strokeWidth="2" fill="none" />
          <polygon points="190,88 202,89 193,97" fill="#A78BFA" />

          {/* Upsert Guard */}
          <rect x="204" y="36" width="154" height="84" rx="14" fill="#102130" stroke="#22D3EE" strokeWidth="1.75" />
          <text x="281" y="63" textAnchor="middle" fill="#67E8F9" fontSize="11.5" fontWeight="700">UNIQUE(claim_id)</text>
          <text x="281" y="81" textAnchor="middle" fill="#E2E8F0" fontSize="10">ON CONFLICT</text>
          <text x="281" y="98" textAnchor="middle" fill="#94A3B8" fontSize="9.5">Update / Skip cleanly</text>

          {/* Arrow out */}
          <line x1="358" y1="78" x2="394" y2="78" stroke="#34D399" strokeWidth="2" />
          <polygon points="394,73 403,78 394,83" fill="#34D399" />

          {/* Result */}
          <rect x="406" y="36" width="142" height="84" rx="14" fill="#0B231D" stroke="#34D399" strokeWidth="1.75" />
          <text x="477" y="65" textAnchor="middle" fill="#A7F3D0" fontSize="12.5" fontWeight="700">Still 50 Rows</text>
          <text x="477" y="84" textAnchor="middle" fill="#6EE7B7" fontSize="10">0 Duplicate Records</text>
          <text x="477" y="102" textAnchor="middle" fill="#94A3B8" fontSize="9.5">Verified by pytest</text>
        </svg>
      );

    case "benefit_widget":
      return (
        <svg
          role="img"
          aria-label="Benefit cost estimator formula showing Procedure Fee minus Deductible, split by Coinsurance and capped by Annual Max into Plan Share and Patient Share"
          viewBox="0 0 560 150"
          className="h-auto w-full"
        >
          {/* Step 1 */}
          <rect x="10" y="38" width="118" height="72" rx="14" fill="#16142B" stroke="#A78BFA" strokeWidth="1.5" />
          <text x="69" y="63" textAnchor="middle" fill="#DDD6FE" fontSize="11" fontWeight="700">1. Deductible</text>
          <text x="69" y="80" textAnchor="middle" fill="#CBD5E1" fontSize="9.5">Applied first to</text>
          <text x="69" y="95" textAnchor="middle" fill="#94A3B8" fontSize="9.5">procedure fee</text>

          <line x1="128" y1="74" x2="152" y2="74" stroke="#A78BFA" strokeWidth="2" />
          <polygon points="152,69 160,74 152,79" fill="#A78BFA" />

          {/* Step 2 */}
          <rect x="162" y="38" width="122" height="72" rx="14" fill="#16142B" stroke="#A78BFA" strokeWidth="1.5" />
          <text x="223" y="63" textAnchor="middle" fill="#DDD6FE" fontSize="11" fontWeight="700">2. Coinsurance</text>
          <text x="223" y="80" textAnchor="middle" fill="#CBD5E1" fontSize="9.5">Plan % vs. Patient %</text>
          <text x="223" y="95" textAnchor="middle" fill="#94A3B8" fontSize="9.5">on remaining cost</text>

          <line x1="284" y1="74" x2="308" y2="74" stroke="#22D3EE" strokeWidth="2" />
          <polygon points="308,69 316,74 308,79" fill="#22D3EE" />

          {/* Step 3 */}
          <rect x="318" y="38" width="106" height="72" rx="14" fill="#0F1F2E" stroke="#22D3EE" strokeWidth="1.5" />
          <text x="371" y="63" textAnchor="middle" fill="#67E8F9" fontSize="11" fontWeight="700">3. Max Cap</text>
          <text x="371" y="80" textAnchor="middle" fill="#CBD5E1" fontSize="9.5">Clamp payout</text>
          <text x="371" y="95" textAnchor="middle" fill="#94A3B8" fontSize="9.5">at annual max</text>

          <line x1="424" y1="74" x2="446" y2="74" stroke="#34D399" strokeWidth="2" />
          <polygon points="446,69 454,74 446,79" fill="#34D399" />

          {/* Output */}
          <rect x="456" y="28" width="94" height="92" rx="14" fill="#0B231D" stroke="#34D399" strokeWidth="1.75" />
          <text x="503" y="55" textAnchor="middle" fill="#A7F3D0" fontSize="11" fontWeight="700">Live Split</text>
          <text x="503" y="75" textAnchor="middle" fill="#E2E8F0" fontSize="9.5">Plan Pays $</text>
          <text x="503" y="92" textAnchor="middle" fill="#E2E8F0" fontSize="9.5">Patient Pays $</text>
          <text x="503" y="109" textAnchor="middle" fill="#6EE7B7" fontSize="9">Zero PHI</text>
        </svg>
      );

    case "gemini_triage":
      return (
        <svg
          role="img"
          aria-label="AI triage pipeline showing quarantined anomaly JSON passing into a structured Gemini prompt with deterministic fallback to produce SQL checks and a 3-bullet action note"
          viewBox="0 0 560 152"
          className="h-auto w-full"
        >
          <rect x="10" y="40" width="122" height="70" rx="14" fill="#231424" stroke="#F472B6" strokeOpacity="0.65" strokeWidth="1.5" />
          <text x="71" y="67" textAnchor="middle" fill="#FBCFE8" fontSize="11" fontWeight="700">Anomaly Log</text>
          <text x="71" y="84" textAnchor="middle" fill="#CBD5E1" fontSize="9.5">Quarantined patterns</text>
          <text x="71" y="98" textAnchor="middle" fill="#94A3B8" fontSize="9">(Non-PHI JSON)</text>

          <line x1="132" y1="75" x2="168" y2="75" stroke="#F472B6" strokeWidth="2" />
          <polygon points="168,70 177,75 168,80" fill="#F472B6" />

          <rect x="180" y="26" width="174" height="98" rx="16" fill="#261329" stroke="#F472B6" strokeWidth="1.75" />
          <text x="267" y="54" textAnchor="middle" fill="#F9A8D4" fontSize="11.5" fontWeight="700">Structured Gemini Call</text>
          <text x="267" y="73" textAnchor="middle" fill="#E2E8F0" fontSize="9.5">Strict JSON Output Schema</text>
          <rect x="200" y="86" width="134" height="24" rx="8" fill="#131927" stroke="#475569" strokeWidth="1" />
          <text x="267" y="102" textAnchor="middle" fill="#94A3B8" fontSize="9">Offline Keyword Fallback</text>

          <line x1="354" y1="75" x2="390" y2="75" stroke="#22D3EE" strokeWidth="2" />
          <polygon points="390,70 399,75 390,80" fill="#22D3EE" />

          <rect x="402" y="32" width="146" height="86" rx="14" fill="#0F1F2E" stroke="#22D3EE" strokeWidth="1.6" />
          <text x="475" y="57" textAnchor="middle" fill="#67E8F9" fontSize="11" fontWeight="700">Actionable Brief</text>
          <text x="475" y="75" textAnchor="middle" fill="#CBD5E1" fontSize="9.5">• Root-cause hint</text>
          <text x="475" y="90" textAnchor="middle" fill="#CBD5E1" fontSize="9.5">• SQL check query</text>
          <text x="475" y="105" textAnchor="middle" fill="#CBD5E1" fontSize="9.5">• Saved to Vault</text>
        </svg>
      );

    case "resume_metrics":
      return (
        <svg
          role="img"
          aria-label="Resume bullet upgrade formula transforming a plain tool list into Action plus Tech Stack plus Verifiable Metric"
          viewBox="0 0 560 148"
          className="h-auto w-full"
        >
          <rect x="10" y="34" width="146" height="78" rx="14" fill="#1C1924" stroke="#64748B" strokeDasharray="4 4" strokeWidth="1.5" />
          <text x="83" y="59" textAnchor="middle" fill="#94A3B8" fontSize="10.5" fontWeight="700">Generic Bullet</text>
          <text x="83" y="78" textAnchor="middle" fill="#64748B" fontSize="9.5">&quot;Built API with Python,</text>
          <text x="83" y="93" textAnchor="middle" fill="#64748B" fontSize="9.5">FastAPI, and SQL&quot;</text>

          <line x1="156" y1="73" x2="190" y2="73" stroke="#34D399" strokeWidth="2" />
          <polygon points="190,68 199,73 190,78" fill="#34D399" />

          <rect x="202" y="20" width="346" height="106" rx="16" fill="#0B221D" stroke="#34D399" strokeWidth="1.75" />
          <text x="375" y="44" textAnchor="middle" fill="#6EE7B7" fontSize="11.5" fontWeight="700">Production-Style Formula</text>

          <rect x="218" y="56" width="96" height="52" rx="10" fill="#112D27" stroke="#34D399" strokeOpacity="0.5" />
          <text x="266" y="77" textAnchor="middle" fill="#F1F5F9" fontSize="10.5" fontWeight="700">1. Action</text>
          <text x="266" y="94" textAnchor="middle" fill="#A7F3D0" fontSize="9">Automated / Built</text>

          <rect x="326" y="56" width="96" height="52" rx="10" fill="#112D27" stroke="#22D3EE" strokeOpacity="0.5" />
          <text x="374" y="77" textAnchor="middle" fill="#F1F5F9" fontSize="10.5" fontWeight="700">2. Stack</text>
          <text x="374" y="94" textAnchor="middle" fill="#67E8F9" fontSize="9">FastAPI + SQL</text>

          <rect x="434" y="56" width="98" height="52" rx="10" fill="#112D27" stroke="#FBBF24" strokeOpacity="0.6" />
          <text x="483" y="77" textAnchor="middle" fill="#F1F5F9" fontSize="10.5" fontWeight="700">3. Proof</text>
          <text x="483" y="94" textAnchor="middle" fill="#FDE68A" fontSize="9">Rows / Tests / 0 PHI</text>
        </svg>
      );

    case "dbt_lineage":
      return (
        <svg
          role="img"
          aria-label="dbt data lineage showing raw synthetic claims transforming into tested stg_claims staging model and then mart_rework_rates analytics table"
          viewBox="0 0 560 150"
          className="h-auto w-full"
        >
          <rect x="10" y="38" width="140" height="72" rx="14" fill="#1D1A14" stroke="#FBBF24" strokeOpacity="0.6" strokeWidth="1.5" />
          <text x="80" y="64" textAnchor="middle" fill="#FDE68A" fontSize="11" fontWeight="700">raw_claims</text>
          <text x="80" y="81" textAnchor="middle" fill="#CBD5E1" fontSize="9.5">Weekly synthetic</text>
          <text x="80" y="96" textAnchor="middle" fill="#94A3B8" fontSize="9">landing table</text>

          <line x1="150" y1="74" x2="188" y2="74" stroke="#FBBF24" strokeWidth="2" />
          <polygon points="188,69 197,74 188,79" fill="#FBBF24" />

          <rect x="200" y="26" width="164" height="96" rx="15" fill="#102130" stroke="#22D3EE" strokeWidth="1.75" />
          <text x="282" y="52" textAnchor="middle" fill="#67E8F9" fontSize="11.5" fontWeight="700">stg_claims.sql</text>
          <text x="282" y="71" textAnchor="middle" fill="#E2E8F0" fontSize="9.5">Clean types + trim</text>
          <text x="282" y="88" textAnchor="middle" fill="#34D399" fontSize="9.5">✓ unique(claim_id)</text>
          <text x="282" y="104" textAnchor="middle" fill="#34D399" fontSize="9.5">✓ not_null(cdt_code)</text>

          <line x1="364" y1="74" x2="400" y2="74" stroke="#34D399" strokeWidth="2" />
          <polygon points="400,69 409,74 400,79" fill="#34D399" />

          <rect x="412" y="34" width="138" height="80" rx="14" fill="#0B231D" stroke="#34D399" strokeWidth="1.75" />
          <text x="481" y="61" textAnchor="middle" fill="#A7F3D0" fontSize="11" fontWeight="700">mart_rework_rates</text>
          <text x="481" y="79" textAnchor="middle" fill="#CBD5E1" fontSize="9.5">Clean load % &amp; trend</text>
          <text x="481" y="95" textAnchor="middle" fill="#6EE7B7" fontSize="9">Dashboard-ready</text>
        </svg>
      );

    default:
      return (
        <svg
          role="img"
          aria-label="Four-step micro-quest loop: Scope small, Build hands-on, Verify outcome, and Capture takeaway for XP"
          viewBox="0 0 560 132"
          className="h-auto w-full"
        >
          {[
            { x: 10, title: "1. Scope", sub: "15–30m win" },
            { x: 150, title: "2. Build", sub: "Hands-on slice" },
            { x: 290, title: "3. Verify", sub: "Test edge case" },
            { x: 430, title: "4. Capture", sub: "Log note + XP" },
          ].map((step, i) => (
            <g key={step.title}>
              <rect
                x={step.x}
                y="32"
                width="118"
                height="68"
                rx="14"
                fill="#111A2B"
                stroke={accentHex}
                strokeOpacity={i === 3 ? "0.9" : "0.55"}
                strokeWidth="1.5"
              />
              <text x={step.x + 59} y="61" textAnchor="middle" fill="#F1F5F9" fontSize="11.5" fontWeight="700">
                {step.title}
              </text>
              <text x={step.x + 59} y="80" textAnchor="middle" fill="#94A3B8" fontSize="9.5">
                {step.sub}
              </text>
              {i < 3 && (
                <>
                  <line x1={step.x + 118} y1="66" x2={step.x + 140} y2="66" stroke={accentHex} strokeWidth="2" />
                  <polygon
                    points={`${step.x + 140},61 ${step.x + 148},66 ${step.x + 140},71`}
                    fill={accentHex}
                  />
                </>
              )}
            </g>
          ))}
        </svg>
      );
  }
}
