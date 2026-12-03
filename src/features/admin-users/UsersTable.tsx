import {
  MoreHorizontal,
  Shield,
  ShieldOff,
  Ban,
  ShieldCheck,
  Trash2,
  Copy,
  User,
  CircleAlert,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  ConsoleTable,
  ConsoleTableBody,
  ConsoleTableEmpty,
  ConsoleTableHead,
  ConsoleTableSkeletonRows,
  ConsoleRowHeader,
  ConsoleTd,
  ConsoleTh,
} from "@/components/ui/console-table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ROLE_DISPLAY_NAMES } from "@/features/auth/roleLabel";
import { InitialAvatar } from "@/components/ui/initial-avatar";
import { accountStatusLabel, type StatusAction } from "./account-status.shared";
import type { UserRow } from "./UserStatsOverview";

interface UsersTableProps {
  users: UserRow[];
  isLoading: boolean;
  /** A failed load gets its own row, never the empty state. */
  isError?: boolean;
  onRetry?: () => void;
  /** True when the search box or role filter is narrowing the list. */
  isFiltered?: boolean;
  onClearFilters?: () => void;
  onManageRoles: (user: UserRow) => void;
  onDeleteUser: (user: UserRow) => void;
  /** Issue #308: row-level Suspend / Ban / Restore controls. */
  onStatusAction: (user: UserRow, action: StatusAction) => void;
  /** Only admins (and super admins) may ban or restore. */
  canBan: boolean;
}

/** Status colours come from the Badge tokens, never ad-hoc palette classes. */
function statusBadgeVariant(status: string | null | undefined): "success" | "warning" | "danger" {
  if (status === "banned") return "danger";
  if (status === "suspended") return "warning";
  return "success";
}

export function UsersTable({
  users,
  isLoading,
  isError = false,
  onRetry,
  isFiltered = false,
  onClearFilters,
  onManageRoles,
  onDeleteUser,
  onStatusAction,
  canBan,
}: UsersTableProps) {
  const handleCopyId = (id: string) => {
    navigator.clipboard.writeText(id);
    toast.success("User ID copied");
  };

  return (
    <ConsoleTable label="User directory" density="compact" tableClassName="text-left text-xs">
      <ConsoleTableHead>
        <tr>
          <ConsoleTh>User</ConsoleTh>
          <ConsoleTh>Status</ConsoleTh>
          <ConsoleTh>Granted roles</ConsoleTh>
          <ConsoleTh align="right">Actions</ConsoleTh>
        </tr>
      </ConsoleTableHead>
      <ConsoleTableBody>
        {isLoading && <ConsoleTableSkeletonRows columns={4} rows={6} />}

        {!isLoading && isError && (
          <ConsoleTableEmpty
            colSpan={4}
            icon={CircleAlert}
            title="Could not load users"
            description="The directory did not load. Check your connection and try again."
            action={
              onRetry ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onRetry}
                  className="h-8 text-xs font-semibold"
                >
                  Try again
                </Button>
              ) : undefined
            }
          />
        )}

        {!isLoading && !isError && users.length === 0 && (
          <ConsoleTableEmpty
            colSpan={4}
            icon={User}
            title={isFiltered ? "No users match this view" : "No users yet"}
            description={
              isFiltered
                ? "Clear the search and role filter to see every account."
                : "Accounts appear here after someone signs up or you invite them."
            }
            action={
              isFiltered && onClearFilters ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={onClearFilters}
                  className="h-8 text-xs font-semibold"
                >
                  Clear search and filters
                </Button>
              ) : undefined
            }
          />
        )}

        {!isLoading &&
          !isError &&
          users.map((user) => {
            const displayName = user.display_name ?? user.email ?? "this user";
            return (
              <tr key={user.user_id} className="align-middle">
                {/* Identity is the row header. Issue #437: the shared branded
                    initial avatar keeps staff faces consistent with the desk. */}
                <ConsoleRowHeader>
                  <div className="flex items-center gap-3">
                    <InitialAvatar
                      stableId={user.user_id}
                      name={user.display_name ?? user.email}
                      className="h-9 w-9 text-xs"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[color:var(--ink)]">
                        {user.display_name ?? "No name set"}
                      </p>
                      <p className="truncate font-mono text-xs text-muted-foreground">
                        {user.email ?? "No email linked"}
                      </p>
                    </div>
                  </div>
                </ConsoleRowHeader>

                {/* Account status (issue #308) */}
                <ConsoleTd>
                  <Badge
                    variant={statusBadgeVariant(user.account_status)}
                    className="text-[11px]"
                    title={user.account_status_reason ?? undefined}
                  >
                    {accountStatusLabel(user.account_status)}
                  </Badge>
                </ConsoleTd>

                {/* Granted roles */}
                <ConsoleTd>
                  {user.roles.length === 0 ? (
                    <span className="text-xs text-muted-foreground">None</span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {user.roles.map((role) => (
                        <Badge key={role} variant="outline" className="text-[11px]">
                          {ROLE_DISPLAY_NAMES[role]}
                        </Badge>
                      ))}
                    </div>
                  )}
                </ConsoleTd>

                {/* The single action surface for the row. */}
                <ConsoleTd align="right">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm">
                        <MoreHorizontal aria-hidden="true" />
                        <span className="sr-only">Actions for {displayName}</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">
                        User actions
                      </DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => onManageRoles(user)}
                        className="cursor-pointer text-xs"
                      >
                        <Shield className="mr-2 h-4 w-4" aria-hidden="true" />
                        Manage roles
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => onStatusAction(user, "suspend")}
                        className="cursor-pointer text-xs"
                      >
                        <ShieldOff className="mr-2 h-4 w-4" aria-hidden="true" />
                        Suspend
                      </DropdownMenuItem>
                      {canBan && (
                        <DropdownMenuItem
                          onClick={() => onStatusAction(user, "ban")}
                          className="cursor-pointer text-xs text-destructive focus:bg-destructive/10 focus:text-destructive"
                        >
                          <Ban className="mr-2 h-4 w-4" aria-hidden="true" />
                          Ban
                        </DropdownMenuItem>
                      )}
                      {canBan && user.account_status && user.account_status !== "active" && (
                        <DropdownMenuItem
                          onClick={() => onStatusAction(user, "restore")}
                          className="cursor-pointer text-xs"
                        >
                          <ShieldCheck className="mr-2 h-4 w-4" aria-hidden="true" />
                          Restore
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => handleCopyId(user.user_id)}
                        className="cursor-pointer text-xs"
                      >
                        <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
                        Copy user ID
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => onDeleteUser(user)}
                        className="cursor-pointer text-xs text-destructive focus:bg-destructive/10 focus:text-destructive"
                      >
                        <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                        Delete account
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </ConsoleTd>
              </tr>
            );
          })}
      </ConsoleTableBody>
    </ConsoleTable>
  );
}
