/**
 * Issue #536 — the shared Fee & Drop state machine (single SoT).
 *
 * Every fee/drop/trust rule from the #537 cluster resolves through ONE pure
 * function, resolveCaseFee, so #520 (Drop-Protection + promos), #525 (full
 * drop rules), #508 (6-Month Ownership Boundary ladder), #528 (tutor L1 quit)
 * and #529 (hostile parent / flake) can never drift. The desk server fns, the
 * admin panel and the vitest suite all call it; docs/fee-drop-state-machine.md
 * carries the same table as a Mermaid diagram. Change a rule HERE (and on
 * #536) first, then the children.
 *
 * Units: every multiplier is "× R", where R is the case's locked
 * hourly_rate_hkd, the same rate basis the #385 match-fee panel
 * (fee-breakdown.ts) invoices 1.5× on (CEO 2026-10-30: the lesson price is
 * the hourly rate). Amounts scale by student count and round once to whole
 * HKD (#385 / #391 precedent).
 *
 * CEO locks encoded (do not reopen):
 *   * Default split 100_50: 1.0×R after L1 + 0.5×R after L2 = 1.5×R. 75_75 is
 *     an opt-in A/B only; Drop-Protection still cuts only the L1 portion.
 *   * Drop-Protection (tutor keeps half of the first paid lesson) needs a
 *     PARENT or CENTRE verification. Tutor word alone never reduces the fee.
 *   * Protected fee = min(base, 0.5×R): the #508 platform floor, so a Tier 3
 *     case stays at 0.5×R (never 0.25) and a $0 tier stays $0.
 *   * Clear tutor fault, suspected bypass, rejected verification and repeat
 *     quality drops VOID protection: the L1 portion stays due.
 *   * Hostile parent (admin-verified) → tutor keeps the 0.5×R protection,
 *     parent blacklisted, no tutor penalty (#529).
 *   * Tutor flake → L1 portion due + 30-day shadowban + strike; never chase
 *     the extra 0.5 to force 1.5 (#529 A1). Emergency with proof → no
 *     shadowban, strike still counted (#528).
 *   * No parent refund anywhere. Rematch is the parent remedy.
 *   * Day 181+ of the tutor×counterparty window → $0, not a MatchMax case.
 */

export const STANDARD_TOTAL_MULTIPLIER = 1.5;
export const DROP_PROTECTED_MULTIPLIER = 0.5;
/**
 * #760 Part 2 [was #710] 50% Earned-Tuition Protection Cap: a parent-choice
 * stop right after Lesson 2 (before Lesson 3) waives the L2 tranche — total
 * due is capped at 1.0×R (tier base stays the ceiling for centre tiers).
 * Exactly-L2 stops resolve to STOPPED_AFTER_L2_PARENT_CHOICE; the #672
 * commission-credit rule keeps the 3–4 lesson window.
 */
export const STOPPED_AFTER_L2_MULTIPLIER = 1.0;
/**
 * #760 22 Nov Lock #6 / #828 AC-B4: a parent no-show or <24h cancel before
 * Lesson 1 still bills 1.0×R to MatchMax (capped by the tier base, so Tier 3
 * pays 0.5×R and the $0 tier pays nothing), but the PAYER is the parent, not
 * the tutor — the tutor takes home $0 and owes no admin fee. The amount stays
 * in final_commission_due; fee_charge_payer names who owes it.
 */
export const PARENT_NO_SHOW_MULTIPLIER = 1.0;
export const SHADOWBAN_DAYS = 30;
/** #525 repeat pattern: this many prior quality-complaint drops voids protection. */
export const REPEAT_QUALITY_DROP_THRESHOLD = 2;

export const PROMO_TYPES = ["standard", "free_online_trial", "discounted_first"] as const;
export type PromoType = (typeof PROMO_TYPES)[number];

export const SPLIT_MODES = ["100_50", "75_75"] as const;
export type SplitMode = (typeof SPLIT_MODES)[number];

export const DROP_INITIATORS = ["parent", "centre", "tutor", "admin"] as const;
export type DropInitiator = (typeof DROP_INITIATORS)[number];

