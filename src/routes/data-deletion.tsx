import type { ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";

import { PageContainer } from "@/components/layout/PageContainer";
import { PageIntro } from "@/components/layout/PageIntro";
import { PublicPage } from "@/components/layout/PublicPage";
import { localeLinks } from "@/features/i18n/seo";
import { LegalZhSummary, type ZhLegalItem } from "@/features/legal/legal-zh-summary";

export const Route = createFileRoute("/data-deletion")({
  head: () => ({
    meta: [
      { title: "Data Deletion | MatchMax" },
      {
        name: "description",
        content:
          "How to delete your MatchMax account, the personal data we hold, and the data we received when you signed in with Google.",
      },
      { name: "robots", content: "index, follow" },
    ],
    links: localeLinks("/data-deletion"),
  }),
  component: DataDeletionPage,
});

export const INTRO_TEXT = `MatchMax Data Deletion
Operator: Hau Yui Chan, trading as MatchMax ("MatchMax", "we", "us")
Business Registration number: 41690777
Address: Shop T163, 3/F, The Capital, 61-65 Chatham Road South, Tsim Sha Tsui, Kowloon, Hong Kong
Email: contact@matchmax.hk`;

type Block = { kind: "p"; text: string } | { kind: "ul"; items: string[] };

const SECTIONS: { id?: string; title: string; blocks: Block[] }[] = [
  {
    title: "1. What you can delete",
    blocks: [
      {
        kind: "p",
        text: "You can ask us to delete your MatchMax account and the personal data linked to it, including everything we received when you signed in with Google: your name, your email address, your profile picture URL and your Google Account identifier.",
      },
      {
        kind: "p",
        text: "You can also ask us to delete specific items without closing your account, such as uploaded documents, listings you no longer use, or your Google profile picture. Use the same contact details in Section 3.",
      },
    ],
  },
  {
    title: "2. Delete it yourself (fastest)",
    blocks: [
      {
        kind: "p",
        text: "Sign in, open Account settings, scroll to the Danger zone and choose Delete account, then confirm. The account is closed immediately and further sign-in stops. We then erase or anonymise the associated records as described in Section 5.",
      },
      {
        kind: "ul",
        items: [
          "Go to matchmax.hk and sign in.",
          "Open Account, then the Danger zone section.",
          "Choose Delete account and confirm the dialog.",
          "You are signed out at the end. Deletion does not require an email.",
        ],
      },
    ],
  },
  {
    title: "3. Delete by email",
    blocks: [
      {
        kind: "p",
        text: "If you cannot sign in, email contact@matchmax.hk with the subject Data deletion request, sent from the address registered on the account. If you created the account with Google, send it from that Gmail address.",
      },
      {
        kind: "p",
        text: "We may ask one verification question so that we do not delete an account on someone else's request. We acknowledge the request and complete deletion within 30 days.",
      },
    ],
  },
  {
    id: "google-data",
    title: "4. Google user data and revoking access",
    blocks: [
      {
        kind: "p",
        text: "MatchMax requests only the email and profile scopes from Google. To stop MatchMax from reading your Google Account, open Google Account third-party access, find MatchMax and remove its access.",
      },
      {
        kind: "p",
        text: "Revoking access stops future Google sign-ins but does not by itself delete your MatchMax account or the data already stored. If you want the stored data removed as well, use Section 2 or Section 3 as well as revoking access.",
      },
      {
        kind: "p",
        text: "Section 14 of our [privacy policy](https://matchmax.hk/privacy-policy#google-sign-in) explains exactly what we receive from Google, how we use it and how long we keep it.",
      },
    ],
  },
  {
    title: "5. What we keep after deletion",
    blocks: [
      {
        kind: "p",
        text: "We erase or anonymise what deletion covers: your profile, listings, saved items, messages, uploaded documents and every Google identifier. A small set of records is kept where the law or a live dispute requires it:",
      },
      {
        kind: "ul",
        items: [
          "Fee, invoice and order records, kept for seven years for Hong Kong accounting and tax purposes.",
          "Records of a complaint, dispute, safeguarding concern or suspected fraud, kept until the matter is closed.",
          "Anything a court order, regulator or legal obligation requires us to retain.",
        ],
      },
      {
        kind: "p",
        text: "Backups rotate out within 35 days, so a deleted record may remain in a protected backup until the next rotation, after which it is gone.",
      },
    ],
  },
  {
    title: "6. Confirmation",
    blocks: [
      {
        kind: "p",
        text: "We send a confirmation when the deletion is complete. If anything remains that you believe should not, reply to that message and we will explain what it is and why it is retained, or correct it.",
      },
      {
        kind: "p",
        text: "This page forms part of our [privacy policy](https://matchmax.hk/privacy-policy) and is written to the same Hong Kong Personal Data (Privacy) Ordinance standard.",
      },
    ],
  },
];

const ZH_NOTICE =
  "以下為中文摘要。本頁以英文原文為準；如中英文版本有任何歧義，概以英文版本為依據。";

const ZH_SUMMARY: readonly ZhLegalItem[] = [
  {
    heading: "1. 可以刪除的資料",
    body: "你可要求刪除 MatchMax 帳戶及相關個人資料，包括以 Google 登入時取得的姓名、電郵、頭像網址及 Google 帳戶識別碼；亦可只刪除個別上載文件或個人檔案圖片。",
  },
  {
    heading: "2. 自行刪除（最快）",
    body: "登入後前往帳戶設定，於「危險區域」選擇「刪除帳戶」並確認。帳戶會即時關閉，並會登出。",
  },
  {
    heading: "3. 以電郵要求刪除",
    body: "如無法登入，請以註冊電郵（如以 Google 註冊則用該 Gmail）發送電郵至 contact@matchmax.hk，主旨為「Data deletion request」。我們可能核實身分，並於 30 日內完成。",
  },
  {
    heading: "4. Google 資料與撤銷授權",
    body: "你可於 Google 帳戶的「第三方應用程式存取權」移除 MatchMax，停止日後以 Google 登入；但這不會刪除已儲存的帳戶資料，需同時使用第 2 或第 3 項。",
  },
  {
    heading: "5. 刪除後仍會保留的紀錄",
    body: "收費、發票及訂單紀錄保留七年；投訴、爭議、安全或懷疑欺詐紀錄保留至事件結束；法律或法院命令要求的紀錄亦會保留。備份會於 35 日內輪替清除。",
  },
];

const INLINE_TOKEN = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;

function renderInline(text: string) {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let key = 0;
  for (const match of text.matchAll(INLINE_TOKEN)) {
    const start = match.index ?? 0;
    if (start > cursor) nodes.push(text.slice(cursor, start));
    nodes.push(
      <a
        key={key++}
        href={match[2]}
        target="_blank"
        rel="noreferrer noopener"
        className="font-semibold text-[color:var(--brand-link)] underline underline-offset-4"
      >
        {match[1]}
      </a>,
    );
    cursor = start + match[0].length;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return nodes;
}

function DataDeletionPage() {
  const { i18n } = useTranslation();
  const showZhSummary = Boolean(i18n.language?.startsWith("zh"));

  return (
    <PublicPage>
      <PageIntro
        description="How to delete your MatchMax account, the personal data we hold, and the data we received when you signed in with Google."
        meta="Applies to every MatchMax account"
        title="Data deletion"
      />

      <section className="py-14 sm:py-20">
        <PageContainer width="narrow">
          <div className="space-y-12">
            {showZhSummary ? (
              <LegalZhSummary items={ZH_SUMMARY} notice={ZH_NOTICE} title="中文摘要" />
            ) : null}

            <div className="border-b border-border pb-12 text-base leading-7 text-muted-foreground">
              <p className="whitespace-pre-wrap">{INTRO_TEXT}</p>
            </div>

            {SECTIONS.map((section) => (
              <article
                key={section.title}
                id={section.id}
                className="scroll-mt-24 border-b border-border pb-12 last:border-b-0 last:pb-0"
              >
                <h2 className="text-2xl font-bold text-foreground sm:text-3xl">{section.title}</h2>
                <div className="mt-5 space-y-5 text-base leading-7 text-muted-foreground">
                  {section.blocks.map((block, index) =>
                    block.kind === "ul" ? (
                      <ul
                        key={index}
                        className="list-disc space-y-3 pl-5 marker:text-[color:var(--brand-link)]"
                      >
                        {block.items.map((item, itemIndex) => (
                          <li key={itemIndex} className="pl-1">
                            {renderInline(item)}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p key={index} className="whitespace-pre-wrap">
                        {renderInline(block.text)}
                      </p>
                    ),
                  )}
                </div>
              </article>
            ))}

            <article className="border-t border-border pt-12">
              <h2 className="text-2xl font-bold text-foreground sm:text-3xl">Need help?</h2>
              <p className="mt-5 max-w-2xl text-base leading-7 text-muted-foreground">
                Email{" "}
                <a
                  className="font-semibold text-[color:var(--brand-link)] underline underline-offset-4"
                  href="mailto:contact@matchmax.hk"
                >
                  contact@matchmax.hk
                </a>{" "}
                and we will confirm what we hold about you and what deletion will remove.
              </p>
            </article>
          </div>
        </PageContainer>
      </section>
    </PublicPage>
  );
}
