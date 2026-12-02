import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useTranslation } from "react-i18next";
import { Building2, Copy, ShieldAlert } from "lucide-react";
import { toast } from "sonner";

import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioCards } from "@/components/ui/radio-cards";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { submitCentreCaseRequest } from "@/features/cases/centre-case.functions";
import {
  getCurriculumOptionsForLevel,
  getSubjectOptionsForCurriculum,
} from "@/features/cases/case-options";
import { SECONDARY_BANDS } from "@/features/cases/case-verticals";
import { useAuth } from "@/features/auth/useAuth";
import { useMyOrganization } from "@/features/business/useMyOrganization";
import { FEE_TERMS_VERSION } from "@/features/legal/terms";
import { SUPPORTED_CURRENCIES } from "@/lib/money";
import { TUTOR_POOL_MESSAGE, isTutorPoolRequest } from "@/features/cases/centre-request-rules";
import { OVERFLOW_ACTIVE_CAP, referralLink } from "@/features/cases/overflow-lane";

export const Route = createFileRoute("/_authenticated/business/cases/new")({
  head: () => ({
    meta: [{ title: "New case request | MatchMax" }, { name: "robots", content: "noindex" }],
  }),
  component: CentreCaseRequestPage,
});

type Lane = "overflow" | "refer";

/**
 * #815 §2.11 (AC-OV-1): the two Partner Org lanes. Lane A posts an overflow
 * case for the org's own student; lane B sends the parent to the normal B2C
 * request form, so the org submits nothing. Rendered at the top of both
 * branches so an org can switch without losing the page.
 */
function LanePicker({ lane, onChange }: { lane: Lane; onChange: (lane: Lane) => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      <p className="text-sm font-semibold text-[color:var(--ink)]">
        {t("case_intake.overflow_lane_title")}
      </p>
      <RadioCards
        layout="list"
        aria-label={t("case_intake.overflow_lane_title")}
        value={lane}
        onValueChange={(next) => onChange(next === "refer" ? "refer" : "overflow")}
        options={[
          { value: "overflow", label: t("case_intake.overflow_lane_a") },
          { value: "refer", label: t("case_intake.overflow_lane_b") },
        ]}
      />
      <p className="text-xs leading-relaxed text-muted-foreground">
        {lane === "overflow"
          ? t("case_intake.overflow_lane_a_hint")
          : t("case_intake.overflow_lane_b_hint")}
      </p>
    </div>
  );
}