/** Admin case view states (#525 "Product / data notes"). */
export const DROP_VERIFICATIONS = [
  "none",
  "pending",
  "verified",
  "rejected_tutor_fault",
  "rejected_bypass",
] as const;
export type DropVerification = (typeof DROP_VERIFICATIONS)[number];

/** What the one "ask why" reply (or the tutor's evidence) came back as. */
export const DROP_REASON_CLASSES = [
  "vague",
  "tutor_fault",
  "serious_misconduct",
  "hostile_parent",
  "tutor_flake",
  "tutor_emergency",
] as const;
export type DropReasonClass = (typeof DROP_REASON_CLASSES)[number];

export const BYPASS_FLAGS = ["none", "suspected", "confirmed"] as const;
export type BypassFlag = (typeof BYPASS_FLAGS)[number];

/** #508 retained tier. "primary" is a parent's first private match (normal 1.5). */
export type SecondaryTier = "primary" | 1 | 2 | 3 | 4;

/** Ownership window relative to the tutor×counterparty first paid L1. */
export type OwnershipState = "not_started" | "inside" | "closed";

export type CaseOutcome =
  /** L1 not done yet; nothing is final. */
  | { kind: "in_progress" }
  /** Match rejected / cancelled before any lesson. Opens no window. */
  | { kind: "pre_l1_reject" }
  /** Free 15–20 min online intro (Lesson 0) only; family did not continue. */
  | { kind: "trial_only_stop" }
  /** Parent no-show or cancel < 24 h before L1: L1 counts as delivered. */
  | { kind: "l1_no_show" }
  /** Reached Lesson 2 or beyond. */
  | { kind: "continued" }
  /** Stopped after exactly one full paid lesson. */
  | {
      kind: "stopped_after_l1";
      initiator: DropInitiator;
      verification: DropVerification;
      reasonClass: DropReasonClass;
    }
  /**
   * #760: parent (or centre/admin) ends the case right after Lesson 2
   * completes, before Lesson 3 — the 50% earned-tuition cap applies
   * (1.0×R; tutor quit uses the same kind with the tutor initiator).
   */
  | { kind: "stopped_after_l2"; initiator: DropInitiator }
  /** #672: parent-fault stop during Lessons 2–4 (within 28 days of L1). */
  | {
      kind: "stopped_l2_l4";
      initiator: DropInitiator;
      completedLessons: number;
    };

export type FeeResolutionInput = {
  /** R: standard lesson value in HKD (hourly × standard duration). */
  lessonValueHkd: number;
  studentCount?: number;
  promoType?: PromoType;
  /** Tutor-funded discount on the first paid lesson, 0–100. */
  firstLessonDiscountPct?: number;
  splitMode?: SplitMode;
  packageType?: string | null;
  tier?: SecondaryTier;
  ownership?: OwnershipState;
  bypass?: BypassFlag;
  /** Prior early drops by this tutor with quality complaints (#525 repeat rule). */
  priorQualityDrops?: number;
  outcome: CaseOutcome;
};

export type FeeRuleId =
  | "IN_PROGRESS"
  | "PRO_BONO"
  | "OWNERSHIP_EXPIRED"
  | "PRE_L1_REJECT"
  | "FREE_TRIAL_STOP"
  | "NO_SHOW_L1_DUE"
  | "CONTINUED_FULL"
  | "STOPPED_AFTER_L2_PARENT_CHOICE"
  | "TUTOR_QUIT_AFTER_L2"
  | "BYPASS_CONFIRMED_FULL"
  | "BYPASS_SUSPECTED_VOID"
  | "VERIFICATION_PENDING"
  | "UNVERIFIED_VOID"
  | "TUTOR_FAULT_VOID"
  | "SERIOUS_MISCONDUCT_VOID"
  | "REPEAT_PATTERN_VOID"
  | "DROP_PROTECTED"
  | "HOSTILE_PARENT_PROTECTED"
  | "TUTOR_FLAKE_VOID"
  | "TUTOR_EMERGENCY_VOID"
  | "PARENT_DROP_L2_L4";

