"use client";

import { SOURCES } from "@/data/sources";
import type { ActionId, ComputedPlan, HouseholdInputs, ResolvedBrief } from "@/domain/types";

const ACTION_TITLES: Record<ActionId, string> = {
  shift_walk: "Shift flexible outdoor walk",
  indoor_postpone_walk: "Keep walk indoors or postpone",
  switch_commute_bus: "Switch round-trip commute to intracity bus",
  switch_commute_walk: "Compare walking commute",
  use_vented_exhaust: "Run vented kitchen exhaust",
  reduce_indoor_combustion: "Reduce indoor combustion & smoke",
  consider_hepa_cleaner: "Use particle air cleaner support",
};

function shortIndoorTitle(actionId: string, fallback: string): string {
  if (actionId === "use_vented_exhaust") return "Run vented kitchen exhaust";
  if (actionId === "reduce_indoor_combustion") return "Skip indoor smoke and cover pans";
  if (actionId === "consider_hepa_cleaner") return "Run particle air cleaner";
  return fallback;
}

export interface IndoorAndBriefPanelProps {
  plan: ComputedPlan;
  inputs: HouseholdInputs;
  briefResult: ResolvedBrief | null;
  isLoadingBrief: boolean;
  planNotice: string | null;
  briefError: string | null;
  copyStatus: "idle" | "copied" | "fallback";
  extraClassName?: string;
  onUpdateInputs: (updater: (prev: HouseholdInputs) => HouseholdInputs) => void;
  onExplainMyPlan: () => void;
  onCopyCommunityNote: () => void;
}

function IndoorActionCard({
  plan,
  inputs,
  onUpdateInputs,
}: Pick<IndoorAndBriefPanelProps, "plan" | "inputs" | "onUpdateInputs">) {
  const indoorAction = plan.primaryIndoorAction;

  return (
    <div className="bottom-left" data-testid="indoor-card">
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "baseline",
          gap: "4px 12px",
          marginBottom: 8,
        }}
      >
        <span className="kicker" style={{ whiteSpace: "nowrap" }}>
          At home
        </span>
        <span className="kicker" style={{ color: "var(--teal)" }}>
          {indoorAction.impactDirection}
        </span>
      </div>

      <h2
        aria-live="polite"
        className="editorial-h2"
        style={{ marginBottom: 8 }}
        data-testid="primary-indoor-action"
      >
        {shortIndoorTitle(indoorAction.id, indoorAction.title)}
      </h2>
      <p style={{ margin: "0 0 12px", fontSize: "0.94rem", color: "var(--ink-secondary)" }}>
        {indoorAction.reason}
      </p>

      <div className="hairline-box">
        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={inputs.hasVentedExhaust}
            onChange={(e) =>
              onUpdateInputs((prev) => ({ ...prev, hasVentedExhaust: e.target.checked }))
            }
          />
          Outdoor-vented kitchen exhaust available
        </label>
      </div>

      <details className="disclosure">
        <summary>More indoor settings, caveats &amp; sources</summary>
        <div className="disclosure-body">
          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", marginBottom: 8 }}>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={inputs.hasAirCleaner}
                onChange={(e) =>
                  onUpdateInputs((prev) => ({ ...prev, hasAirCleaner: e.target.checked }))
                }
              />
              HEPA particle air cleaner at home
            </label>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={inputs.usesIncenseOrSmoke}
                onChange={(e) =>
                  onUpdateInputs((prev) => ({ ...prev, usesIncenseOrSmoke: e.target.checked }))
                }
              />
              Incense / dhoop / candles used indoors
            </label>
          </div>

          <p className="muted-text" style={{ margin: "0 0 6px", fontSize: "0.82rem" }}>
            <strong>Caveat:</strong> {indoorAction.caveat}
          </p>

          {plan.indoorActions.slice(1).map((extra, i) => (
            <p key={`${extra.id}-${i}`} style={{ margin: "0 0 6px", fontSize: "0.82rem" }}>
              <strong>Also helpful:</strong> {extra.title} — {extra.reason}
            </p>
          ))}

          <div style={{ fontSize: "0.8rem" }}>
            Sources:{" "}
            {indoorAction.sourceIds.map((sid) => {
              const src = SOURCES[sid];
              return src ? (
                <a
                  key={sid}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ marginRight: 10 }}
                >
                  {src.organization}
                </a>
              ) : null;
            })}
          </div>
        </div>
      </details>
    </div>
  );
}

