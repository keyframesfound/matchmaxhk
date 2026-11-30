import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * #907 (CEO override of closed #501 §1, 29 Nov 2026): /me and /account now
 * converge on one Account hub. /me is kept as a stable alias (old bottom-nav
 * links, bookmarks) and lands on /account, which keeps the Google-only
 * sign-in guard for signed-out visitors. The old 16-row utility list moved
 * into Settings (the hub's gear).
 */
export const Route = createFileRoute("/me")({
  beforeLoad: () => {
    throw redirect({ to: "/account", search: { tab: undefined, sub: undefined }, replace: true });
  },
});
