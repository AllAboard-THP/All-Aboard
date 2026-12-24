import type { MissionPerson } from "@allaboard/types";
import { Fragment } from "react";

import { Link } from "@/i18n/navigation";

/** "Bob, Carol and Dan", each name leading to the profile. */
export function ProjectNames({ people, locale }: { people: MissionPerson[]; locale: string }) {
  let index = -1;
  return new Intl.ListFormat(locale, { type: "conjunction" })
    .formatToParts(people.map((person) => person.displayName))
    .map((part, position) => {
      if (part.type === "literal") return <Fragment key={position}>{part.value}</Fragment>;
      index += 1;
      return (
        <Link key={position} href={`/users/${people[index]!.id}`} className="link-quiet">
          {part.value}
        </Link>
      );
    });
}