export type FeeConsequences = {
  blacklistParent: boolean;
  banTutor: boolean;
  shadowbanTutorDays: number;
  strikeTutor: boolean;
  priorityRematch: boolean;
  /** Flag the tutor for ranking / hours review (#459), no investigation. */
  flagTutorForReview: boolean;
};

/** Who owes the resolved fee (#828 AC-B4). */
export type FeeChargePayer = "tutor" | "parent";

export type FeeResolution = {
  ruleId: FeeRuleId;
  /** × R due before student scaling; null while nothing is final. */
  multiplier: number | null;
  /** Whole HKD due to MatchMax; null while nothing is final. */
  finalCommissionDueHkd: number | null;
  /**
   * Who owes finalCommissionDueHkd. "parent" only for a pre-L1 no-show /
   * <24h cancel (#760 Lock #6 / #828 AC-B4), where MatchMax collects the fee
   * from the family and the tutor takes home $0; "tutor" everywhere else.
   */
  chargePayer: FeeChargePayer;
  /** Base fee of this case's tier if it continues (× R). */
  baseMultiplier: number;
  protectionApplied: boolean;
  /** A completed paid L1 starts the #508 6-month window. */
  opensOwnershipWindow: boolean;
  /** Retained-Only: only a case past L2 advances the counterparty tier. */
  advancesRetainedTier: boolean;
  consequences: FeeConsequences;
};

const NO_CONSEQUENCES: FeeConsequences = {
  blacklistParent: false,
  banTutor: false,
  shadowbanTutorDays: 0,
  strikeTutor: false,
  priorityRematch: false,
  flagTutorForReview: false,
};

/**
 * #508 ladder, revised by #918 (CEO lock, 3 Dec 2026): base admin fee per
 * retained centre tier (× R). 1st student 1.5, 2nd and 3rd 0.5, 4th+ $0
 * inside the 180-day window. Private / sibling cases never step down; they
 * always resolve to "primary" (see ownership-window.ts).
 */
export function tierBaseMultiplier(tier: SecondaryTier): number {
  if (tier === "primary" || tier === 1) return STANDARD_TOTAL_MULTIPLIER;
  if (tier === 2 || tier === 3) return 0.5;
  return 0;
}

/** The L1 slice of a 1.5 case under the split mode (100_50 → 1.0, 75_75 → 0.75). */
export function lessonOnePortion(splitMode: SplitMode): number {
  return splitMode === "75_75" ? 0.75 : 1.0;
}

/**
 * #760 centre step-down split, #918 schedule: Tiers 2 and 3 each bill
 * 0.5×R at Lesson 1 and HK$0 at Lesson 2, so the 0.5 Drop-Protection floor
 * and the full tier fee are the same amount. Tier 1/primary keeps the
 * split-mode portion (1.0×R under 100_50); the $0 tier stays $0.
 */
export function tierL1Portion(tier: SecondaryTier, splitMode: SplitMode): number {
  if (tier === "primary" || tier === 1) return lessonOnePortion(splitMode);
  if (tier === 2 || tier === 3) return 0.5;
  return 0;
}

/**
 * R from the case's locked hourly_rate_hkd (the #385 rate basis). Null when
 * no positive rate is locked, so callers show "inputs incomplete" instead of
 * a fee that lies.
 */
export function lessonValueFromRate(hourlyRateHkd: number | null | undefined): number | null {
  if (hourlyRateHkd == null) return null;
  const rate = Number(hourlyRateHkd);
  return Number.isFinite(rate) && rate > 0 ? rate : null;
}

function normalizeCount(studentCount: number | undefined): number {
  return Number.isInteger(studentCount) && (studentCount as number) >= 1
    ? (studentCount as number)
    : 1;
}

function clampPct(pct: number | undefined): number {
  const n = Number(pct);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(100, n);
}

type Draft = Omit<FeeResolution, "finalCommissionDueHkd" | "baseMultiplier">;

type DraftOverrides = {
  chargePayer?: FeeChargePayer;
  protectionApplied?: boolean;
  opensOwnershipWindow?: boolean;
  advancesRetainedTier?: boolean;
  consequences?: Partial<FeeConsequences>;
};

