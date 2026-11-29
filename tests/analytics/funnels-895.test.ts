import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../src/integrations/supabase/client", () => ({ supabase: { rpc: vi.fn() } }));

import {
  CASE_FUNNEL_STEPS,
  SITE_FUNNEL_STEPS,
  buildFunnel,
  caseUntracked,
  hktDate,
} from "../../src/features/analytics/funnels";
import { siteFunnelPayload } from "../../src/features/tracking/engagement-client";

describe("#895 site-funnel payload (no PII)", () => {
  it("only ever sends event, viewer key, locale and viewport", () => {
    const payload = siteFunnelPayload("case_request_submitted", {
      viewerKey: "0f0f0f0f-1111-2222-3333-444455556666",
      pathname: "/zh/case-request?name=Mrs%20Chan&phone=91234567",
      width: 390,
    });
    expect(Object.keys(payload).sort()).toEqual([
      "p_event_type",
      "p_locale",
      "p_viewer_key",
      "p_viewport",
    ]);
    expect(payload).toMatchObject({ p_locale: "zh", p_viewport: "mobile" });
    expect(JSON.stringify(payload)).not.toMatch(/Chan|9123|case-request|@/);
    expect(
      siteFunnelPayload("landing_view", { viewerKey: "x", pathname: "/en", width: 1280 }),
    ).toMatchObject({ p_locale: "en", p_viewport: "desktop" });
  });

  it("the write RPC rejects anything outside the enums and the key pattern", () => {
    const sql = readFileSync(
      new URL(
        "../../supabase/migrations/20261129120000_issue_895_site_funnel.sql",
        import.meta.url,
      ),
      "utf8",
    );
    expect(sql).toMatch(/p_viewer_key !~ '\^\(\[0-9a-f-\]\{8,64\}\|anonymous\)\$'/);
    expect(sql).toMatch(/p_locale not in \('en', 'zh'\)/);
    expect(sql).toMatch(/interval '90 days'/);
    // The raw table has no free-text columns.
    const table = sql.slice(sql.indexOf("create table if not exists public.site_funnel_events"));
    const columns = table.slice(0, table.indexOf(");")).match(/^\s{2}(\w+)\s/gm) ?? [];
    expect(columns.map((c) => c.trim())).toEqual([
      "id",
      "event_type",
      "viewer_key",
      "locale",
      "viewport",
      "created_at",
    ]);
  });
});

describe("#895 funnel math", () => {
  it("computes conversion and drop-off step to step", () => {
    const steps = buildFunnel(
      SITE_FUNNEL_STEPS,
      new Map([
        ["landing_view", 200],
        ["explore_search_used", 100],
        ["tutor_saved", 25],
      ]),
    );
    expect(steps[0]).toMatchObject({ count: 200, conversionPct: null });
    expect(steps[1]).toMatchObject({ count: 100, conversionPct: 50, dropOff: 100 });
    expect(steps[2]).toMatchObject({ count: 25, conversionPct: 25, dropOff: 75 });
    expect(steps[3]).toMatchObject({ count: 0, conversionPct: 0 });
  });

  it("un-emitted #891 milestones are 'not tracked', never a fake zero", () => {
    const untracked = caseUntracked([
      { event_type: "tutor_profile_viewed", ever_emitted: false },
      { event_type: "tutor_requested", ever_emitted: false },
    ]);
    const steps = buildFunnel(CASE_FUNNEL_STEPS, new Map([["tutor_requested", 4]]), untracked);
    expect(steps[0]).toMatchObject({ key: "tutor_profile_viewed", untracked: true, count: null });
    expect(steps[1]).toMatchObject({ key: "tutor_requested", untracked: false, count: 4 });
  });

  it("uses HKT calendar days", () => {
    expect(hktDate(new Date("2026-11-30T17:00:00Z"))).toBe("2026-12-01");
    expect(hktDate(new Date("2026-11-30T17:00:00Z"), 1)).toBe("2026-11-30");
  });
});
