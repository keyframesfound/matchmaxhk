import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";

import { PageContainer } from "@/components/layout/PageContainer";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getInstantInvite, respondToInstantInvite } from "@/features/cases/instant-match.functions";

/**
 * Instant match, tutor side: a parent picked this tutor. Yes or no; the
 * highest-ranked tutor who says yes is matched automatically.
 */
export const Route = createFileRoute("/_authenticated/instant-invite/$token")({
  ssr: false,
  head: () => ({
    meta: [{ title: "A parent picked you | MatchMax" }, { name: "robots", content: "noindex" }],
  }),
  component: InstantInvitePage,
});

const STATUS_KEYS = {
  pending: "instant_match.status_pending",
  interested: "instant_match.tutor_said_yes",
  declined: "instant_match.tutor_said_no",
  expired: "instant_match.tutor_expired",
  cancelled: "instant_match.tutor_closed",
} as const;

function InstantInvitePage() {
  const { t } = useTranslation();
  const { token } = Route.useParams();
  const queryClient = useQueryClient();

  const invite = useQuery({
    queryKey: ["instant-invite", token],
    queryFn: () => getInstantInvite({ data: { token } }),
    retry: false,
  });

  const respond = useMutation({
    mutationFn: (interested: boolean) => respondToInstantInvite({ data: { token, interested } }),
    onSuccess: (result) => {
      toast.success(
        result.matched
          ? t("instant_match.tutor_matched_toast")
          : t("instant_match.tutor_thanks_toast"),
      );
      void queryClient.invalidateQueries({ queryKey: ["instant-invite", token] });
    },
    onError: () => toast.error(t("instant_match.tutor_closed")),
  });

  const data = invite.data;
  const open = data && data.status === "pending" && !data.closed;
  const deadline = data
    ? new Date(data.respondsBy).toLocaleString("en-HK", {
        timeZone: "Asia/Hong_Kong",
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "";

  return (
    <>
      <SiteHeader />
      <PageContainer className="py-10">
        <div className="mx-auto max-w-lg rounded-[var(--radius-panel)] border border-border bg-card p-6 sm:p-8">
          {invite.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : invite.isError || !data ? (
            <p className="text-sm text-muted-foreground">{t("instant_match.tutor_not_found")}</p>
          ) : (
            <>
              <h1 className="text-2xl font-bold text-[color:var(--ink)]">
                {t("instant_match.tutor_title")}
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {t("instant_match.tutor_intro")}
              </p>
              <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                <dt className="font-medium text-muted-foreground">
                  {t("instant_match.tutor_case")}
                </dt>
                <dd className="font-semibold text-[color:var(--ink)]">{data.caseCode}</dd>
                <dt className="font-medium text-muted-foreground">
                  {t("instant_match.tutor_subject")}
                </dt>
                <dd className="text-[color:var(--ink)]">
                  {[data.subjects.join(", "), data.level].filter(Boolean).join(" · ")}
                </dd>
                {data.district ? (
                  <>
                    <dt className="font-medium text-muted-foreground">
                      {t("instant_match.tutor_area")}
                    </dt>
                    <dd className="text-[color:var(--ink)]">{data.district}</dd>
                  </>
                ) : null}
                {data.mode ? (
                  <>
                    <dt className="font-medium text-muted-foreground">
                      {t("instant_match.tutor_mode")}
                    </dt>
                    <dd className="text-[color:var(--ink)]">{data.mode}</dd>
                  </>
                ) : null}
              </dl>

              {open ? (
                <>
                  <p className="mt-5 text-sm text-muted-foreground">
                    {t("instant_match.tutor_deadline", { time: deadline })}
                  </p>
                  <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                    <Button
                      type="button"
                      disabled={respond.isPending}
                      onClick={() => respond.mutate(true)}
                    >
                      {t("instant_match.tutor_yes")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={respond.isPending}
                      onClick={() => respond.mutate(false)}
                    >
                      {t("instant_match.tutor_no")}
                    </Button>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                    {t("instant_match.tutor_fee_note")}{" "}
                    <Link to="/tos" className="underline underline-offset-4">
                      {t("instant_match.tutor_terms")}
                    </Link>
                  </p>
                </>
              ) : (
                <p className="mt-5 text-sm font-medium text-[color:var(--ink)]">
                  {data.closed && data.status === "pending"
                    ? t("instant_match.tutor_closed")
                    : t(STATUS_KEYS[data.status])}
                </p>
              )}
            </>
          )}
        </div>
      </PageContainer>
      <SiteFooter />
    </>
  );
}