function draft(
  ruleId: FeeRuleId,
  multiplier: number | null,
  overrides: DraftOverrides = {},
): Draft {
  return {
    ruleId,
    multiplier,
    chargePayer: overrides.chargePayer ?? "tutor",
    protectionApplied: overrides.protectionApplied ?? false,
    opensOwnershipWindow: overrides.opensOwnershipWindow ?? false,
    advancesRetainedTier: overrides.advancesRetainedTier ?? false,
    consequences: { ...NO_CONSEQUENCES, ...overrides.consequences },
  };
}

type StopContext = {
  /** L1 portion due when protection is void (tier-, split- and discount-adjusted). */
  voidFee: number;
  /** Floor-capped Drop-Protection amount. */
  protectedFee: number;
  bypass: BypassFlag;
  priorQualityDrops: number;
};

/** Tutor-initiated L1 quit (#528 / #529): flake by default, two narrow exceptions. */
function resolveTutorStop(
  outcome: Extract<CaseOutcome, { kind: "stopped_after_l1" }>,
  ctx: StopContext,
): Draft {
  const isVerified = outcome.verification === "verified";
  if (outcome.reasonClass === "hostile_parent" && isVerified) {
    return draft("HOSTILE_PARENT_PROTECTED", ctx.protectedFee, {
      opensOwnershipWindow: true,
      protectionApplied: ctx.protectedFee < ctx.voidFee,
      consequences: { blacklistParent: true },
    });
  }
  if (outcome.reasonClass === "tutor_emergency" && isVerified) {
    return draft("TUTOR_EMERGENCY_VOID", ctx.voidFee, {
      opensOwnershipWindow: true,
      consequences: { strikeTutor: true, priorityRematch: true },
    });
  }
  // An unproven hostile claim is treated as a flake (#529 A2 step 5).
  return draft("TUTOR_FLAKE_VOID", ctx.voidFee, {
    opensOwnershipWindow: true,
    consequences: { strikeTutor: true, priorityRematch: true, shadowbanTutorDays: SHADOWBAN_DAYS },
  });
}

/** Parent / centre / admin-reported stop: protection only after verification. */
function resolveClientStop(
  outcome: Extract<CaseOutcome, { kind: "stopped_after_l1" }>,
  ctx: StopContext,
): Draft {
  const opened = { opensOwnershipWindow: true };
  const { verification, reasonClass } = outcome;
  if (verification === "none" || verification === "pending") {
    return draft("VERIFICATION_PENDING", null, opened);
  }
  if (verification === "rejected_bypass") {
    return draft("UNVERIFIED_VOID", ctx.voidFee, {
      ...opened,
      consequences: { flagTutorForReview: true },
    });
  }
  if (reasonClass === "serious_misconduct") {
    return draft("SERIOUS_MISCONDUCT_VOID", ctx.voidFee, {
      ...opened,
      consequences: { banTutor: true, priorityRematch: true },
    });
  }
  if (verification === "rejected_tutor_fault" || reasonClass === "tutor_fault") {
    return draft("TUTOR_FAULT_VOID", ctx.voidFee, {
      ...opened,
      consequences: { priorityRematch: true },
    });
  }
  // A hostile parent is never the tutor's quality problem, so it wins over
  // the repeat-pattern rule, which only voids vague drops.
  if (reasonClass === "hostile_parent") {
    return draft("HOSTILE_PARENT_PROTECTED", ctx.protectedFee, {
      ...opened,
      protectionApplied: ctx.protectedFee < ctx.voidFee,
      consequences: { blacklistParent: true },
    });
  }
  if (ctx.priorQualityDrops >= REPEAT_QUALITY_DROP_THRESHOLD) {
    return draft("REPEAT_PATTERN_VOID", ctx.voidFee, {
      ...opened,
      consequences: { flagTutorForReview: true },
    });
  }
  return draft("DROP_PROTECTED", ctx.protectedFee, {
    ...opened,
    protectionApplied: ctx.protectedFee < ctx.voidFee,
  });
}

