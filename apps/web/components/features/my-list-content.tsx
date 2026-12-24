import type { HelpRequest } from "@allaboard/types";
import { getLocale, getTranslations } from "next-intl/server";

import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@allaboard/ui/components/alert";
import { Button } from "@allaboard/ui/components/button";
import { EmptyState } from "@allaboard/ui/components/empty-state";
import { Page, PageHeader } from "@allaboard/ui/components/page-header";
import { Rows } from "@allaboard/ui/components/rows";

import { PostCard } from "@/components/features/post-card";
import { Link } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { getPostCardLabels } from "@/lib/post-card-labels";

export type MyListKind = "posts" | "bookmarks";

type Props = {
  kind: MyListKind;
  items: HelpRequest[];
  loadError: string | null;
};

export async function MyListContent({ kind, items, loadError }: Props) {
  const t = await getTranslations("social");
  const tFeed = await getTranslations("feed");
  const locale = (await getLocale()) as AppLocale;

  const postCardLabels = await getPostCardLabels(locale);

  const title = kind === "posts" ? t("myPostsTitle") : t("myBookmarksTitle");
  const description =
    kind === "posts" ? t("myPostsDescription") : t("myBookmarksDescription");
  const sectionAria =
    kind === "posts" ? t("myPostsSectionAria") : t("myBookmarksSectionAria");
  const emptyTitle =
    kind === "posts" ? t("myPostsEmptyTitle") : t("myBookmarksEmptyTitle");
  const emptyDescription =
    kind === "posts"
      ? t("myPostsEmptyDescription")
      : t("myBookmarksEmptyDescription");
  const emptyCta =
    kind === "posts" ? t("myPostsEmptyCta") : t("myBookmarksEmptyCta");
  const emptyCtaHref = kind === "posts" ? "/help/new" : "/";
  const loginReturnPath = kind === "posts" ? "/me/posts" : "/me/bookmarks";

  return (
    <Page>
      <PageHeader
        title={title}
        description={description}
        meta={
          kind === "bookmarks" && items.length > 0 ? (
            <span>{t("myBookmarksCount", { count: items.length })}</span>
          ) : undefined
        }
      />

      {loadError ? (
        <Alert variant="destructive" data-testid="my-list-load-error">
          <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : null}

      {!loadError && items.length === 0 ? (
        <EmptyState
          data-testid="my-list-empty"
          title={emptyTitle}
          description={emptyDescription}
          action={
            <Button variant="outline" asChild>
              <Link href={emptyCtaHref}>{emptyCta}</Link>
            </Button>
          }
        />
      ) : null}

      {!loadError && items.length > 0 ? (
        <section aria-label={sectionAria}>
          <Rows data-testid="my-list-items">
            {items.map((item) => (
              <li key={item.id}>
                <PostCard
                  item={item}
                  labels={postCardLabels}
                  showSocialActions
                  socialLoginReturnPath={loginReturnPath}
                  defaultBookmarked={kind === "bookmarks" ? true : undefined}
                />
              </li>
            ))}
          </Rows>
        </section>
      ) : null}

      <div>
        <Button variant="outline" asChild>
          <Link href="/">{tFeed("backToFeed")}</Link>
        </Button>
      </div>
    </Page>
  );
}
