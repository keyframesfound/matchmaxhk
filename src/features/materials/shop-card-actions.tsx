import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Scale, Share2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { shareOrCopy } from "@/lib/share";
import { SaveNoteButton } from "@/features/materials/note-engagement";
import { CompareTable, type CompareTableRow } from "@/features/materials/compare-table";
import { formatMaterialTypeLabel, type MarketplaceMaterial } from "@/features/materials/queries";

/**
 * #556 card action bar (same neutral bar as tutor / case cards):
 * Compare (up to 3) · Share · Save, plus the shop's compare dialog.
 */

export const MAX_COMPARE = 3;

export function ShopCardActions({
  material,
  compared,
  onToggleCompare,
  onRequireAuth,
}: {
  material: MarketplaceMaterial;
  compared: boolean;
  onToggleCompare: () => void;
  onRequireAuth: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-pressed={compared}
        onClick={onToggleCompare}
        className={cn(compared && "text-[color:var(--brand-link)]")}
      >
        <Scale className="mr-1.5 h-4 w-4" aria-hidden />
        {t("notes.engage.add_to_compare")}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() =>
          void shareOrCopy(
            {
              title: material.title,
              text: material.summary ?? material.title,
              url: `${window.location.origin}/notes/${material.slug ?? material.id}`,
            },
            t("notes.engage.link_copied"),
            t("notes.engage.share_failed"),
          )
        }
      >
        <Share2 className="mr-1.5 h-4 w-4" aria-hidden />
        {t("notes.engage.share")}
      </Button>
      <SaveNoteButton materialId={material.id} onRequireAuth={onRequireAuth} className="ml-auto" />
    </div>
  );
}

export function ShopCompareDialog({
  open,
  onOpenChange,
  items,
  ratings,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: MarketplaceMaterial[];
  ratings: Map<string, { average: number | null; count: number }>;
}) {
  const { t } = useTranslation();
  const rows: CompareTableRow[] = [
    {
      key: "price",
      numeric: true,
      label: t("notes.engage.compare_price"),
      values: items.map((m) =>
        Number(m.price_hkd) === 0 ? t("notes.card.free") : `HK$${m.price_hkd}`,
      ),
    },
    {
      key: "type",
      label: t("notes.engage.compare_type"),
      values: items.map((m) => formatMaterialTypeLabel(m.material_type, t)),
    },
    {
      key: "curriculum",
      label: t("notes.engage.compare_curriculum"),
      values: items.map((m) => m.curriculum_tag || "-"),
    },
    {
      key: "subject",
      label: t("notes.engage.compare_subject"),
      values: items.map((m) => m.subject_tag ?? "-"),
    },
    {
      key: "category",
      label: t("notes.engage.compare_category"),
      values: items.map((m) => (m.subcategory ? t(`notes.subcategory.${m.subcategory}`) : "-")),
    },
    {
      key: "pages",
      numeric: true,
      label: t("notes.engage.compare_pages"),
      values: items.map((m) => (m.page_count != null ? String(m.page_count) : "-")),
    },
    {
      key: "language",
      label: t("notes.engage.compare_language"),
      values: items.map((m) =>
        m.content_language ? t(`notes.language.${m.content_language}`) : "-",
      ),
    },
    {
      key: "rating",
      label: t("notes.engage.compare_rating"),
      values: items.map((m) => {
        const r = ratings.get(m.id);
        return r && r.count > 0 && r.average != null
          ? `★ ${r.average.toFixed(1)} (${r.count})`
          : "-";
      }),
    },
    {
      key: "sold",
      numeric: true,
      label: t("notes.engage.compare_sold"),
      values: items.map((m) => String(m.sold_count)),
    },
    {
      key: "tutor",
      label: t("notes.engage.compare_tutor"),
      values: items.map((m) => m.tutor_display_name),
    },
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle id="shop-compare-title">{t("notes.engage.compare_title")}</DialogTitle>
          <DialogDescription>{t("notes.engage.compare_shop_description")}</DialogDescription>
        </DialogHeader>
        <CompareTable
          label={t("notes.engage.compare_title")}
          labelledBy="shop-compare-title"
          columns={items.map((m) => ({
            id: m.id,
            title: (
              <Link
                to="/notes/$slug"
                params={{ slug: m.slug ?? m.id }}
                className="text-[color:var(--brand-link)] hover:underline"
              >
                {m.title}
              </Link>
            ),
          }))}
          rows={rows}
        />
      </DialogContent>
    </Dialog>
  );
}