function resolveStopAfterL1(
  input: FeeResolutionInput,
  outcome: Extract<CaseOutcome, { kind: "stopped_after_l1" }>,
  base: number,
): Draft {
  const bypass = input.bypass ?? "none";
  if (bypass === "confirmed") {
    return draft("BYPASS_CONFIRMED_FULL", base, {
      opensOwnershipWindow: true,
      consequences: { banTutor: true },
    });
  }
  // A tutor-funded discount shrinks what was actually paid for L1; both the
  // void fee and the protection apply to the PAID amount (#520). The L1
  // slice is TIER-aware (#760 centre split: Tier 2/3 owe only 0.5×R L1).
  const paidShare =
    input.promoType === "discounted_first" ? 1 - clampPct(input.firstLessonDiscountPct) / 100 : 1;
  const l1Slice = tierL1Portion(input.tier ?? "primary", input.splitMode ?? "100_50");
  const ctx: StopContext = {
    voidFee: Math.min(base, l1Slice) * paidShare,
    protectedFee: Math.min(base, DROP_PROTECTED_MULTIPLIER) * paidShare,
    bypass,
    priorQualityDrops: input.priorQualityDrops ?? 0,
  };
  if (bypass === "suspected") {
    return draft("BYPASS_SUSPECTED_VOID", ctx.voidFee, {
      opensOwnershipWindow: true,
      consequences: { flagTutorForReview: true },
    });
  }
  return outcome.initiator === "tutor"
    ? resolveTutorStop(outcome, ctx)
    : resolveClientStop(outcome, ctx);
}

/** Parent / centre / admin stop after exactly Lesson 2, before Lesson 3 (#760). */
function resolveStopAfterL2(
  input: FeeResolutionInput,
  outcome: Extract<CaseOutcome, { kind: "stopped_after_l2" }>,
  base: number,
): Draft {
  if (input.bypass === "confirmed") {
    return draft("BYPASS_CONFIRMED_FULL", base, {
      opensOwnershipWindow: true,
      consequences: { banTutor: true },
    });
  }
  if (outcome.initiator === "tutor") {
    // TUTOR_FAULT_OR_QUIT after L2: the protection cap MUST NOT apply — the
    // full accrued portion (the tier base) is immediately due + #536 strike /
    // 30-day shadowban.
    return draft("TUTOR_QUIT_AFTER_L2", base, {
      opensOwnershipWindow: true,
      consequences: {
        strikeTutor: true,
        priorityRematch: true,
        shadowbanTutorDays: SHADOWBAN_DAYS,
      },
    });
  }
  // Parent / centre / admin choice, no tutor fault: 50% earned-tuition cap —
  // the L2 tranche (0.5×R) is waived, total due = min(tier base, 1.0×R).
  const capped = Math.min(base, STOPPED_AFTER_L2_MULTIPLIER);
  return draft("STOPPED_AFTER_L2_PARENT_CHOICE", capped, {
    opensOwnershipWindow: true,
    protectionApplied: capped < base,
  });
}

function resolveMultiplier(input: FeeResolutionInput, base: number): Draft {
  const { outcome } = input;
  if (input.packageType === "pro_bono") return draft("PRO_BONO", 0);
  if (input.ownership === "closed") return draft("OWNERSHIP_EXPIRED", 0);

  switch (outcome.kind) {
    case "in_progress":
      return draft("IN_PROGRESS", null);
    case "pre_l1_reject":
      return draft("PRE_L1_REJECT", 0);
    case "trial_only_stop":
      return draft("FREE_TRIAL_STOP", 0);
    case "l1_no_show":
      // #760 22 Nov Lock #6 / #828 AC-B4: 1.0×R is still due to MatchMax
      // (tier-capped), but the PARENT pays it via MatchMax — the tutor takes
      // home $0 and owes nothing out of pocket. No Drop-Protection, no
      // blacklist. Note the fixed 1.0× also replaces the 75_75 L1 portion.
      return draft("NO_SHOW_L1_DUE", Math.min(base, PARENT_NO_SHOW_MULTIPLIER), {
        chargePayer: "parent",
      });
    case "continued":
      return input.bypass === "confirmed"
        ? draft("BYPASS_CONFIRMED_FULL", base, {
            opensOwnershipWindow: true,
            advancesRetainedTier: true,
            consequences: { banTutor: true },
          })
        : draft("CONTINUED_FULL", base, {
            opensOwnershipWindow: true,
            advancesRetainedTier: true,
          });
    case "stopped_after_l1":
      return resolveStopAfterL1(input, outcome, base);
    case "stopped_after_l2":
      return resolveStopAfterL2(input, outcome, base);
    case "stopped_l2_l4":
      return resolveStopL2L4(input, outcome, base);
  }
}

