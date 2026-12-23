import * as React from "react"
import { SearchIcon } from "lucide-react"

import { Button } from "@allaboard/ui/components/button"

/** Button of a search field. On a phone it keeps only the icon, so the field stays readable. */
function SearchSubmit({
  label,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "children" | "type"> & { label: string }) {
  return (
    <Button type="submit" variant="outline" {...props}>
      <SearchIcon className="sm:hidden" aria-hidden />
      <span className="max-sm:sr-only">{label}</span>
    </Button>
  )
}

export { SearchSubmit }
