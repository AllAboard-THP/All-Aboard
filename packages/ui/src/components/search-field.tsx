import * as React from "react"
import { SearchIcon } from "lucide-react"

import { Button } from "@allaboard/ui/components/button"
import { Input } from "@allaboard/ui/components/input"
import { cn } from "@allaboard/ui/lib/utils"

/**
 * Search field: the words, and on the right what acts on them, in one frame.
 * `submitLabel` when the search has to be sent; without it the list filters as
 * you type, and `children` can hold the button that clears the field.
 */
function SearchField({
  submitLabel,
  disabled,
  className,
  children,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "type"> & { submitLabel?: string }) {
  return (
    <div data-slot="search-field" className={cn("relative min-w-0 flex-1", className)}>
      {/* On a phone the button is the icon: one is enough. */}
      <SearchIcon
        aria-hidden
        className={cn(
          "pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground",
          submitLabel && "max-sm:hidden"
        )}
      />
      <Input
        type="search"
        autoComplete="off"
        disabled={disabled}
        className={cn(
          "pl-9",
          submitLabel && "pr-11 max-sm:pl-3 sm:pr-28",
          children && "pr-10 [&::-webkit-search-cancel-button]:appearance-none"
        )}
        {...props}
      />
      <div className="absolute inset-y-1 right-1 flex items-center">
        {submitLabel ? (
          <Button type="submit" variant="ghost" size="sm" className="h-full" disabled={disabled}>
            <SearchIcon className="sm:hidden" aria-hidden />
            <span className="max-sm:sr-only">{submitLabel}</span>
          </Button>
        ) : (
          children
        )}
      </div>
    </div>
  )
}

export { SearchField }