/**
 * #672 Lessons 2–4 parent-fault stop: the 1.5-lesson fee is retroactively
 * capped at max(0.5 lesson, 20% × completed lessons). The desk credits the
 * overpaid difference (collected − adjusted) as MatchMax Commission Credit;
 * this rule never voids or penalises the tutor.
 */
function resolveStopL2L4(
  input: FeeResolutionInput,
  outcome: Extract<CaseOutcome, { kind: "stopped_l2_l4" }>,
  base: number,
): Draft {
  if (input.bypass === "confirmed") {
    return draft("BYPASS_CONFIRMED_FULL", base, {
      opensOwnershipWindow: true,
      consequences: { banTutor: true },
    });
  }
  const completed = Math.max(
    2,
    Math.min(4, Number.isFinite(outcome.completedLessons) ? outcome.completedLessons : 2),
  );
  const multiplier = Math.max(0.5, 0.2 * completed);
  return draft("PARENT_DROP_L2_L4", Math.min(base, multiplier), {
    opensOwnershipWindow: true,
  });
}

/** The one entry point: which rule fires, what is due, what follows. */
export function resolveCaseFee(input: FeeResolutionInput): FeeResolution {
  const baseMultiplier = tierBaseMultiplier(input.tier ?? "primary");
  const resolved = resolveMultiplier(input, baseMultiplier);
  const value = Number(input.lessonValueHkd);
  const finalCommissionDueHkd =
    resolved.multiplier === null || !Number.isFinite(value) || value < 0
      ? null
      : Math.round(value * normalizeCount(input.studentCount) * resolved.multiplier);
  return { ...resolved, baseMultiplier, finalCommissionDueHkd };
}

/** Desk copy for each rule (admin-only surface, English like the other panels). */
export const FEE_RULE_LABELS: Record<FeeRuleId, string> = {
  IN_PROGRESS: "In progress: nothing final yet",
  PRO_BONO: "Pro-bono: $0",
  OWNERSHIP_EXPIRED: "Past the 6-month window: $0, tutor-owned",
  PRE_L1_REJECT: "Rejected before Lesson 1: $0, no window opened",
  FREE_TRIAL_STOP: "Free online intro only: $0",
  NO_SHOW_L1_DUE:
    "#760 No-show or late cancel before Lesson 1: parent pays 1.0×R via MatchMax, tutor $0",
  CONTINUED_FULL: "Continued past Lesson 2: full tier fee",
  STOPPED_AFTER_L2_PARENT_CHOICE:
    "#760 parent stops after Lesson 2 (before L3): 1.0×R total — L2's 0.5×R waived (50% earned-tuition cap)",
  TUTOR_QUIT_AFTER_L2:
    "#760 tutor quits after Lesson 2: full tier fee due, strike + 30-day shadowban",
  BYPASS_CONFIRMED_FULL: "Confirmed bypass: full fee due, ban tutor",
  BYPASS_SUSPECTED_VOID: "Suspected bypass: protection void",
  VERIFICATION_PENDING: "Waiting for parent or centre verification",
  UNVERIFIED_VOID: "Verification rejected: protection void",
  TUTOR_FAULT_VOID: "Clear tutor fault: protection void",
  SERIOUS_MISCONDUCT_VOID: "Serious misconduct: protection void, ban tutor",
  REPEAT_PATTERN_VOID: "Repeat early-drop pattern: protection void",
  DROP_PROTECTED: "Verified drop: Drop-Protection applied",
  HOSTILE_PARENT_PROTECTED: "Hostile parent: protection kept, blacklist parent",
  TUTOR_FLAKE_VOID: "Tutor quit: Lesson 1 portion due, 30-day shadowban",
  TUTOR_EMERGENCY_VOID: "Tutor emergency with proof: Lesson 1 portion due, no shadowban",
  PARENT_DROP_L2_L4:
    "#672 parent-fault stop in Lessons 2–4: fee capped at max(0.5 lesson, 20% of completed), overpaid difference → commission credit",
};

