import { useCallback, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, LogOut, MoreHorizontal, Trash2, UserPlus, Users } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants, Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ConsoleRowHeader,
  ConsoleTable,
  ConsoleTableBody,
  ConsoleTableEmpty,
  ConsoleTableHead,
  ConsoleTableSkeletonRows,
  ConsoleTd,
  ConsoleTh,
} from "@/components/ui/console-table";
import { InviteMemberModal } from "@/features/business/invite-member-modal";
import { removeMember } from "@/features/business/business.functions";
import { useAuth } from "@/features/auth/useAuth";
import { useMyOrganization } from "@/features/business/useMyOrganization";
import { supabase } from "@/integrations/supabase/client";

type OrgMember = {
  id: string;
  email: string;
  role: "owner" | "admin";
  status: "pending" | "active" | "revoked";
  user_id: string | null;
};

async function fetchMembers(orgId: string): Promise<OrgMember[]> {
  const { data, error } = await supabase
    .from("organization_members")
    .select("id, email, role, status, user_id")
    .eq("organization_id", orgId)
    .neq("status", "revoked")
    .order("invited_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as OrgMember[];
}

export function TeamPanel() {
  const { user } = useAuth();
  const { membership, organization, usage } = useMyOrganization();
  const queryClient = useQueryClient();
  const removeFn = useServerFn(removeMember);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<
    { type: "remove"; member: OrgMember } | { type: "leave" } | null
  >(null);
  const [busy, setBusy] = useState(false);

  const orgId = organization?.id ?? null;
  const {
    data: members,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["org-members", orgId],
    queryFn: () => fetchMembers(orgId as string),
    enabled: !!orgId,
  });

  const invalidate = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["org-members"] });
    void queryClient.invalidateQueries({ queryKey: ["my-organization"] });
  }, [queryClient]);

  const isOwner = membership?.role === "owner";
  const atLimit = usage ? usage.memberCount >= usage.memberLimit : false;

  const handleRemove = async (member: OrgMember) => {
    if (member.role === "owner") {
      toast.error("The organization owner cannot be removed.");
      return;
    }
    setConfirmTarget(null);
    setBusy(true);
    try {
      await (removeFn({
        data: { orgId: orgId as string, memberId: member.id },
      }) as Promise<unknown>);
      toast.success("Member removed");
      invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to remove member");
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    setConfirmTarget(null);
    if (!orgId) return;
    setBusy(true);
    try {
      const { error } = await supabase
        .from("organization_members")
        .delete()
        .eq("organization_id", orgId)
        .eq("user_id", user?.id ?? "");
      if (error) throw new Error(error.message);
      toast.success("You've left the organization");
      invalidate();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to leave organization");
    } finally {
      setBusy(false);
    }
  };

  function isSelfRow(row: OrgMember): boolean {
    return !!row.user_id && row.user_id === user?.id && row.role !== "owner";
  }

  if (!organization) return null;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {usage?.memberCount ?? members?.length ?? 1} of {usage?.memberLimit ?? 2} seats used
        </p>
        <Button disabled={atLimit} onClick={() => setInviteOpen(true)} className="font-bold">
          <UserPlus className="mr-2 h-4 w-4" />
          Invite admin
        </Button>
      </div>

      {atLimit && (
        <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-400">
          Team seats are full for your plan. Remove a member or upgrade to Enterprise to invite up
          to 20 admins.
        </div>
      )}

      <div className="mt-4">
        <ConsoleTable label="Team members" density="compact" minTableWidth="28rem">
          <ConsoleTableHead>
            <tr>
              <ConsoleTh>Member</ConsoleTh>
              <ConsoleTh>Role</ConsoleTh>
              <ConsoleTh align="right">
                <span className="sr-only">Actions</span>
              </ConsoleTh>
            </tr>
          </ConsoleTableHead>
          <ConsoleTableBody>
            {isLoading && <ConsoleTableSkeletonRows columns={3} rows={2} />}
            {!isLoading && isError && (
              <ConsoleTableEmpty
                colSpan={3}
                icon={AlertCircle}
                title="Could not load your team"
                description="Check your connection and try again."
                action={
                  <Button variant="outline" size="sm" onClick={() => void refetch()}>
                    Try again
                  </Button>
                }
              />
            )}
            {!isLoading && !isError && (members ?? []).length === 0 && (
              <ConsoleTableEmpty
                colSpan={3}
                icon={Users}
                title="No admins yet"
                description="Invite an admin to help manage courses and settings. They join once they sign up with the invited email."
                action={
                  <Button size="sm" disabled={atLimit} onClick={() => setInviteOpen(true)}>
                    <UserPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                    Invite admin
                  </Button>
                }
              />
            )}
            {!isLoading &&
              !isError &&
              (members ?? []).map((member) => {
                const isSelf = !!member.user_id && member.user_id === user?.id;
                const removingOther = isOwner && !isSelfRow(member);
                const canRemove =
                  member.role !== "owner" && (isOwner ? !isSelfRow(member) : isSelfRow(member));
                const secondary = isSelf
                  ? "You"
                  : member.status === "pending"
                    ? "Invite pending"
                    : null;
                return (
                  <tr key={member.id}>
                    <ConsoleRowHeader>
                      <div className="flex items-center gap-3">
                        <span
                          aria-hidden="true"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[color:var(--foreground)]/[0.06] text-[color:var(--foreground)]"
                        >
                          {(member.email || "?").charAt(0).toUpperCase()}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-[color:var(--ink)]">
                            {member.email}
                          </p>
                          {secondary ? (
                            <p className="text-xs text-muted-foreground">{secondary}</p>
                          ) : null}
                        </div>
                      </div>
                    </ConsoleRowHeader>
                    <ConsoleTd>
                      <span
                        className={
                          member.role === "owner"
                            ? "text-sm font-semibold text-[color:var(--ink)]"
                            : "text-sm text-muted-foreground"
                        }
                      >
                        {member.role === "owner" ? "Owner" : "Admin"}
                      </span>
                    </ConsoleTd>
                    <ConsoleTd align="right">
                      {canRemove && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              disabled={busy}
                              aria-label={`Actions for ${member.email}`}
                            >
                              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-48">
                            {removingOther ? (
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => setConfirmTarget({ type: "remove", member })}
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                Remove member
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem onClick={() => setConfirmTarget({ type: "leave" })}>
                                <LogOut className="h-4 w-4" aria-hidden="true" />
                                Leave organization
                              </DropdownMenuItem>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </ConsoleTd>
                  </tr>
                );
              })}
          </ConsoleTableBody>
        </ConsoleTable>
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        Invited admins can manage courses and settings once they sign up with their invited email.
        {isOwner ? " Only you can remove members." : ""}
      </p>

      <AlertDialog
        open={confirmTarget !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmTarget?.type === "remove"
                ? `Remove ${confirmTarget.member.email}?`
                : "Leave this organization?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmTarget?.type === "remove"
                ? "This admin will immediately lose access to your organization. This can't be undone."
                : "You'll lose admin access to this organization. You can only rejoin with a new invitation. This can't be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              className={buttonVariants({ variant: "destructive" })}
              onClick={(event) => {
                event.preventDefault();
                if (confirmTarget?.type === "remove") {
                  void handleRemove(confirmTarget.member);
                } else {
                  void handleLeave();
                }
              }}
            >
              {confirmTarget?.type === "remove" ? "Remove member" : "Leave organization"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {orgId && (
        <InviteMemberModal
          open={inviteOpen}
          onOpenChange={setInviteOpen}
          orgId={orgId}
          onInvited={invalidate}
        />
      )}
    </div>
  );
}
