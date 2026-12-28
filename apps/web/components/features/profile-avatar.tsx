import { Avatar, AvatarFallback, AvatarImage } from "@allaboard/ui/components/avatar";

/** First letters of a name, for the avatar fallback. */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

/** Portrait of a profile header. The initials take over when the image fails. */
export function ProfileAvatar({ name, src }: { name: string; src?: string | null }) {
  return (
    <Avatar className="size-16 border border-arrival-line sm:size-20">
      {src?.trim() ? <AvatarImage src={src.trim()} alt={name} /> : null}
      <AvatarFallback className="text-xl">{initialsOf(name)}</AvatarFallback>
    </Avatar>
  );
}