export const OUTCOME_KINDS = [
  "in_progress",
  "pre_l1_reject",
  "trial_only_stop",
  "l1_no_show",
  "continued",
  "stopped_after_l1",
  "stopped_after_l2",
  "stopped_l2_l4",
] as const;
export type OutcomeKind = (typeof OUTCOME_KINDS)[number];

/** Minimal lesson row the suggestion reads (case_lessons). */
export type OutcomeLesson = { sequence: number; status: string };

/**
 * The desk's default outcome from the lesson rows + whether the case has
 * ended. Admin can always override; this only pre-selects the likely kind.
 */
export function suggestOutcomeKind(input: {
  lessons: readonly OutcomeLesson[];
  caseEnded: boolean;
  /** #672: family-reported stop inside the Lessons 2–4 window. */
  parentFaultL2L4?: boolean;
}): OutcomeKind {
  const l1 = input.lessons.find((l) => l.sequence === 1);
  const l2 = input.lessons.find((l) => l.sequence === 2);
  if (l2?.status === "done") {
    if (!input.caseEnded) return "continued";
    // Ended after L2: #760's exactly-L2 rule (1.0×R cap) vs the #672 credit
    // window (parent-fault flag + a lesson done at sequence ≥ 3).
    const donePastL2 = input.lessons.filter((l) => l.status === "done" && l.sequence >= 3).length;
    if (donePastL2 === 0) return "stopped_after_l2";
    if (input.parentFaultL2L4) {
      const doneInWindow = input.lessons.filter(
        (l) => l.sequence >= 2 && l.sequence <= 4 && l.status === "done",
      ).length;
      if (doneInWindow >= 1) return "stopped_l2_l4";
    }
    return "continued";
  }
  if (l1?.status === "no_show" || l1?.status === "late_cancel") return "l1_no_show";
  if (l1?.status === "done") return input.caseEnded ? "stopped_after_l1" : "in_progress";
  return input.caseEnded ? "pre_l1_reject" : "in_progress";
}

/** Assemble the engine outcome from flat desk fields (DB columns or form state). */
export function buildOutcome(input: {
  kind: OutcomeKind;
  initiator?: DropInitiator | null;
  verification?: DropVerification | null;
  reasonClass?: DropReasonClass | null;
  /** #672: mutually-confirmed lessons done when the family stopped (2–4). */
  completedLessons?: number | null;
}): CaseOutcome {
  if (input.kind === "stopped_l2_l4") {
    return {
      kind: "stopped_l2_l4",
      initiator: input.initiator ?? "parent",
      completedLessons: Math.max(2, Number(input.completedLessons) || 2),
    };
  }
  if (input.kind === "stopped_after_l2") {
    return { kind: "stopped_after_l2", initiator: input.initiator ?? "parent" };
  }
  if (input.kind !== "stopped_after_l1") return { kind: input.kind };
  return {
    kind: "stopped_after_l1",
    initiator: input.initiator ?? "parent",
    verification: input.verification ?? "pending",
    reasonClass: input.reasonClass ?? "vague",
  };
}

/** The per-case tutor counters a rule contributes to tutor_trust_state. */
export type TrustCounters = {
  strikes: number;
  tutorDrops: number;
  qualityDrops: number;
  shadowbanDays: number;
};

const ZERO_COUNTERS: TrustCounters = {
  strikes: 0,
  tutorDrops: 0,
  qualityDrops: 0,
  shadowbanDays: 0,
};

/**
 * Counters derive from the RESOLVED rule only (never raw form input), so a
 * pending save counts nothing and a hostile-parent stop costs the tutor
 * nothing. Null (no rule applied yet) counts as zero.
 */
