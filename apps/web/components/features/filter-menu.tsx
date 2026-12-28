"use client";

import { ChevronDownIcon } from "lucide-react";

import { Button } from "@allaboard/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@allaboard/ui/components/dropdown-menu";
import { cn } from "@allaboard/ui/lib/utils";

import { Link } from "@/i18n/navigation";

type Props = {
  /** What it filters by, on the button at rest: "Matière". */
  name: string;
  /** For assistive technology: "Filtrer par matière". */
  label: string;
  /** "All" first, then one link per value. */
  options: { key: string; label: string; href: string; active: boolean }[];
  size?: "sm" | "default";
};

/** A filter with many values: one button, which shows the chosen value as a selected choice. */
export function FilterMenu({ name, label, options, size = "default" }: Props) {
  const all = options[0]!;
  const current = options.find((option) => option.active) ?? all;
  const chosen = current !== all;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size={size}
          aria-label={`${label} : ${current.label}`}
          className={cn(
            "max-w-[11rem]",
            chosen ? "border-arrival-line bg-accent text-accent-foreground" : "bg-field",
          )}
        >
          <span className="truncate leading-normal">{chosen ? current.label : name}</span>
          <ChevronDownIcon aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
        {options.map((option) => (
          <DropdownMenuItem key={option.key} asChild>
            <Link
              href={option.href}
              aria-current={option.active ? "page" : undefined}
              className={option.active ? "text-primary" : undefined}
            >
              {option.label}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
