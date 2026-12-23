"use client";

import { ChevronDownIcon } from "lucide-react";

import { Button } from "@allaboard/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@allaboard/ui/components/dropdown-menu";

import { Link } from "@/i18n/navigation";

type Props = {
  label: string;
  /** "All skills" first, then one link per skill. */
  options: { key: string; label: string; href: string; active: boolean }[];
};

/** Skill filter of the projects: one button that names the current choice. */
export function ProjectSkillMenu({ label, options }: Props) {
  const current = options.find((option) => option.active) ?? options[0]!;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" aria-label={`${label} : ${current.label}`}>
          {current.label}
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
