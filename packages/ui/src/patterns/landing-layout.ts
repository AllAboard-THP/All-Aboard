/** Horizontal padding for full-bleed landing chrome (logo left, auth actions right). */
export const LANDING_EDGE_PADDING_CLASS =
  "w-full px-4 sm:pl-5 sm:pr-6 lg:pl-8 lg:pr-10 xl:pl-10 xl:pr-14";

/** Root wrapper for in-app pages on `AppAbstractBackground`. */
export const APP_STAGE_CLASS = "app-stage";

/**
 * Canonical app chrome — header, footer, brand, offsets.
 * Single source of truth: all MVP pages MUST use these constants or
 * `AppChromeHeader` / `AppChromeFooter` / `AppChromeBrand` from `app-chrome-shell.tsx`.
 * See `.cursor/rules/app-chrome-shell.mdc` and `Docs/design-system/app-shell.md`.
 */

/** Header surface, the same on the landing and in the app (`.landing-shell-chrome`). */
export const APP_SHELL_HEADER_CHROME_CLASS =
  "landing-shell-chrome landing-shell-chrome--header";

/** Footer surface, the same on the landing and in the app. */
export const APP_SHELL_FOOTER_CHROME_CLASS =
  "landing-shell-chrome landing-shell-chrome--footer";

/** Sidebar surface: same chrome, hairline on the right from `md`. */
export const APP_SHELL_SIDEBAR_CHROME_CLASS =
  "landing-shell-chrome landing-shell-chrome--sidebar";

/** Collapsed rail width (icon-only). */
export const APP_SIDEBAR_WIDTH_COLLAPSED = "4rem";

/** Expanded drawer width — primary navigation + context panel. */
export const APP_SIDEBAR_WIDTH_EXPANDED = "18rem";

/**
 * Header grid when sidebar is present — leading column grows with brand (logo + wordmark)
 * even if the sidebar rail is collapsed to icon width.
 */
export const APP_CHROME_HEADER_SIDEBAR_GRID_CLASS =
  "md:grid-cols-[minmax(var(--app-sidebar-width),max-content)_minmax(0,1fr)]";

/** Sidebar shell width transition — see `.app-sidebar-shell` in globals.css. */
export const APP_SIDEBAR_SHELL_CLASS = "app-sidebar-shell w-full md:w-[var(--app-sidebar-width)]";

/** Fixed app header shell (feed + in-app pages). */
export const APP_CHROME_HEADER_CLASS = `fixed top-0 z-50 w-full ${APP_SHELL_HEADER_CHROME_CLASS}`;

/** App footer chrome (feed + in-app pages). */
export const APP_CHROME_FOOTER_CLASS = APP_SHELL_FOOTER_CHROME_CLASS;

/** Landing shell footer. */
export const LANDING_SHELL_FOOTER_CLASS = APP_SHELL_FOOTER_CHROME_CLASS;

/** Landing header auth: plain link. */
export const LANDING_HEADER_GHOST_BUTTON_CLASS = "h-8 rounded-full border-0 px-3 leading-none";

/** Landing header auth: outlined pill. */
export const LANDING_HEADER_OUTLINE_BUTTON_CLASS =
  "h-8 min-w-[7.5rem] rounded-full px-4 leading-none";

/** Header inner row — same alignment as `LandingPublicHeader`. */
export const APP_CHROME_HEADER_ROW_CLASS =
  `flex min-h-[4.25rem] w-full items-center justify-between gap-4 sm:min-h-[4.75rem] ${LANDING_EDGE_PADDING_CLASS}`;

/** Header brand mark — portrait SVG; height-led sizing keeps aspect ratio. */
export const APP_CHROME_BRAND_MARK_CLASS = "h-10 w-auto shrink-0 sm:h-14";

/** Header brand wordmark: the only place for the indigo to pink gradient. */
export const APP_CHROME_BRAND_WORDMARK_CLASS =
  "app-chrome-brand-wordmark gradient-text min-w-0 text-[1.05rem] font-bold tracking-tight sm:text-3xl";

/** Footer inner row — same alignment as landing shell footer. */
export const APP_CHROME_FOOTER_ROW_CLASS =
  `flex w-full flex-col items-center justify-between gap-4 md:flex-row ${LANDING_EDGE_PADDING_CLASS}`;

/** Offset below fixed header (logo + tagline) — landing hero / shell. */
export const LANDING_HEADER_OFFSET_CLASS = "pt-[4.75rem] sm:pt-20";

/** Same left edge as the landing and the sign-in pages. */
export const APP_CHROME_MAIN_INNER_CLASS = "mx-auto w-full max-w-[82rem]";

/** Feed three-column — wide stage with a soft max width. */
export const APP_CHROME_FEED_INNER_CLASS = "mx-auto w-full min-w-0 max-w-[100rem]";

/** Shell footer spacing aligned with landing. */
export const APP_CHROME_FOOTER_SHELL_CLASS =
  "mt-auto shrink-0 py-6 sm:py-8";

