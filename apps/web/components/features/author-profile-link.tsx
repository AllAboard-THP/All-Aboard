import { Link } from "@/i18n/navigation";

export function resolveAuthorProfileHref(
  authorId: string,
  authorProfileId?: string,
): string {
  const profileId = authorProfileId ?? authorId;
  return `/users/${encodeURIComponent(profileId)}`;
}

export function AuthorProfileLink({
  authorId,
  authorProfileId,
  children,
  className,
}: {
  authorId: string;
  authorProfileId?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={resolveAuthorProfileHref(authorId, authorProfileId)}
      className={className ?? "link-quiet"}
    >
      {children}
    </Link>
  );
}

/** Name to show for an author: display name when known, else the raw `authorId`. */
export function authorDisplayLabel(item: {
  authorId: string;
  authorDisplayName?: string;
}): string {
  return item.authorDisplayName?.trim() || item.authorId;
}

const ACCOUNT_ID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/** Author of a row, or null when the API only gave an account id: nobody can read it. */
export function readableAuthor(item: {
  authorId: string;
  authorDisplayName?: string;
}): string | null {
  const label = authorDisplayLabel(item);
  if (ACCOUNT_ID.test(label)) return null;
  // An address is not a name to publish: keep what comes before the "@".
  return label.includes("@") ? label.slice(0, label.indexOf("@")) : label;
}

/** "Par Sarah", or "Profil de l’auteur" when there is no name to show. */
export function authorLine(
  item: { authorId: string; authorDisplayName?: string },
  tCommon: (key: "author" | "authorProfile", values?: { authorId: string }) => string,
): string {
  const author = readableAuthor(item);
  return author ? tCommon("author", { authorId: author }) : tCommon("authorProfile");
}

/**
 * Author name, linked to the public profile when the author is a registered
 * user (`authorProfileId` set). Otherwise plain text: no link to a missing page.
 */
export function AuthorName({
  item,
  className,
}: {
  item: { authorId: string; authorProfileId?: string; authorDisplayName?: string };
  className?: string;
}) {
  const label = authorDisplayLabel(item);
  if (!item.authorProfileId) {
    return <span className={className}>{label}</span>;
  }
  return (
    <AuthorProfileLink
      authorId={item.authorId}
      authorProfileId={item.authorProfileId}
      className={className}
    >
      {label}
    </AuthorProfileLink>
  );
}