function GroundedBriefOutput({ briefResult }: { briefResult: ResolvedBrief }) {
  return (
    <div data-testid="brief-output" role="status" aria-live="polite">
      {briefResult.fallbackReason && (
        <p className="muted-text" style={{ margin: "6px 0 0", fontSize: "0.8rem" }}>
          {briefResult.fallbackReason}
        </p>
      )}

      <ol className="brief-list">
        {briefResult.brief.reasons.map((item) => (
          <li key={item.actionId} className="brief-item">
            <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>
              {ACTION_TITLES[item.actionId]}
            </div>
            <p style={{ margin: "3px 0 4px", fontSize: "0.88rem", color: "var(--ink-secondary)" }}>
              {item.explanation}
            </p>
            <div className="muted-text" style={{ fontSize: "0.76rem" }}>
              Evidence:{" "}
              {item.evidenceIds.map((evId) => (
                <span key={evId} style={{ marginRight: 8 }}>
                  <code>{evId}</code>
                </span>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function CommunityNoteDisclosure({
  communityNote,
  copyStatus,
  onCopyCommunityNote,
}: {
  communityNote: string;
  copyStatus: "idle" | "copied" | "fallback";
  onCopyCommunityNote: () => void;
}) {
  return (
    <details className="disclosure">
      <summary>Community note &amp; evidence details</summary>
      <div className="disclosure-body">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            marginBottom: 8,
          }}
        >
          <span className="muted-text" style={{ fontSize: "0.8rem" }}>
            Includes routine times and modeled estimates. Review before sharing with family or
            residents&apos; groups.
          </span>
          <button type="button" className="btn btn-small" onClick={onCopyCommunityNote}>
            Copy community note
          </button>
        </div>

        <pre
          style={{
            whiteSpace: "pre-wrap",
            fontFamily: "inherit",
            fontSize: "0.82rem",
            background: "var(--bg-paper)",
            padding: 10,
            border: "1px solid var(--hairline)",
            margin: 0,
          }}
          data-testid="community-note-preview"
        >
          {communityNote}
        </pre>

        {copyStatus === "copied" && (
          <p
            role="status"
            className="muted-text"
            style={{ margin: "6px 0 0", color: "var(--teal)" }}
          >
            Copied to clipboard.
          </p>
        )}

        {copyStatus === "fallback" && (
          <div style={{ marginTop: 8 }}>
            <label
              htmlFor="community-note-fallback"
              style={{ fontSize: "0.8rem", fontWeight: 600 }}
            >
              Copy manually:
            </label>
            <textarea
              id="community-note-fallback"
              readOnly
              rows={4}
              value={communityNote}
              onFocus={(e) => e.currentTarget.select()}
              style={{ width: "100%", marginTop: 4, padding: 6 }}
            />
          </div>
        )}
      </div>
    </details>
  );
}

/** Present applicable indoor actions, the grounded brief, and a bulletin to review before sharing. */
export function IndoorAndBriefPanel({
  plan,
  inputs,
  briefResult,
  isLoadingBrief,
  planNotice,
  briefError,
  copyStatus,
  extraClassName = "",
  onUpdateInputs,
  onExplainMyPlan,
  onCopyCommunityNote,
}: IndoorAndBriefPanelProps) {
  return (
    <section
      id="athome"
      tabIndex={-1}
      className={`bottom-split ${extraClassName}`}
      aria-label="At home actions and grounded plan summary"
    >
      <IndoorActionCard plan={plan} inputs={inputs} onUpdateInputs={onUpdateInputs} />

      <div className="bottom-right" data-testid="brief-card">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "baseline",
            gap: "4px 12px",
            marginBottom: 8,
          }}
        >
          <span className="kicker" style={{ whiteSpace: "nowrap" }}>
            Grounded brief
          </span>
          {briefResult && (
            <span
              className="kicker"
              style={{
                color:
                  briefResult.generationMode === "gemini" ? "var(--teal)" : "var(--ink-secondary)",
              }}
              data-testid="generation-mode-badge"
            >
              {briefResult.generationMode === "gemini"
                ? `Gemini-ranked brief (${briefResult.modelId ?? "Flash"}) · reviewed explanations`
                : "Rules-based brief"}
            </span>
          )}
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "baseline",
            gap: 10,
          }}
        >
          <h2 className="editorial-h2">Grounded plan summary</h2>
          <button
            type="button"
            className="btn btn-small"
            disabled={isLoadingBrief}
            onClick={onExplainMyPlan}
          >
            {isLoadingBrief ? "Explaining…" : "Explain my plan"}
          </button>
        </div>

        {planNotice && (
          <div role="status" className="alert-inline alert-inline-amber" style={{ marginTop: 10 }}>
            {planNotice}
          </div>
        )}

        {briefError && (
          <div role="alert" className="alert-inline alert-inline-danger" style={{ marginTop: 10 }}>
            {briefError}
          </div>
        )}

        {briefResult ? (
          <GroundedBriefOutput briefResult={briefResult} />
        ) : (
          <p className="muted-text" style={{ margin: "10px 0 0" }}>
            Select <strong>Explain my plan</strong> to prioritize your walk, commute, and indoor
            choices from verified household facts.
          </p>
        )}

        <details className="disclosure" data-testid="prompt-bundle-disclosure">
          <summary>Prompt &amp; fact bundle sent to Gemini</summary>
          <div className="disclosure-body">
            <p className="muted-text" style={{ margin: "0 0 8px", fontSize: "0.8rem" }}>
              Verified household facts passed to <code>/api/brief</code> (updates live as you edit
              inputs; validated against <code>factsById</code> on return):
            </p>
            <pre
              tabIndex={0}
              role="region"
              aria-label="Prompt and fact bundle JSON"
              style={{
                whiteSpace: "pre-wrap",
                fontFamily: "var(--font-sans), ui-monospace, monospace",
                fontSize: "0.76rem",
                background: "var(--bg-paper)",
                padding: 10,
                border: "1px solid var(--hairline)",
                margin: 0,
                maxHeight: 220,
                overflowY: "auto",
              }}
              data-testid="prompt-bundle-json"
            >
              {JSON.stringify(plan.factBundle, null, 2)}
            </pre>
          </div>
        </details>

        <CommunityNoteDisclosure
          communityNote={plan.communityNote}
          copyStatus={copyStatus}
          onCopyCommunityNote={onCopyCommunityNote}
        />
      </div>
    </section>
  );
}
