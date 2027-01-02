import { SubjectCell } from "@allaboard/ui/components/subject";

type Props = {
  icon: string;
  accentColor: string;
  name: string;
  /** On the page of the subject itself. */
  lit?: boolean;
  /** Share of the busiest subject, 0 to 1. */
  level?: number;
};

/** The subject in a honeycomb cell: its icon when known, else two letters. */
export function SubjectIcon({ icon, accentColor, name, lit, level }: Props) {
  const label = icon.trim().length > 0 ? icon.slice(0, 2).toUpperCase() : name.slice(0, 2).toUpperCase();

  return <SubjectCell label={label} icon={icon} color={accentColor} lit={lit} level={level} />;
}
