"use client";

import type { SimilarHelpRequest, SimilarHelpRequestsResponse } from "@allaboard/types";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";

import { Node, Row, RowFooter, Rows, RowText, RowTitle } from "@allaboard/ui/components/rows";
import { typesetTitle } from "@allaboard/ui/lib/typeset";

import { Link } from "@/i18n/navigation";
import { excerpt } from "@/lib/excerpt";

/** Time without a key before asking. */
export const SIMILAR_WAIT_MS = 400;
/** The API refuses a longer title; the start says enough. */
const TITLE_MAX = 500;

/** The API needs two words in common: nothing to ask before. */
const hasTwoWords = (title: string) => (title.match(/[\p{L}\p{N}]+/gu) ?? []).length >= 2;

async function fetchSimilar(title: string, signal: AbortSignal): Promise<SimilarHelpRequest[]> {
  const query = new URLSearchParams({ title });
  const res = await fetch(`/api/help-requests/similar?${query}`, { signal });
  if (!res.ok) throw new Error(`Similar requests ${res.status}`);
  return ((await res.json()) as SimilarHelpRequestsResponse).items;
}

/**
 * Under the title of a new request: those already asked, solutions first
 * (help-requests.md). It informs and never stands in the way: an error shows
 * nothing, and publishing does not wait for it.
 */
export function SimilarRequests({ title }: { title: string }) {
  const t = useTranslations("helpForm.similar");
  const headingId = useId();
  const typed = title.trim().slice(0, TITLE_MAX);
  const [settled, setSettled] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setSettled(typed), SIMILAR_WAIT_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const enough = hasTwoWords(typed) && hasTwoWords(settled);
  const { data } = useQuery({
    queryKey: ["similar-help-requests", settled],
    queryFn: ({ signal }) => fetchSimilar(settled, signal),
    enabled: enough,
    // The list stays in place between two words.
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    retry: false,
  });
  const items = enough ? (data ?? []) : [];

  return (
    <>
      {/* Always there, so that screen readers announce what comes in. */}
      <p className="sr-only" role="status">
        {items.length > 0 ? t("title", { count: items.length }) : null}
      </p>
      {items.length > 0 ? (
        <section
          aria-labelledby={headingId}
          className="surface-card mt-1 overflow-hidden [--gutter:1rem] sm:[--gutter:1.25rem]"
          data-testid="similar-requests"
        >
          <div className="px-(--gutter) py-4">
            <h2 id={headingId} className="text-subheading m-0 text-foreground">
              {t("title", { count: items.length })}
            </h2>
            <p className="mt-1 mb-0 text-sm leading-relaxed text-muted-foreground">{t("hint")}</p>
          </div>
          <Rows bare className="inset-rule">
            {items.map((item) => (
              <li key={item.id}>
                <SimilarRequest item={item} />
              </li>
            ))}
          </Rows>
        </section>
      ) : null}
    </>
  );
}

function SimilarRequest({ item }: { item: SimilarHelpRequest }) {
  const t = useTranslations("helpForm.similar");
  const tPostCard = useTranslations("postCard");
  const { helpful, responsesCount } = item;
  const resolved = item.status === "resolved";
  const reply = excerpt(helpful?.excerpt, 200);

  return (
    <Row
      as="article"
      className="py-4"
      data-testid="similar-request"
      node={<Node on={resolved} />}
      head={
        <RowTitle as="h3" className="text-[0.95rem]">
          {/* A new tab: what is already written here would be lost. */}
          <Link href={`/requests/${item.id}`} target="_blank" prefetch={false}>
            {typesetTitle(item.title)}
            <span className="sr-only"> {t("newTab")}</span>
          </Link>
        </RowTitle>
      }
      status={
        resolved ? tPostCard("resolved")
        : responsesCount > 0 ? tPostCard("inDiscussion")
        : <span className="text-muted-foreground">{tPostCard("unanswered")}</span>
      }
      footer={
        helpful || responsesCount > 0 ? (
          <RowFooter
            meta={
              <>
                {helpful ? (
                  <span>
                    {helpful.authorName ?
                      t("helpedBy", { name: helpful.authorName })
                    : t("helped")}
                  </span>
                ) : null}
                {helpful?.hasCode ? <span>{t("withCode")}</span> : null}
                {responsesCount > 0 ? (
                  <span>{tPostCard("responsesCount", { count: responsesCount })}</span>
                ) : null}
              </>
            }
          />
        ) : undefined
      }
    >
      {reply ? <RowText>{reply}</RowText> : null}
    </Row>
  );
}