// Issue #412 E, the 4-part Cap.57-safe triage. MatchMax facilitates only
// Contracts for Services with independent educators; employment/staff
// recruitment is hard-blocked, and third-party/unsure answers drop the
// request into compliance_hold for manual staff review before matching.
function CentreCaseRequestPage() {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const { organization, membership, isLoading: orgLoading } = useMyOrganization();
  const submitFn = useServerFn(submitCentreCaseRequest);
  const [submitting, setSubmitting] = useState(false);
  const [blocked, setBlocked] = useState(false);
  // #815 §2.11: lane A is the org's own student, lane B a parent referral.
  const [lane, setLane] = useState<Lane>("overflow");
  // Lane A net rate to the tutor, paid off-platform, optional.
  const [netRate, setNetRate] = useState("");

  const [form, setForm] = useState({
    // Case basics
    supportType: "subject_tutoring",
    academicLevel: "",
    secondaryBand: "",
    curriculum: "",
    subject1: "",
    subject2: "",
    mode: "",
    district: "",
    budgetMin: "",
    budgetMax: "",
    budgetCurrency: "HKD",
    packageType: "ongoing_1_5",
    studentCount: "1",
    studentFirstName: "",
    rateUnit: "hr",
    notes: "",
    // Part 1: engagement category (hard gate)
    engagementCategory: "",
    // Part 2: contracting, payment & financial arrangements
    contractingEntity: "organisation_self",
    feeStructure: "hourly",
    feeAmount: "",
    feeOpenToCounter: false,
    premisesProvider: "organisation",
    // Part 3: scope of services & non-integration
    scopeDescription: "",
    adminDutiesRequired: "",
    replacesVacancy: "",
    // Part 4: educator autonomy & genuine choice
    methodologyOwner: "educator",
    otherClientsAllowed: "yes",
    substitutionAllowed: "open",
    feeAck: false,
    // #709: explicit Cap. 57 independent-contractor attestation, required
    // before the submit button unlocks.
    cap57Ack: false,
  });

  const setField = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));

  const curriculumOptions = getCurriculumOptionsForLevel(form.academicLevel);
  const subjectOptions = getSubjectOptionsForCurriculum(form.curriculum);

  const handleCategoryChange = (value: string) => {
    // Part 1 hard gate: the employment option never submits, the modal
    // explains the marketplace boundary instead.
    if (value === "employment") {
      setBlocked(true);
      return;
    }
    setField({ engagementCategory: value });
  };

  // #815 §2.8 (AC-C1-1): catch a tutor-pool request before submit.
  const poolRequest = isTutorPoolRequest(form.notes, form.scopeDescription);
  const incomplete =
    poolRequest ||
    !form.studentFirstName.trim() ||
    !form.academicLevel ||
    !form.curriculum ||
    !form.subject1 ||
    !form.mode ||
    !form.engagementCategory ||
    !form.scopeDescription.trim() ||
    !form.adminDutiesRequired ||
    !form.replacesVacancy ||
    !form.feeAck ||
    !form.cap57Ack;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!organization) return;
    setSubmitting(true);
    try {
      const result = await submitFn({
        data: {
          orgId: organization.id,
          supportType: form.supportType as "subject_tutoring" | "admissions",
          academicLevel: form.academicLevel as
            "Kindergarten" | "Primary" | "Secondary" | "University",
          secondaryBand: form.academicLevel === "Secondary" ? form.secondaryBand : null,
          curriculum: form.curriculum,
          subjects: [form.subject1, form.subject2].map((s) => s.trim()).filter(Boolean),
          mode: form.mode as "online" | "offline" | "both",
          district: form.mode !== "online" ? form.district || null : null,
          budgetMin: form.budgetMin ? Number(form.budgetMin) : null,
          budgetMax: form.budgetMax ? Number(form.budgetMax) : null,
          budgetCurrency: form.budgetCurrency,
          // #815 §2.11: lane A net rate to the tutor, blank means "not set".
          netRateHkd: netRate.trim() === "" ? null : Number(netRate),
          packageType: form.packageType as "ongoing_1_5" | "short_20" | "pro_bono",
          studentCount: 1,
          studentFirstName: form.studentFirstName.trim(),
          rateUnit: form.rateUnit as "hr" | "lesson" | "month",
          notes: form.notes.trim() || null,
          triage: {
            engagementCategory: form.engagementCategory as
              "independent_services" | "third_party" | "unsure",
            contractingEntity: form.contractingEntity as "organisation_self" | "third_party",
            feeStructure: form.feeStructure as "hourly" | "per_session" | "revenue_split",
            feeAmount: form.feeAmount.trim() || null,
            feeOpenToCounter: form.feeOpenToCounter,
            premisesProvider: form.premisesProvider as
              "organisation" | "educator" | "online_shared",
            scopeDescription: form.scopeDescription.trim(),
            adminDutiesRequired: form.adminDutiesRequired as "no" | "yes" | "unsure",
            replacesVacancy: form.replacesVacancy as "no" | "yes",
            methodologyOwner: form.methodologyOwner as "educator" | "mutual" | "centre_controlled",
            otherClientsAllowed: form.otherClientsAllowed as "yes" | "no",
            substitutionAllowed: form.substitutionAllowed as "yes" | "no" | "open",
          },
          feeAck: true,
          cap57Ack: true,
        },
      });
      toast.success(
        result.status === "compliance_hold"
          ? "Request submitted, placed on compliance hold for a quick review before it can go to educators."
          : `Request ${result.caseCode} submitted to the matching desk.`,
      );
      navigate({ to: "/business", search: { tab: "cases" } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to submit request");
    } finally {
      setSubmitting(false);
    }
  };

  if (!loading && !user) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <SiteHeader />
        <main className="flex flex-1 items-center justify-center">
          <p className="text-sm text-muted-foreground">Sign in to continue.</p>
        </main>
        <SiteFooter />
      </div>
    );
  }

  if (orgLoading || loading) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <SiteHeader />
        <main className="flex flex-1 items-center justify-center">
          <p className="text-sm text-muted-foreground">{t("common.loading.content")}</p>
        </main>
        <SiteFooter />
      </div>
    );
  }

  if (!membership || !organization) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <SiteHeader />
        <main className="flex flex-1 items-center justify-center px-4">
          <p className="text-sm text-muted-foreground">
            Create an Education Partner account first.
          </p>
        </main>
        <SiteFooter />
      </div>
    );
  }

  // #815 §2.11 (AC-OV-2): a parent referral is a normal B2C case, so the org
  // submits nothing. Hide the centre form and hand over the referral link.
  if (lane === "refer") {
    // SSR-safe: the origin is only available in the browser; the refer lane
    // renders after hydration in practice, and an empty prefix degrades to the
    // relative path rather than throwing.
    const referralUrl = `${typeof window === "undefined" ? "" : window.location.origin}${referralLink(organization.slug)}`;
    const copyReferral = async () => {
      try {
        await navigator.clipboard.writeText(referralUrl);
        toast.success(t("case_intake.overflow_referral_copied"));
      } catch {
        toast.error(t("settings.referrals.copy_error"));
      }
    };

    return (
      <div className="flex min-h-screen flex-col bg-background">
        <SiteHeader />
        <main className="flex-1 py-12">
          <div className="mx-auto max-w-2xl px-4 sm:px-6">
            <div className="text-center">
              <span className="inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
                <Building2 className="h-3.5 w-3.5" /> Education Partner
              </span>
              <h1 className="mt-4 text-3xl font-bold tracking-tight text-[color:var(--ink)]">
                New case request
              </h1>
              <p className="mt-3 text-sm text-muted-foreground sm:text-base">
                Engage an independent educator for a course module, exam clinic, or class series.
                MatchMax does not provide staff or employment recruitment, every request is screened
                before it can reach educators.
              </p>
            </div>

            <div className="mt-8 space-y-5 rounded-lg border border-border bg-card p-6 sm:p-8">
              <LanePicker lane={lane} onChange={setLane} />
              <div className="space-y-1.5 border-t border-border pt-5">
                <Label htmlFor="overflow-referral-link">
                  {t("case_intake.overflow_referral_link")}
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="overflow-referral-link"
                    readOnly
                    value={referralUrl}
                    onFocus={(event) => event.currentTarget.select()}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="shrink-0 gap-2 font-semibold"
                    onClick={() => void copyReferral()}
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                    {t("desk.quick.copy")}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </main>
        <SiteFooter />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <SiteHeader />
      <main className="flex-1 py-12">
        <div className="mx-auto max-w-2xl px-4 sm:px-6">
          <div className="text-center">
            <span className="inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
              <Building2 className="h-3.5 w-3.5" /> Education Partner
            </span>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-[color:var(--ink)]">
              New case request
            </h1>
            <p className="mt-3 text-sm text-muted-foreground sm:text-base">
              Engage an independent educator for a course module, exam clinic, or class series.
              MatchMax does not provide staff or employment recruitment, every request is screened
              before it can reach educators.
            </p>
          </div>

          <form
            onSubmit={(event) => {
              void handleSubmit(event);
            }}
            className="mt-8 space-y-5 rounded-lg border border-border bg-card p-6 sm:p-8"
          >
            {/* #815 §2.11: lane picker sits before the case basics. */}
            <LanePicker lane={lane} onChange={setLane} />

            {/* Case basics */}
            <div className="space-y-4">
              <p className="text-sm font-semibold text-[color:var(--ink)]">What do you need?</p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Request type</Label>
                  <Select
                    value={form.supportType}
                    onValueChange={(v) => setField({ supportType: v })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="subject_tutoring">Subject tutoring</SelectItem>
                      <SelectItem value="admissions">Admissions support</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Academic level *</Label>
                  <Select
                    value={form.academicLevel}
                    onValueChange={(v) =>
                      setField({ academicLevel: v, curriculum: "", subject1: "", subject2: "" })
                    }
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select level" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Kindergarten">Kindergarten</SelectItem>
                      <SelectItem value="Primary">Primary</SelectItem>
                      <SelectItem value="Secondary">Secondary</SelectItem>
                      <SelectItem value="University">University</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {form.academicLevel === "Secondary" ? (
                <div className="space-y-1.5">
                  <Label>Secondary band</Label>
                  <SearchableSelect
                    value={form.secondaryBand}
                    onChange={(v) => setField({ secondaryBand: v })}
                    options={SECONDARY_BANDS.map((b) => ({ value: b, label: b }))}
                    placeholder="Junior or senior secondary"
                    searchPlaceholder="Search band..."
                  />
                </div>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Curriculum *</Label>
                  <SearchableSelect
                    value={form.curriculum}
                    onChange={(v) => setField({ curriculum: v, subject1: "", subject2: "" })}
                    options={curriculumOptions}
                    placeholder={
                      form.academicLevel ? "Select curriculum" : "Pick an academic level first"
                    }
                    searchPlaceholder="Search curriculum..."
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Subject *</Label>
                  <SearchableSelect
                    value={form.subject1}
                    onChange={(v) => setField({ subject1: v })}
                    options={subjectOptions}
                    placeholder={form.curriculum ? "Select subject" : "Pick a curriculum first"}
                    searchPlaceholder="Search subject..."
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Second subject (optional)</Label>
                  <SearchableSelect
                    value={form.subject2}
                    onChange={(v) => setField({ subject2: v })}
                    options={subjectOptions}
                    placeholder="None"
                    searchPlaceholder="Search subject..."
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Delivery mode *</Label>
                  <Select value={form.mode} onValueChange={(v) => setField({ mode: v })}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select mode" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="offline">In person</SelectItem>
                      <SelectItem value="online">Online</SelectItem>
                      <SelectItem value="both">Either</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {form.mode && form.mode !== "online" ? (
                <div className="space-y-1.5">
                  <Label>Nearest MTR station / district</Label>
                  <Input
                    maxLength={80}
                    value={form.district}
                    onChange={(e) => setField({ district: e.target.value })}
                  />
                </div>
              ) : null}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Service fee budget (per hour)</Label>
                  <div className="flex items-center gap-2">
                    <Select
                      value={form.budgetCurrency}
                      onValueChange={(v) => setField({ budgetCurrency: v })}
                    >
                      <SelectTrigger aria-label="Budget currency" className="w-24 shrink-0 px-3">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SUPPORTED_CURRENCIES.map((code) => (
                          <SelectItem key={code} value={code}>
                            {code}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Input
                      aria-label="Minimum budget"
                      placeholder="Min"
                      inputMode="numeric"
                      value={form.budgetMin}
                      onChange={(e) =>
                        setField({ budgetMin: e.target.value.replace(/[^\d]/g, "") })
                      }
                    />
                    <span className="text-sm font-bold text-muted-foreground">&ndash;</span>
                    <Input
                      aria-label="Maximum budget"
                      placeholder="Max"
                      inputMode="numeric"
                      value={form.budgetMax}
                      onChange={(e) =>
                        setField({ budgetMax: e.target.value.replace(/[^\d]/g, "") })
                      }
                    />
                  </div>
                </div>
                {/* #815 §2.8: one named student per request. */}
                <div className="space-y-1.5">
                  <Label htmlFor="centre-student-first-name">Student's first name</Label>
                  <Input
                    id="centre-student-first-name"
                    maxLength={40}
                    autoComplete="off"
                    value={form.studentFirstName}
                    onChange={(e) => setField({ studentFirstName: e.target.value })}
                  />
                  <p className="text-xs text-muted-foreground">
                    One named student per request. First name only.
                  </p>
                </div>
              </div>
              {/* #815 §2.11 (AC-OV-1): lane A net rate, optional and paid
                  off-platform, so MatchMax never takes a cut of it. */}
              <div className="space-y-1.5">
                <Label htmlFor="centre-net-rate">{t("case_intake.overflow_net_rate")}</Label>
                <Input
                  id="centre-net-rate"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1}
                  value={netRate}
                  onChange={(e) => setNetRate(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  {t("case_intake.overflow_cap", { cap: OVERFLOW_ACTIVE_CAP })}
                </p>
              </div>
              {poolRequest ? (
                <p className="rounded-[var(--radius-control)] border border-destructive/40 bg-destructive/[0.07] p-3 text-sm">
                  {TUTOR_POOL_MESSAGE}
                </p>
              ) : null}
              <div className="space-y-1.5">
                <Label>Extra notes for the matching desk (optional)</Label>
                <Textarea
                  rows={3}
                  maxLength={500}
                  value={form.notes}
                  onChange={(e) => setField({ notes: e.target.value })}
                />
              </div>
            </div>

            {/* Part 1: engagement category (hard gate) */}
            <div className="space-y-3 rounded-lg border border-border p-4">
              <p className="text-sm font-semibold text-[color:var(--ink)]">
                Part 1: Nature of this request *
              </p>
              <div className="space-y-2">
                <RadioCards
                  layout="list"
                  aria-label="Nature of this request"
                  value={form.engagementCategory}
                  onValueChange={handleCategoryChange}
                  options={[
                    {
                      value: "independent_services",
                      label:
                        "Engaging an independent educator for a specific course module, exam clinic, or class series (Contract for Services)",
                    },
                    {
                      value: "employment",
                      label:
                        "Recruiting a full-time or part-time staff member / employee (Contract of Employment)",
                    },
                    {
                      value: "third_party",
                      label: "Arranging services on behalf of an external third-party organisation",
                    },
                    { value: "unsure", label: "Other / Unsure" },
                  ]}
                />
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                MatchMax is an independent educator marketplace. Requests to recruit employees are
                outside our scope; unsure or third-party arrangements go to a compliance review
                before matching.
              </p>
            </div>

            {/* Part 2: contracting, payment & financial arrangements */}
            <div className="space-y-4 rounded-lg border border-border p-4">
              <p className="text-sm font-semibold text-[color:var(--ink)]">
                Part 2: Contracting &amp; payment
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Who contracts with and pays the educator?</Label>
                  <Select
                    value={form.contractingEntity}
                    onValueChange={(v) => setField({ contractingEntity: v })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="organisation_self">
                        {organization.legal_entity_name || organization.name}
                      </SelectItem>
                      <SelectItem value="third_party">A third-party organisation</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Third-party contracting goes to compliance review.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label>Proposed service fee structure</Label>
                  <Select
                    value={form.feeStructure}
                    onValueChange={(v) => setField({ feeStructure: v })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="hourly">Hourly service fee</SelectItem>
                      <SelectItem value="per_session">Per-session service fee</SelectItem>
                      <SelectItem value="revenue_split">Course revenue-split ratio %</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid items-end gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Amount or split (e.g. HK$400/hr or 70/30)</Label>
                  <Input
                    maxLength={40}
                    value={form.feeAmount}
                    onChange={(e) => setField({ feeAmount: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Who supplies the classroom &amp; equipment?</Label>
                  <Select
                    value={form.premisesProvider}
                    onValueChange={(v) => setField({ premisesProvider: v })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="organisation">Organisation</SelectItem>
                      <SelectItem value="educator">Educator</SelectItem>
                      <SelectItem value="online_shared">Online / shared</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <label className="flex gap-3 text-sm text-muted-foreground">
                <Checkbox
                  checked={form.feeOpenToCounter}
                  onCheckedChange={(checked) => setField({ feeOpenToCounter: checked === true })}
                />
                <span>Open to educator counter-proposal / negotiation.</span>
              </label>
            </div>

            {/* Part 3: scope of services, deliverables & non-integration */}
            <div className="space-y-4 rounded-lg border border-border p-4">
              <p className="text-sm font-semibold text-[color:var(--ink)]">
                Part 3: Scope of services
              </p>
              <div className="space-y-1.5">
                <Label>
                  Course module / subject / curriculum &amp; target duration * (e.g. “IBDP Physics
                  HL, 4-week intensive clinic”)
                </Label>
                <Textarea
                  rows={2}
                  maxLength={300}
                  value={form.scopeDescription}
                  onChange={(e) => setField({ scopeDescription: e.target.value })}
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>
                    Required to perform admin, reception, sales, discipline, or staff-cover duties?
                    *
                  </Label>
                  <Select
                    value={form.adminDutiesRequired}
                    onValueChange={(v) => setField({ adminDutiesRequired: v })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="no">No</SelectItem>
                      <SelectItem value="yes">Yes</SelectItem>
                      <SelectItem value="unsure">Unsure</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Yes or unsure → compliance review. Educators on MatchMax teach; they do not fill
                    staff roles.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label>Is this replacing a staff vacancy or converting an employee? *</Label>
                  <Select
                    value={form.replacesVacancy}
                    onValueChange={(v) => setField({ replacesVacancy: v })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="no">No</SelectItem>
                      <SelectItem value="yes">Yes</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Yes → compliance review; vacancy hiring is out of scope.
                  </p>
                </div>
              </div>
            </div>

            {/* Part 4: educator autonomy & genuine choice */}
            <div className="space-y-4 rounded-lg border border-border p-4">
              <p className="text-sm font-semibold text-[color:var(--ink)]">
                Part 4: Educator autonomy
              </p>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label>Teaching methodology</Label>
                  <Select
                    value={form.methodologyOwner}
                    onValueChange={(v) => setField({ methodologyOwner: v })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="educator">Educator independently</SelectItem>
                      <SelectItem value="mutual">Mutual alignment</SelectItem>
                      <SelectItem value="centre_controlled">Strictly controlled</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Free to teach other clients?</Label>
                  <Select
                    value={form.otherClientsAllowed}
                    onValueChange={(v) => setField({ otherClientsAllowed: v })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="yes">Yes</SelectItem>
                      <SelectItem value="no">No</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Substitution / delegation allowed?</Label>
                  <Select
                    value={form.substitutionAllowed}
                    onValueChange={(v) => setField({ substitutionAllowed: v })}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="yes">Yes</SelectItem>
                      <SelectItem value="no">No</SelectItem>
                      <SelectItem value="open">Open to discussion</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>

            {/* Fee notice, MatchMax's charge stays the 1.5-lesson admin fee,
                paid by the self-employed tutor (CEO lock, #412). */}
            <div className="rounded-sm border border-border bg-muted/50 p-4 text-sm">
              <p className="font-semibold">MatchMax fee</p>
              <p className="mt-1 text-muted-foreground">
                The MatchMax matching admin fee is the standard 1.5-lesson fee, 100% of Lesson 1
                plus 50% of Lesson 2, charged to the self-employed educator after the first two
                introductions. Short packages of five lessons or fewer use 20% of the package, and
                pro-bono engagements are free. Your organisation never pays MatchMax a matching fee.
                Fee Agreement version {FEE_TERMS_VERSION}.
              </p>
            </div>
            <label className="flex gap-3 text-sm text-muted-foreground">
              <Checkbox
                checked={form.feeAck}
                onCheckedChange={(checked) => setField({ feeAck: checked === true })}
              />
              <span>
                I confirm the arrangements above describe an independent service engagement, and I
                have read the Matching and Platform Service Fee Agreement. *
              </span>
            </label>

            {/* #709: Cap. 57 attestation — the submit button stays disabled
                until this is ticked (incomplete gate above). */}
            <label className="flex gap-3 rounded-sm border border-border bg-muted/50 p-4 text-sm text-muted-foreground">
              <Checkbox
                checked={form.cap57Ack}
                onCheckedChange={(checked) => setField({ cap57Ack: checked === true })}
              />
              <span className="font-medium text-[color:var(--ink)]">
                {t("business.cap57_ack")} *
              </span>
            </label>

            <Button
              type="submit"
              disabled={submitting || incomplete}
              variant="solid"
              color="blue"
              className="h-11 w-full font-bold"
            >
              {submitting ? "Submitting…" : "Submit case request"}
            </Button>
            {incomplete ? (
              <p className="text-center text-xs text-muted-foreground">
                Complete the required fields, answer both Part 3 gates, and tick both confirmations
                (including the Cap. 57 independent-tutor attestation).
              </p>
            ) : null}
          </form>
        </div>
      </main>
      <SiteFooter />

      {/* Part 1 hard block modal */}
      {blocked ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-border bg-card p-6">
            <p className="flex items-center gap-2 text-lg font-bold text-[color:var(--ink)]">
              <ShieldAlert className="h-5 w-5 text-purple-600" /> Out of scope
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              MatchMax is an independent educator marketplace and does not provide staff or
              employment recruitment services. To engage independent educators for course modules,
              exam clinics, or class series, choose the first option.
            </p>
            <Button
              variant="solid"
              className="mt-4 w-full font-bold"
              onClick={() => setBlocked(false)}
            >
              Back to the request form
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
