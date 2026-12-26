import type { MissionPerson } from "@allaboard/types";
import { Fragment } from "react";

import { Link } from "@/i18n/navigation";

type Props<T> = {
  people: T[];
  locale: string;
  /** Shown in brackets after the name. */
  note?: (person: T) => string | null;
};

/** "Bob (12 verified commits), Carol and Dan", each name leading to the profile. */
export function ProjectNames<T extends MissionPerson>({ people, locale, note }: Props<T>) {
  let index = -1;
  return new Intl.ListFormat(locale, { type: "conjunction" })
    .formatToParts(people.map((person) => person.displayName))
    .map((part, position) => {
      if (part.type === "literal") return <Fragment key={position}>{part.value}</Fragment>;
      index += 1;
      const person = people[index]!;
      const text = note?.(person);
      return (
        <Fragment key={position}>
          <Link href={`/users/${person.id}`} className="link-quiet">
            {part.value}
          </Link>
          {text ? ` (${text})` : null}
        </Fragment>
      );
    });
}
