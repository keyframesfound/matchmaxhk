import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Copy, MailX, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  addAccountBlocklistEntry,
  listAccountBlocklist,
  removeAccountBlocklistEntry,
  type AccountBlocklistRow,
} from "./account-status.functions";

/** Human, unambiguous date: 2 Dec 2026. */
function formatAdded(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * Issue #308: the email block list (admin-only). Admins can block an email
 * that has no account yet; banned accounts land here automatically and
 * restore removes them. Writes go through admin-gated server functions —
 * the table itself has no client policies at all.
 */
export function BlocklistTab() {
  const [entries, setEntries] = useState<AccountBlocklistRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [removeTarget, setRemoveTarget] = useState<AccountBlocklistRow | null>(null);
  const [removing, setRemoving] = useState(false);

  const listFn = useServerFn(listAccountBlocklist);
  const addFn = useServerFn(addAccountBlocklistEntry);
  const removeFn = useServerFn(removeAccountBlocklistEntry);

  const reload = async () => {
    setLoading(true);
    try {
      const res = await listFn({});
      setEntries(res.entries);
      setLoadError(null);
    } catch (err) {
      // A failed load keeps the last good rows in state and shows the error
      // row, so the table never claims the block list is empty.
      setLoadError(err instanceof Error ? err.message : "The block list did not load.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleAdd() {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) return;
    setBusy(true);
    try {
      await addFn({ data: { email: trimmed, note: note.trim() || undefined } });
      toast.success(`${trimmed} is blocked from signing up`);
      setEmail("");
      setNote("");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to block email");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(entry: AccountBlocklistRow) {
    setRemoving(true);
    try {
      await removeFn({ data: { id: entry.id } });
      toast.success(`${entry.email} removed from the block list`);
      setRemoveTarget(null);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove entry");
    } finally {
      setRemoving(false);
    }
  }

  async function handleCopyEmail(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Email copied");
    } catch {
      toast.error("Could not copy the email");
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border/70 bg-card p-4">
        <p className="text-sm font-semibold text-[color:var(--ink)]">Block list</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Blocked emails and banned accounts' Google identities are refused at signup, including
          OAuth sign-in with a different Google account. Ban an existing account instead of adding
          it here; restoring a banned account removes its entry automatically.
        </p>

        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="email@example.com"
            className="h-9 max-w-xs text-xs"
          />
          <Input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            placeholder="Note (optional)"
            className="h-9 flex-1 text-xs"
          />
          <Button
            size="sm"
            onClick={() => void handleAdd()}
            disabled={busy || !email.trim()}
            className="h-9 gap-1.5 text-xs font-semibold"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Block email
          </Button>
        </div>
      </div>

      <ConsoleTable label="Email block list" density="compact" tableClassName="text-left text-xs">
        <ConsoleTableHead>
          <tr>
            <ConsoleTh>Account</ConsoleTh>
            <ConsoleTh>Note</ConsoleTh>
            <ConsoleTh>Added</ConsoleTh>
            <ConsoleTh align="right">Actions</ConsoleTh>
          </tr>
        </ConsoleTableHead>
        <ConsoleTableBody>
          {loading && entries.length === 0 && <ConsoleTableSkeletonRows columns={4} rows={4} />}

          {!loading && loadError && (
            <BlocklistErrorRow colSpan={4} message={loadError} onRetry={() => void reload()} />
          )}

          {!loading && !loadError && entries.length === 0 && (
            <ConsoleTableEmpty
              colSpan={4}
              icon={MailX}
              title="No blocked emails"
              description="Emails you block, and accounts you ban, are refused at signup."
            />
          )}

          {entries.map((entry) => (
            <tr key={entry.id} className="align-middle">
              {/* Email is the identity; the Google subject is its second half. */}
              <ConsoleRowHeader>
                <p
                  className="truncate font-mono text-sm font-medium text-[color:var(--ink)]"
                  title={entry.email}
                >
                  {entry.email}
                </p>
                {entry.google_sub ? (
                  <p
                    className="truncate font-mono text-[11px] text-muted-foreground"
                    title={entry.google_sub}
                  >
                    {entry.google_sub}
                  </p>
                ) : null}
              </ConsoleRowHeader>
              <ConsoleTd>
                {entry.note ? (
                  <span className="text-xs text-muted-foreground">{entry.note}</span>
                ) : null}
              </ConsoleTd>
              <ConsoleTd>
                <span className="text-xs text-muted-foreground">
                  {formatAdded(entry.created_at)}
                </span>
              </ConsoleTd>
              <ConsoleTd align="right">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm">
                      <MoreHorizontal aria-hidden="true" />
                      <span className="sr-only">Actions for {entry.email}</span>
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <DropdownMenuItem
                      onSelect={() => void handleCopyEmail(entry.email)}
                      className="cursor-pointer text-xs"
                    >
                      <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
                      Copy email
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => setRemoveTarget(entry)}
                      className="cursor-pointer text-xs text-destructive focus:bg-destructive/10 focus:text-destructive"
                    >
                      <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                      Remove from block list
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </ConsoleTd>
            </tr>
          ))}
        </ConsoleTableBody>
      </ConsoleTable>

      <AlertDialog
        open={removeTarget !== null}
        onOpenChange={(open) => {
          if (!open && !removing) setRemoveTarget(null);
        }}
      >
        <AlertDialogContent className="max-w-md border-border bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-lg font-semibold text-[color:var(--ink)]">
              Remove this email from the block list?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm text-muted-foreground">
              <span className="font-mono text-[color:var(--ink)]">
                {removeTarget?.email ?? "This email"}
              </span>{" "}
              can sign up again with this address.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel disabled={removing} className="h-9 text-xs font-semibold">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={removing}
              onClick={(event) => {
                event.preventDefault();
                if (removeTarget) void handleRemove(removeTarget);
              }}
              className="h-9 bg-destructive text-xs font-semibold text-destructive-foreground hover:bg-destructive/90"
            >
              {removing ? "Removing..." : "Remove from block list"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/**
 * A failed load must never read as "no blocked emails", so it gets a
 * destructive, left-aligned row above the retained last-good rows.
 */
function BlocklistErrorRow({
  colSpan,
  message,
  onRetry,
}: {
  colSpan: number;
  message: string;
  onRetry: () => void;
}) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-5 py-10">
        <div className="flex max-w-md flex-col items-start gap-1.5 text-left">
          <p className="flex items-center gap-2 text-sm font-semibold text-destructive">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            The block list did not load.
          </p>
          <p className="text-xs text-muted-foreground">
            The fetch failed, so this is not an empty list. Previously loaded entries are kept
            below.
          </p>
          <p className="text-xs text-muted-foreground">{message}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="mt-2 h-8 text-xs font-semibold"
            onClick={onRetry}
          >
            Try again
          </Button>
        </div>
      </td>
    </tr>
  );
}