export function trustCountersFor(ruleId: string | null): TrustCounters {
  switch (ruleId) {
    case "TUTOR_FLAKE_VOID":
    case "TUTOR_QUIT_AFTER_L2":
      return { strikes: 1, tutorDrops: 1, qualityDrops: 0, shadowbanDays: SHADOWBAN_DAYS };
    case "TUTOR_EMERGENCY_VOID":
      return { strikes: 1, tutorDrops: 1, qualityDrops: 0, shadowbanDays: 0 };
    case "TUTOR_FAULT_VOID":
    case "SERIOUS_MISCONDUCT_VOID":
      return { ...ZERO_COUNTERS, qualityDrops: 1 };
    default:
      return ZERO_COUNTERS;
  }
}

/**
 * Change to apply when a case's decision moves from the rule whose counters
 * were applied (`appliedRuleId`) to `nextRuleId`. Re-saving the same rule is
 * a zero delta; correcting a flake to an emergency removes the shadowban.
 */
export function trustCounterDelta(
  appliedRuleId: string | null,
  nextRuleId: string,
): TrustCounters & { shadowban: "set" | "clear" | "keep" } {
  const prev = trustCountersFor(appliedRuleId);
  const next = trustCountersFor(nextRuleId);
  const shadowban =
    next.shadowbanDays > 0 && prev.shadowbanDays === 0
      ? "set"
      : next.shadowbanDays === 0 && prev.shadowbanDays > 0
        ? "clear"
        : "keep";
  return {
    strikes: next.strikes - prev.strikes,
    tutorDrops: next.tutorDrops - prev.tutorDrops,
    qualityDrops: next.qualityDrops - prev.qualityDrops,
    shadowbanDays: next.shadowbanDays,
    shadowban,
  };
}

/** Who confirmed the stop: parent or centre WA reply, or admin-reviewed tutor evidence. */
export const DROP_VERIFIED_BY = ["parent_wa", "centre_wa", "admin_evidence"] as const;
export type DropVerifiedBy = (typeof DROP_VERIFIED_BY)[number];
export const DROP_PROOF_NOTE_MIN = 10;

export type DropRecordError =
  | "VERIFIED_BY_REQUIRED"
  | "PROOF_NOTE_REQUIRED"
  | "CLIENT_CONFIRMATION_REQUIRED"
  | "DISCOUNT_PCT_REQUIRED";

/**
 * The desk gate before a drop decision is saved. A "verified" stop needs a
 * named source and the pasted reply. When the parent or centre reported the
 * stop, only THEIR confirmation counts (tutor word alone never reduces the
 * fee); admin-reviewed evidence is accepted only for the tutor-initiated
 * hostile-parent / emergency paths (#529 A2, #528).
 */
export function dropRecordError(input: {
  kind: OutcomeKind;
  initiator: DropInitiator | null;
  verification: DropVerification | null;
  verifiedBy: DropVerifiedBy | null;
  proofNote: string | null;
  promoType: PromoType;
  discountPct: number | null;
}): DropRecordError | null {
  if (input.promoType === "discounted_first" && !(Number(input.discountPct) > 0)) {
    return "DISCOUNT_PCT_REQUIRED";
  }
  if (input.kind !== "stopped_after_l1" || input.verification !== "verified") return null;
  if (!input.verifiedBy) return "VERIFIED_BY_REQUIRED";
  if ((input.proofNote ?? "").trim().length < DROP_PROOF_NOTE_MIN) return "PROOF_NOTE_REQUIRED";
  if (input.initiator !== "tutor" && input.verifiedBy === "admin_evidence") {
    return "CLIENT_CONFIRMATION_REQUIRED";
  }
  return null;
}

function oneOf<T extends string>(values: readonly T[], value: unknown, fallback: T): T {
  return (values as readonly unknown[]).includes(value) ? (value as T) : fallback;
}

/** Coercers for DB values: junk or pre-migration rows fall back to safe defaults. */
export const normalizePromoType = (v: unknown): PromoType => oneOf(PROMO_TYPES, v, "standard");
export const normalizeSplitMode = (v: unknown): SplitMode => oneOf(SPLIT_MODES, v, "100_50");
export const normalizeBypassFlag = (v: unknown): BypassFlag => oneOf(BYPASS_FLAGS, v, "none");
export const normalizeDropVerification = (v: unknown): DropVerification =>
  oneOf(DROP_VERIFICATIONS, v, "none");