/** Symmetric horizontal padding for landing hero — aligned with header/footer edges. */
export const LANDING_HERO_PADDING_CLASS = LANDING_EDGE_PADDING_CLASS;

/** Hero fills viewport between header and footer — vertically centered. */
export const LANDING_HERO_SECTION_CLASS =
  "relative flex min-h-0 flex-1 flex-col justify-center py-4 sm:py-6";

/** Landing body: hero stage, vertically centred, padded like the chrome. */
export const LANDING_HERO_BODY_CLASS = `z-[1] ${LANDING_HERO_SECTION_CLASS} ${LANDING_HERO_PADDING_CLASS}`;

/** Hero grid wrapper — full-width stage between header and footer. */
export const LANDING_HERO_CONTAINER_CLASS =
  "flex w-full min-h-0 flex-1 items-center";

export const LANDING_HERO_GRID_CLASS =
  "grid w-full min-h-0 min-w-0 flex-1 items-stretch gap-10 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] lg:gap-x-16 lg:py-2 xl:gap-x-24 2xl:gap-x-32";

/** Left column — fills grid row height; copy spread top-to-bottom on large screens. */
export const LANDING_HERO_COPY_CLASS =
  "flex min-h-0 min-w-0 flex-col gap-6 sm:gap-8 lg:h-full lg:justify-between lg:gap-10 xl:gap-12";

/** Eyebrow + title + description stack. */
export const LANDING_HERO_COPY_TOP_CLASS =
  "flex flex-col gap-5 sm:gap-6 lg:gap-7 xl:gap-8";

/** Feature pills — horizontal row under description area. */
export const LANDING_HERO_PILLS_CLASS =
  "flex flex-row flex-wrap gap-2.5 sm:gap-3 lg:flex-nowrap lg:gap-3.5 lg:shrink-0";

/** Right column — centers the login slot in the grid cell (horizontal + vertical). */
export const LANDING_HERO_LOGIN_COLUMN_CLASS =
  "grid min-w-0 w-full items-center justify-items-center lg:min-h-full lg:justify-items-end";

/** Fixed-width slot so the card can center (avoid `w-full` on the card itself). */
export const LANDING_HERO_LOGIN_SLOT_CLASS =
  "w-[min(100%,28rem)] sm:w-[30rem] lg:w-[34rem] xl:w-[36rem]";

export const LANDING_HERO_HEADING_CLASS = "text-display";

export const LANDING_HERO_DESCRIPTION_CLASS =
  "text-lead max-w-[36rem] text-pretty text-copy";

/** Auth card width — fills its parent slot (`LANDING_HERO_LOGIN_SLOT_CLASS` on landing). */
export const LANDING_AUTH_CARD_WIDTH_CLASS = "w-full";

/** Login card inner layout. */
export const LANDING_LOGIN_CARD_LAYOUT_CLASS =
  "flex shrink-0 flex-col justify-center gap-6 p-6 sm:p-8";

/** Register card — denser than login so the full form fits without inner scroll. */
export const REGISTER_LANDING_CARD_LAYOUT_CLASS =
  "flex shrink-0 flex-col justify-center gap-4 p-5 sm:p-7";

/** Register page card width — compact generic signup form. */
export const REGISTER_LANDING_CARD_WIDTH_CLASS = "w-full max-w-lg";

/** Panel surface: `.surface-card` in globals.css, the one used by `Card`. */
export const SURFACE_CARD_CLASS = "surface-card";

/** Rail list rows — scaled closer to center post typography. */
export const FEED_RAIL_LIST_ITEM_CLASS =
  "w-full rounded-lg p-4 text-left transition-colors duration-300 hover:bg-accent";

/** Sign-in and sign-up panel: lifted off the stage by a neutral shadow. */
export const LANDING_LOGIN_CARD_CLASS = "surface-card surface-card--raised";

/** Taller fields for the sign-in and sign-up panels. */
export const LANDING_INPUT_CLASS = "h-11 sm:h-12";

/** Register fields — compact height to avoid card scroll on auth aux pages. */
export const REGISTER_LANDING_INPUT_CLASS =
  "h-10";

/** Sign-in and sign-up action, with `size="cta"`. */
export const LANDING_AUTH_SUBMIT_BUTTON_CLASS = "w-full";

/** Terms row, aligned with the fields above. */
export const REGISTER_LANDING_CGU_ROW_CLASS = "w-full";

/** Register submit, with `size="cta"`. */
export const REGISTER_LANDING_SUBMIT_BUTTON_CLASS = "w-full";

/** Collapsible feed thread inside unified post card — see globals.css `.feed-thread-panel`. */
export const FEED_POST_THREAD_PANEL_CLASS = "feed-thread-panel";

export const FEED_POST_THREAD_PANEL_OPEN_CLASS = "feed-thread-panel--open";

export const FEED_POST_THREAD_INNER_CLASS = "feed-thread-panel__inner";

export const FEED_COMMENT_ITEM_CLASS = "feed-comment-item";

export const FEED_COMMENT_ITEM_NEW_CLASS = "feed-comment-item--new";

export const FEED_REPLY_FOOTER_CLASS = "feed-reply-footer";
