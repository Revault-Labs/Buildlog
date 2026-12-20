# ArtCraft Website UI/UX Specification

## 1. Overview

**Scope:** the Next.js project at `artcraft-website-next/`. This document describes the website source in that directory, not the separate Vite project elsewhere in the workspace or the linked ArtCraft web application.

**Project root:** `artcraft-website-next/`

**Verified stack:** Next.js App Router, React 19, TypeScript, Tailwind CSS 4 utilities with project CSS variables, GSAP/ScrollTrigger, Lenis, Three.js / React Three Fiber, and bespoke React components. The project is a public product/marketing site with download/repository instructions, interactive campaign pages, article content, and a shared-media viewer.

**Evidence and confidence**

- **Verified** means directly expressed in source/config/data.
- **Observed from source** means a design/UX interpretation of the coded structure and styles, not a browser screenshot judgment.
- **Unknown** means the result depends on runtime/API data, external services, viewport rendering, or behavior not established by this source inspection.
- Paths below are repository-relative. Unless a line number is given, use the named component, selector, or route file as the source anchor.

The shared visual system is substantially codified in `src/app/globals.css`, `src/components/landing/section-shell.tsx`, `src/components/ui/`, and the root layout. Some pages have bespoke structures and content. `DESIGN.md` describes an experimental intention; it is not a guarantee that every route currently implements every stated design idea.

## 2. Project UI/UX Identity

- **Product/site identity:** ArtCraft, presented as a provider of open-source creative desktop apps and ArtCraft Studio (AI image/video creation). The site also contains independent campaign, creator, pricing, support, and REVAULT architecture experiences.
- **Current home route:** `src/app/page.tsx` composes `Hero`, the Crafting Apps overview, Studio introduction, and closing content. The current `Hero` in `src/components/landing/hero.tsx` describes **REVAULT**, not ArtCraft Studio or the Crafting Apps family. Treat that mismatch as current implementation, not as a presumed intended brand hierarchy.
- **ArtCraft Studio landing:** `/studio`, composed from `StudioHero`, capability ticker, features, ownership, made-with content, and final CTA.
- **Visual language:** near-monochrome light/dark surfaces, fine rules, edge-to-edge rectangular cells, mono uppercase labels, strong grotesque display text, restrained blue accents, and editorial section numbering. Most corners are square.
- **Theme:** light “blueprint” and dark “viewport” variants share structure. Light is the CSS base; stored choice or OS preference selects the rendered theme.
- **Interaction personality:** product and process are explained with scroll reveals, video demonstrations, interactive architecture diagrams, download selectors, filters, and direct CTAs rather than a dashboard shell.
- **Source of intent:** `DESIGN.md`; source of current implementation: `src/app/globals.css`, `src/app/layout.tsx`, page modules under `src/app/`, and component modules under `src/components/`.

## 3. Design Philosophy

`DESIGN.md` describes a premium product-marketing direction, with “brutalist/instrument” structure and motion subordinate to product explanation. The implemented patterns support much of that direction:

1. **Structured negative space:** 1280px content rails, one-pixel borders, numbered “eyebrow” bands, and crosshair ticks make section frames legible.
2. **Editorial hierarchy:** Archivo display headings, Inter body copy, italic Instrument Serif contrast words, and small Geist Mono HUD labels.
3. **Hard-edged modular surfaces:** square controls and cell grids; few shadows; large color areas mostly limited to theme inversion, product/plan colors, or accent.
4. **Progressive enhancement:** reveal animations and scroll instruments are JS/motion gated; media previews have fallbacks; reduced-motion mode disables smooth scrolling and broad CSS animation.
5. **Product demonstration:** locally hosted or CDN video, campaign media, app screenshots, and a WebGL galaxy/viewport communicate capabilities.
6. **Experimental variation:** page-specific app colors, pricing identities, campaign composition, and the REVAULT architecture explorer extend the shared framework.

These are source-derived characteristics, not a claim that every route has been visually QA’d at every viewport.

## 4. Color System

All primary values are CSS custom properties in `src/app/globals.css` (light at lines 18–32, explicit dark at 38–52, OS dark fallback at 57–74). Alpha values below are CSS RGBA values as authored.

| Token | Light | Dark | Intended use |
|---|---|---|---|
| `--bg` | `#f2f1ee` | `#121316` | Main page and section surface |
| `--bg-raised` | `#faf9f7` | `#101014` | Raised controls/cards |
| `--bg-sunken` | `#e9e8e4` | `#060607` | Recessed surfaces, media backgrounds |
| `--ink` | `#101014` | `#f2f1ee` | Default text |
| `--ink-strong` | `#000000` | `#ffffff` | Strong headings |
| `--muted` | `rgba(16,16,20,.62)` | `rgba(242,241,238,.60)` | Secondary text |
| `--faint` | `rgba(16,16,20,.42)` | `rgba(242,241,238,.38)` | Tertiary labels |
| `--line` | `rgba(16,16,20,.16)` | `rgba(242,241,238,.15)` | Hairline borders |
| `--line-strong` | `rgba(16,16,20,.40)` | `rgba(242,241,238,.40)` | Emphasized borders |
| `--accent` | `#2d81ff` | `#2d81ff` | Brand blue for shape/surface/accent |
| `--accent-ink` | `#1659c4` | `#74aaff` | More contrast-safe blue text/glyph |
| `--invert-bg` | `#101014` | `#ffffff` | Inverted controls/highlights |
| `--invert-fg` | `#f2f1ee` | `#0b0b0c` | Text on inverted surfaces |
| `--danger` | `#b3261e` | `#ff6259` | Errors/destructive state |
| `--scanline` | `rgba(16,16,20,.03)` | `rgba(255,255,255,.025)` | Decorative scanline tint |

### Categorical color identities

- **Plan colors** (`globals.css`, `.plan-*`): Basic `--plan #00a873` / light `--plan-ink #007a54`, dark ink `#2fd39c`; Pro `#9d4cff` / `#7a2fe0`, dark `#c08fff`; Max `#d97700` / `#b35f00`, dark `#ffb347`; Enterprise `#3568c9` / `#2a55a8`, dark `#7ea3ee`.
- **Crafting Apps** use `.app-*` classes and per-theme `--app` / `--app-ink`. App surface colors: PhotoCraft `#2f7bf5`; VectorCraft `#e8573f`; FilmCraft `#8b5cf6`; LightCraft `#f2a516`; PdfCraft `#e8204f`; EffectCraft `#e0368f`; AniCraft `#dac604`; DesignCraft `#7bb51c`; FigCraft `#02da96`; TextureCraft `#c2672b`; MaterialCraft `#178a9c`; WordCraft `#4c6ef5`; SoundCraft `#14a9c4`; DeckCraft `#f26b1d`; CADCraft `#14a3c7`; GridCraft `#1f9d55`; Craft Anything `#4e7bfb`. `.app-ink` values are the authored contrast shades and have dark-theme overrides in `globals.css` (lines 324–375).
- **Other status colors:** no dedicated semantic success/warning/info token set is present in `globals.css`. Success commonly uses `--invert-*` and check icons; info uses blue/accent; warnings use icon/copy plus surface/border; error uses `--danger`.
- `@theme inline` maps core variables to Tailwind color utilities (`--color-*`, lines 78–93). `color-scheme` is switched for native controls.

The source comments say raw `--accent` is for surfaces/large shapes and `--accent-ink` for small text/glyphs. White text is also used on some accent badges/strips; contrast is not automatically certified here (see §18).

## 5. Typography System

Fonts are loaded with `next/font/google` in `src/app/layout.tsx`, assigned CSS variables, and mapped by `@theme inline` in `globals.css`:

| Role | Typeface | Source/configuration | Use |
|---|---|---|---|
| Display | Archivo variable, `--font-archivo` | Next font loader; `axes: ["wdth"]` | Headings, wordmarks |
| Serif contrast | Instrument Serif, 400 normal + italic, `--font-instrument` | Next font loader | A single italic emphasis phrase/word in many headlines |
| Body | Inter variable, `--font-inter` | Next font loader | Paragraphs and default body |
| Mono/HUD | Geist Mono variable, `--font-geist-mono` | Next font loader | Controls, code, labels, technical annotations |

Measured/authored type rules:

- `.font-display`: `font-stretch: 118%`, `font-weight: 620` (`globals.css`).
- `.hud-label`: Geist Mono, `0.6875rem` (11px), weight 500, tracking `0.15em`, uppercase.
- Shared page/campaign heading: `text-4xl`, `sm:text-5xl`, `md:text-6xl`; line-height `1.02`, tracking `-0.035em`; campaign hero reaches `lg:text-7xl`.
- Home hero heading: `text-3xl` → `sm:text-4xl`, 1.05 line height, tracking `-0.03em`.
- Body ledes often `text-lg` with relaxed line height; regular paragraph sizes are mostly Tailwind defaults.
- Markdown content: 1.75 body line-height; h1 2rem, h2 1.625rem, h3 1.25rem, h4 1.0625rem; heading line-height 1.1 and tracking `-0.02em`; paragraph `1.0625rem` (`globals.css`, `.article-content`).
- Labels use uppercase and tracking from `.hud-label`, `Label`, buttons, and inputs. There is no global text-transform on general body copy.
- The Archivo hero wordmark also has a canvas-rendered/static fallback treatment in `landing/hero-wordmark.tsx`; its precise optical dimensions are tuned in `src/lib/intro.ts` and related tuner groups.

## 6. Layout and Spacing

### Shared geometry

- Main site content rail: `max-w-[1280px]`; `.SectionShell` places one-pixel side borders around it. The immersive home hero is full bleed and intentionally does not use side rails.
- Standard section frame: full-width top rule, central content rail, optional corner tick marks. Eyebrows are sticky at `top-12` (48px), with a translucent background and blur.
- Global nav: sticky top, `z-50`, `min-h-12` (48px), bottom border, `bg-bg/95`, backdrop blur. Logo cell uses a right border.
- Standard section/page header interior padding: horizontal `px-6` then `md:px-10`; vertical `py-14` then `md:py-20`.
- Section grids commonly use `gap-px bg-line`, so gutters are the background line color. Cards are separate `bg-bg` / `bg-bg-raised` cells.
- Shared article body width `max-w-3xl`; common ledes `max-w-xl`; common hero content `max-w-2xl` or `max-w-4xl`.
- Homepage hero min-height: `calc(100svh - 3rem)`; content max width 1280px. The offset matches the 48px navigation band.
- Architecture viewport: 440px high by default, 540px at `sm`, 620px at `lg`.
- Media preview: minimum 360px tall, 620px at `lg`; image/video max-height `80svh`. Details side rail is 340px at large screens.
- Footer uses a 1280px bordered rail; columns change from 4 on `md` to 5 at `lg` (brand plus four link groups).
- The scroll ruler is available only on qualifying desktop input/viewport conditions; it hides the native scrollbar in full-motion mode. It is omitted on `/media`.

### Spacing, borders, and elevation

- Tailwind CSS 4 default spacing utilities are used directly; no project-specific spacing scale is declared. Common authored values: 1px grid gaps/borders; section padding 24px/40px horizontal and 56px/80px vertical; cell padding 24px/32px; eyebrow padding 24px/40px horizontal and 12px vertical.
- Radius: all Tailwind radius defaults are reset via `--radius-*: initial`. Components explicitly use `rounded-none`; the design language is square.
- Borders: predominantly one-pixel `--line`; some controls use `--line-strong`; highlighted pricing plan frame is inset 2px.
- Shadows: no shared card shadow token; primarily flat surfaces. Isolated UI uses Tailwind `shadow-lg` (e.g. launcher format menu).
- Z-index: sticky nav `z-50`; tooltips/dropdowns `z-50`; modal overlay `z-[70]`; section eyebrow `z-30`, ticks `z-[31]`; hero overlay `z-40`; scroll-ruler has its own fixed instrument layer (implementation in `components/ruler/scroll-ruler.tsx` and `ruler-shared.ts`).
- Positioning patterns: sticky site nav and section eyebrow, absolute ticks/labels/media overlays, portal-based fixed modal.

### Breakpoints

No project `tailwind.config.*` screen overrides were found. Responsive classes use the Tailwind defaults: `sm` 640px, `md` 768px, `lg` 1024px, `xl` 1280px, `2xl` 1536px. The custom `@media` rules found in global CSS are for color-scheme and reduced motion rather than custom viewport widths.

Important behavior-specific thresholds:

- Header main nav: `lg` (1024px); header pricing/social/theme/launch controls: `md` (768px); hamburger remains until `lg`.
- Scroll ruler: fine pointer + hover + minimum width 1024px; mobile/tablet UA suppressed. Reduced-motion desktop retains static rail and native scrollbar.
- Hero WebGL comparator: fine pointer + `min-width: 768px` + no reduced motion + WebGL available.
- Several grids: one column by default, 2 columns at `md`, 3 at `lg`, or 4 at `xl`, depending on section.
- Architecture comparison table enforces `min-w-[680px]` and scrolls horizontally on narrow screens.

## 7. Design Tokens

| Token / selector | Value | Source |
|---|---|---|
| `--bg`, `--bg-raised`, `--bg-sunken` | Light `#f2f1ee`, `#faf9f7`, `#e9e8e4`; dark `#121316`, `#101014`, `#060607` | `src/app/globals.css:18–20,38–40` |
| Text tokens `--ink`, `--ink-strong`, `--muted`, `--faint` | Light `#101014`, `#000`, rgba black `.62/.42`; dark `#f2f1ee`, `#fff`, rgba light `.60/.38` | `globals.css:21–24,41–44` |
| Rule tokens `--line`, `--line-strong` | Light rgba black `.16/.40`; dark rgba light `.15/.40` | `globals.css:25–26,45–46` |
| Accent `--accent`, `--accent-ink` | `#2d81ff`; light ink `#1659c4`; dark ink `#74aaff` | `globals.css:27–28,47–48` |
| Inversion `--invert-bg`, `--invert-fg` | Light `#101014` / `#f2f1ee`; dark `#fff` / `#0b0b0c` | `globals.css:29–30,49–50` |
| Error `--danger` | Light `#b3261e`; dark `#ff6259` | `globals.css:31,51` |
| Scanline `--scanline` | Light rgba black `.03`; dark rgba white `.025` | `globals.css:32,52` |
| Font variables | `--font-display: Archivo`; `--font-serif: Instrument Serif`; `--font-body: Inter`; `--font-mono: Geist Mono` | `globals.css:95–99`; `src/app/layout.tsx` |
| Display weight/stretch | 620 / 118% | `.font-display`, `globals.css` |
| HUD | 11px / 500 / `.15em` / uppercase | `.hud-label`, `globals.css` |
| Article body | 1.75 line height; article heading 1.1 | `.article-content`, `globals.css` |
| Rail | `1280px` max width | `SectionShell`, `PageHeader`, `SiteFooter` |
| Nav | 48px min-height / sticky top / z 50 | `SiteNav` |
| Eyebrow | sticky top 48px / backdrop blur | `SectionEyebrow` |
| Border radius | reset / square | `globals.css` `--radius-*: initial`; `Button` etc. |
| Theme transition | `.4s ease` custom-property transition; class removal at 450ms | `globals.css`; `ThemeToggle` |
| Invert hover | 120ms linear | `.invert-block`, `globals.css` |
| Button/input transition | 150ms | `Button`, `Input` |
| Modal transition | 200ms | `Modal` |
| Marquee duration | 36s linear infinite | `.marquee-track`, `globals.css` |
| Odometer digit transition | 280ms cubic-bezier(`.2,.9,.2,1`) | `.ruler-digit-col`, `globals.css` |
| Copy feedback | 1500ms | `CopyButton`; also media/pricing feedback |
| Breakpoints | 640 / 768 / 1024 / 1280 / 1536px | Tailwind defaults (no custom screen config found) |
| Architecture stage | 440 / 540 / 620px at base/sm/lg | `ArchitectureExplorer` |
| Media details column | 340px at `lg` | `MediaPage` |
| Button sizes | sm `11px` with 12px/6px padding; md `11px` with 16px/8px; lg 48px high and 24px horizontal | `ui/button.tsx` |
| Input height | 40px; horizontal padding 12px | `ui/input.tsx` |
| Select height/list max | 40px / 240px max-height | `ui/select.tsx` |
| Modal width | `max-w-lg` (32rem), credits modal `max-w-2xl` | `ui/modal.tsx`; `pricing/credits-modal.tsx` |
| Per-app colors | 17 `.app-*` identities | `globals.css:324–375` |
| Per-plan colors | Basic/Pro/Max/Enterprise | `globals.css:305–318` |

Spacing references are the standard Tailwind scale, not a separately declared token set. Per-frame animation/tuning values for the hero, intro, and ruler are grouped in `src/lib/intro.ts`, `src/components/landing/hero-galaxy-tunables.ts`, and `src/components/ruler/ruler-tunables.ts`; detailed values are intentionally user-adjustable through the development tuner rather than all repeated here.

## 8. Component Library

There are **89 `.tsx` component modules** under `src/components/`. The table inventories each module; nested helpers within a module are noted after it. “Shared” means used as a general building block or at the root; some modules are feature/page-scoped. The `.OLD` modules are retained source, not part of the current route composition unless imported elsewhere.

### Shared shell, navigation, motion, and media helpers

| Component/module | Purpose and appearance / behavior |
|---|---|
| `components/site-nav.tsx` — `SiteNav` | Sticky 48px header, logo, desktop Radix nav dropdowns, active-route inversion, responsive hamburger panel, theme toggle, pricing, Discord, Launch App. |
| `components/site-footer.tsx` — `SiteFooter` | Bordered rail with brand/contact cell and Studio, Craft Apps, Resources, Community link groups; responsive grid. |
| `components/theme-toggle.tsx` — `ThemeToggle` | Accessible button switches light/dark, writes `artcraft-theme` to localStorage and cross-fades tokens. |
| `components/intro-conductor.tsx` — `IntroConductor` | Coordinates first-load hero/wordmark intro motion; no standalone visible control. |
| `components/dev/tuner-panel.tsx` — `TunerPanel` | Draggable/collapsible development tuning panel; visible in dev or with `?tuner=1`, persisted tuner values and UI state. |
| `components/motion-provider.tsx` — `MotionProvider` | Initializes Lenis + GSAP ticker unless reduced motion; route scroll reset respects history/hash navigation. |
| `components/reveal-manager.tsx` — `RevealManager` | Progressive scroll reveal and section-frame choreography for `data-reveal` / `data-choreo`. Server markup remains visible without JS. |
| `components/ruler/scroll-ruler.tsx` — `ScrollRuler` | Optional desktop scroll instrument with section labels, progress, clickable/drag navigation, tuner controls; omitted on `/media`; reduced-motion static variant. |
| `components/ruler/heading-flow.tsx` — `HeadingFlow` | Heading/wordmark positioning and transition used by scroll ruler/intro. |
| `components/landing/section-shell.tsx` — `SectionShell`, `SectionEyebrow` | Shared 1280px rail, hairlines, ticks, sticky mono index/label/annotation band. |
| `components/page/page-header.tsx` — `PageHeader`, `Accent`, `BackLink`, `ArticleBody`, `NotFoundBody` | Interior-page header, serif emphasis span, article back link/markdown body and missing-content presentation. |
| `components/analytics.tsx` | Site analytics integration; no direct user-facing control. |
| `components/landing-context.tsx` | Landing/referral context tracking; no direct visual output. |
| `components/lazy-video.tsx` — `LazyVideo` | Defers video loading/playback until suitable visibility; used for demos. |
| `components/lite-youtube.tsx` — `LiteYouTube` | Lightweight click-to-play YouTube preview/embed wrapper. |
| `components/discord-button.tsx` — `DiscordButton` | Shared Discord CTA using button variants and icon. |
| `components/icons.tsx` | Custom GitHub, Discord, Instagram, Windows, Linux SVG icon components. |

### Core UI primitives (`components/ui/`)

All controls are square-edged and tokenized. Their export barrel is `components/ui/index.ts`.

| Component | Purpose, visual style, and states |
|---|---|
| `Button` (`button.tsx`) | Link or native button; primary, secondary, action, destructive, ghost; sm/md/lg; optional loading spinner; disabled/loading opacity. |
| `Input` (`input.tsx`) | Labeled 40px raised text field; optional leading icon/error; hover border sharpens, focus uses ink border, disabled state. |
| `Textarea` (`input.tsx`) | Same field tokens, resizable, defaults to 4 rows; validation message. |
| `Label` (`label.tsx`) | Mono uppercase 10px field label; optional required `*`. |
| `Select` (`select.tsx`) | Custom button/listbox; supports string/number options, placeholder, disabled, pointer outside close, arrows/Home/End/Enter/Space/Escape. |
| `Checkbox` (`checkbox.tsx`) | Native checkbox visually hidden behind square check graphic; controlled/uncontrolled, sm/md, focus-visible indicator, disabled. |
| `Switch` (`switch.tsx`) | Native button with `role=switch`, square track/knob, `aria-checked`; enabled/disabled states. |
| `TabSelector` (`tab-selector.tsx`) | Horizontal segmented tab buttons and sliding inverted indicator; disabled state can expose tooltip. |
| `Modal` (`modal.tsx`) | Portal dialog with dim backdrop, centered square panel, Escape/outside dismissal options, body scroll lock and enter transition. |
| `CloseButton` (`close-button.tsx`) | Square icon-only close control, sm/md/lg; invert hover. |
| `CopyButton` (`copy-button.tsx`) | Clipboard button with success/failure status text for 1.5s. |
| `Badge` (`badge.tsx`) | Mono 10px uppercase chip, sunken background and hairline border; optional icon. |
| `Tooltip` (`tooltip.tsx`) | Delayed hover/focus tooltip, top/bottom/left/right, optional description. |
| `TerminalBox` (`terminal-box.tsx`) | Terminal-labeled command block with horizontally scrollable code and copy control. |

### Landing, Crafting Apps, campaign, and domain components

| Module(s) | Purpose |
|---|---|
| `landing/hero.tsx` — `Hero`, `HeroPoster` | Full-viewport galaxy hero composition, wordmark, headline, CTA, facts and optional note. The current home `Hero` content is REVAULT-branded. |
| `landing/hero-galaxy.tsx` — `HeroGalaxy` | R3F/Three.js visual wall of clips or app icons, tunable motion/look, GPU/performance fallbacks. |
| `landing/hero-wordmark.tsx` — `HeroMasthead`, `HeroScrim` | Canvas/letter wordmark formation and legibility scrim; intro timeline. |
| `landing/hero-viewport.tsx` — `HeroViewport` | Video plus WebGL 3D blocking viewport comparison, cursor-driven scanline; gated to capable desktop/no-reduced-motion, video remains fallback. |
| `landing/hero-scene.tsx` — `HeroScene` | Three.js wireframe blocking scene used by `HeroViewport`. |
| `landing/studio-hero.tsx` — `StudioHero` | ArtCraft Studio hero with platform download, web app, GitHub and Craft Apps links. |
| `landing/studio-intro.tsx` — `StudioIntro` | Studio introduction panel used on `/`. |
| `landing/capability-ticker.tsx` — `CapabilityTicker` | Looping capability marquee. |
| `landing/features.tsx` — `Features` | Seven product feature/video cells. |
| `landing/ownership.tsx` — `Ownership` | Open-source/ownership principle grid. |
| `landing/made-with.tsx` — `MadeWith` | Community/creator showcase and embedded video set. |
| `landing/final-cta.tsx` — `FinalCta` | Studio ending CTA choices. |
| `landing/crafting-apps.tsx` — `CraftingApps` | App family showcase block. |
| `landing/quantum-challenge.tsx` | REVAULT/quantum challenge explanation module. |
| `landing/revault-architecture.tsx`, `landing/revault-diagrams.tsx`, `landing/revault-ecosystem.tsx`, `landing/revault-multichain.tsx`, `landing/revault-security.tsx`, `landing/revault-solution.tsx`, `landing/revault-technology.tsx`, `landing/revault-vision.tsx` | REVAULT story panels, architecture/cryptography diagrams and related narrative. Not all are in the current `/` route composition. |
| `landing/hero.OLD.tsx` | Retained prior hero implementation; not current home route. |
| `apps/crafting-apps-overview.tsx` — `CraftingAppsOverview`, `CraftingAppsClosing` | App family index/overview and closing section; used at `/` and `/apps`. |
| `apps/app-card.tsx` — `AppCard` | Individual Crafting App tile/card. |
| `apps/app-icon-row.tsx` — `AppIconRow` | App family icon row with configurable count. |
| `apps/app-wordmark.tsx` — `AppIcon`, `AppWordmark`, `ColorAccent`, `AppTab`, `appThemeClass` | App brand mark, name, accent and product-color theme helpers. |
| `apps/app-sections.tsx` — `AppDemo`, `AppGallery`, `AppShowcase`, `AppGetIt`, `AppFamily` | App detail sections: demo, screenshot gallery, created work, download/install options, sibling apps. |
| `apps/app-downloads.tsx` — `AppPlatformDownloads`, `DownloadRow`, `AppHeroDownloadButton`, `LauncherDownloadButton`, `useDetectedDesktop` | Per-platform releases; recommends detected platform/architecture; Linux format menu; fallback to all downloads. |
| `apps/launcher-callout.tsx` — `LauncherCallout`, `craftLauncherRecommended` | Launcher promotion and recommended downloads. |
| `apps/share-bar.tsx` — `ShareBar` | App detail page share actions. |
| `campaign/campaign-hero.tsx` — `CampaignHero`, `VimeoEmbed` | Centered campaign header/CTA plus optional 16:9 media panel. |
| `campaign/sections.tsx` — `CampaignSection`, `Prose`, `TipGrid`, `FaqAccordion`, `CommunityCta`, `ClosingCta` | Shared editorial campaign sections; `FaqAccordion` uses native `<details>`. |
| `campaign/campaign-cta.tsx` — `CampaignCta` | CTA choosing/opening web or desktop experience based on detected platform. |
| `campaign/reasons.tsx` — `Reasons` | Campaign reasons/features and marquee. |
| `campaign/example-videos.tsx` — `ExampleVideos` | Example-generation video cards. |
| `campaign/manifesto.tsx` — `Manifesto` | Editorial campaign manifesto section. |
| `campaign/h3-promptbox.tsx` — `H3PromptBox` | Prompt/settings UI; auth gate; submits generation, polls jobs, renders result/error cards. |
| `campaign/auth-gate-modal.tsx` — `AuthGateModal` | Inline email signup/login modal with password visibility, validation and error states. |
| `tutorials/tutorial-grid.tsx` — `TutorialGrid` | Tutorial category tabs and responsive thumbnail cards. |
| `beta/beta-form.tsx` — `BetaForm` | Beta application form, validation/loading/submission confirmation. |
| `download/download-page.tsx` — `DownloadPage` | Platform detection, download CTAs, system cards, Linux alternatives, quick-start and download modal. |
| `download/download-modal.tsx` — `DownloadModal` | Post-download signup/login invitation. |
| `download/crafting-apps-callout.tsx` — `CraftingAppsCallout` | Download page side callout to native Crafting Apps. |
| `pricing/pricing-header.tsx` — `PricingHeader` | Pricing header variant driven by URL/search context. |
| `pricing/pricing-table.tsx` — `PricingTable` and plan helpers | Billing cadence switch, cards, account-dependent checkout/switch/manage flows, plan colors and error/loading states. |
| `pricing/credits-cta.tsx` — `CreditsCta` | Opens one-time credit purchase dialog. |
| `pricing/credits-modal.tsx` — `CreditsModal` | Four credit packs, checkout loading/error state. |
| `architecture/architecture-explorer.tsx` — `ArchitectureExplorer` | Three architecture tabs, animated isometric transaction stages, speed/playback/camera controls, selectable node/link inspector, breakdown and table. |
| `architecture/iso-stage.tsx` — `IsoStage` | Interactive SVG/isometric diagram stage and animation. |
| `architecture/inspector-panel.tsx` — `InspectorPanel` | Details panel for selected node/link. |
| `linux/linux-repo-guide.tsx` — `LinuxRepoGuide` | Repository/package setup instructions across Flatpak, APT, RPM, Arch; platform commands and copy states. |
| `media/media-page.tsx` — `MediaPage` | Shared-media fetch/loading/error/retry shell and metadata/detail composition. |
| `media/media-preview.tsx` — `MediaPreview` | Image/video/audio/3D/file preview dispatcher with loading and unsupported/failure states. |
| `media/media-viewer-3d.tsx` — `MediaViewer3D` | Lazy, client-only WebGL mesh/splat viewer. |
| `media/media-details.tsx` — `MediaDetails` | Metadata, prompt/transcript, copy prompt/link, download, open original and product CTA. |
| `media/audio-player.tsx` — `AudioPlayer` | Custom waveform player, seek/volume/mute, playback and error messaging. |
| `media/audio-waveform.tsx` — `AudioWaveform` | Audio analyser waveform visualization. |
| `press-kit/press-kit-gallery.tsx` — `PressKitGallery` | Press-asset gallery/download cards. |

Internal helpers co-located in these modules include `PlanCell`, `EnterpriseCell`, `FeatureList`, `CellIndexRow`, `ContactButtons`; `ChannelLink`; modal signup/login/password fields; audio time formatting; app screenshot figures; architecture legend/inspector fields; and campaign example/reel cards. They are implementation details, not separate imported modules.

## 9. Complete Page Inventory

The App Router contains **23 visual page templates**. Dynamic routes render slugs from local content/data; generated child URLs depend on those sources.

| Route | Type / purpose |
|---|---|
| `/` | Main landing page / company hero and Crafting Apps + Studio story |
| `/studio` | ArtCraft Studio product landing |
| `/pricing` | Subscription comparison, cadence selection, credit purchase |
| `/download` | Studio downloads for Windows/macOS/Linux and quick start |
| `/apps` | Crafting Apps family index |
| `/apps/[slug]` | Product detail page generated from `CRAFTING_APPS` (17 slugs in the type/data roster) |
| `/architecture` | REVAULT architecture explainer and interactive simulator |
| `/beta` | Beta application form |
| `/creators/jboogxcreative` | Creator spotlight and Instagram-linked content |
| `/faq` | FAQ index |
| `/faq/[slug]` | Markdown FAQ article |
| `/freebsd` | FreeBSD repository setup and standalone package list |
| `/linux` | Linux repository guide |
| `/media/[token]` | Public shared-media viewer (token/API-dependent) |
| `/minimax-h3` | MiniMax H3 campaign and in-page generation promptbox |
| `/news` | News index |
| `/news/[slug]` | Markdown news article |
| `/press-kit` | Asset gallery and press contact |
| `/seedance-2` | Seedance 2.0 campaign |
| `/seedance2-5` | Seedance 2.5 information/campaign page |
| `/support` | Discord, email and FAQ contact choices |
| `/tutorials` | Filterable tutorial index |
| `/tutorials/[slug]` | Tutorial article/video page |

Content currently present under `src/content/`: eight FAQ markdown files, two news markdown files, and three tutorial markdown files. Publication flags in frontmatter can exclude items. `/apps/[slug]` is statically generated from `src/lib/crafting-apps.ts`.

**Non-visual App Router endpoints:** repository/package files and signing metadata under `/apt/**`, `/arch/**`, `/rpm/**`, `/pkg/**`, `/oci-signatures/**`, `/freebsd-setup/**`, `/keys/**`, `/releases.json`, `/index/**`, `/artcraft-oci.flatpakrepo`; media oEmbed/player helpers under `/media/[token]/oembed` and `/player`; app release-file route `/apps/[slug]/[filename]`; plus `robots.ts` and `sitemap.ts`. These serve package/API/metadata responses rather than page layouts.

**Redirect/legacy paths:** configured in `next.config.ts`: checkout return paths redirect to `app.getartcraft.com`; LoopCraft to `/apps`; DrawCraft to VectorCraft; PrintCraft to PdfCraft; legacy `/media?media=...` to `/media/[token]`.

## 10. Page-by-Page Specifications

### `/` — Home

`src/app/page.tsx` top-to-bottom: `RevealManager`; full-viewport `Hero`; `CraftingAppsOverview` with `showRevaultArchitecture`; `StudioIntro`; `CraftingAppsClosing`. Shared root nav/footer surround it. Hero is a full-bleed clip/icon galaxy with centered REVAULT copy, app launcher and documentation CTA; later framed sections use rails/ticks and app tiles. The copy/brand mismatch with the site's ArtCraft product positioning is real in the current source. Apps overview and closing use responsive grid/card composition. Main hero motion is WebGL/video/decorative; CTAs link to `/apps`, launcher releases and app. No page-specific form state.

### `/studio` — ArtCraft Studio

`StudioHero` with platform download, “Use on web”, Crafting Apps link, GitHub and platform facts; then capability ticker; seven feature/video entries; ownership, made-with showcase, final CTA. Videos/features use `src/lib/landing-data.ts`; embeds defer/lazy-load. Layout reuses full-width hero then numbered framed sections. CTA routes to `/download` and web app; no local account/workspace workflow.

### `/pricing`

Top: dynamic `PricingHeader` inside Suspense; default version includes blue promo strip and `PageHeader`; query-context version may show Seedance media. Next: `PricingTable` with yearly/monthly tabs, Basic/Pro/Max/Enterprise cells and trust strip; final credits/footnote grid. Cards show plan color, promo, prices, feature list and CTA. Checkout action depends on account state: signup checkout, subscribe, or switch plan; active account may see manage portal. Actions redirect to web app/API checkout, errors render above cards. Credit packs open modal. Responsive cards 1→2→4 columns; Seedance media/info uses 3:2 large grid.

### `/download`

`DownloadPage` begins with shared header, detected-platform primary download, web app link/version and optional side callout. It then displays the 3D interface screenshot, Windows/macOS/Linux platform cards and requirements, Linux alternate formats/repository details, three quick-start steps, then a post-click signup modal. User agent/architecture detection enhances the recommended platform after hydration. Mobile users see desktop-only disabled actions; global download disable flag changes CTAs to unavailable. Download links start natively; modal invites signup without blocking download.

### `/apps`

`CraftingAppsOverview` plus closing section. Overview organizes open-source native creative apps as a family; details are data-driven from `CRAFTING_APPS`. Cards/icons use per-app theme colors, layout uses hairline cell grids. Navigation leads to `/apps/[slug]`; CTA sections lead to downloads/community or related products. Exact card roster is data-driven.

### `/apps/[slug]`

Unknown slug returns not-found; static params from app roster. Top: `CampaignHero` with app icon, numbered app tab/wordmark, category/status, headline, lede, hero screenshot/caption, launcher (or direct release) CTA, docs/Discord/GitHub, platform facts and share controls. Optional demo follows, then Highlights, optional showcase, screenshot Gallery, Get It downloads, App Family, closing Discord CTA. `sectionIndex` shifts indices when optional content is absent. App-specific accent theme is wrapped around the page. Download card CTAs select matching OS/architecture where possible; Linux can choose Flatpak/AppImage/DEB/RPM/tarball. If no release exists, page offers community actions rather than an invalid download. Details and assets are data-driven; routes are limited to roster.

### `/architecture`

`PageHeader` introduces three REVAULT architecture approaches; `ArchitectureExplorer` then renders architecture selector, simulation toolbar, deterministic lifecycle stages, isometric stage and optional inspector, legend, architecture overview/complexity/security/limitations/components, and comparison table. User selects a tab, plays/pauses/replays, changes speed, zooms/fits/resets, selects stage/node/path, inspects it, and clears selection. State is maintained per architecture. Narrow screens get stacked stage/inspector; viewport height scales 440/540/620px; table horizontally scrolls. Reduced-motion disables animated playback controls.

### `/beta`

Framed beta intro with “takes about a minute” annotation, centered heading/copy, bordered form card. Inputs: app name, email, repo URL, description; hidden honeypot. Client validation prevents empty/invalid email. Submission shows loading; POSTs Google Form in `no-cors` mode; success confirmation includes submitted app/email and home link, while network rejection displays retry message. The opaque no-CORS response means actual server acceptance cannot be confirmed by client UX.

### `/creators/jboogxcreative`

Creator `CampaignHero` and create/follow actions; three featured portrait reels; animated credits marquee; four-column feed/Instagram content; craft/tips grid; Seedance 2.5 internal link; closing create CTA. Reel thumbnails are links to Instagram and have hover zoom/overlay/index. Responsive triptych becomes stacked on small width and 2-column feed becomes 4-column at `lg`.

### `/faq` and `/faq/[slug]`

Index has numbered `PageHeader`, guide count, two-column clickable article tiles. Slug page validates content, emits article metadata, optional full-width thumbnail, rendered Markdown and back link. Missing slug invokes not-found. Shared `.article-content` styles headings, lists, links, blockquotes, code/pre, images, video and YouTube embeds. Article source content is local markdown; only published FAQs are indexed.

### `/freebsd`

Page header with FreeBSD logos, supported architectures and install instructions; terminal setup blocks with copy; standalone package list by app/version and amd64/aarch64 download buttons. Rows wrap on narrow screens and commands can horizontally scroll. App data and release JSON produce download rows. Some styling in `src/app/freebsd/page.module.css`.

### `/linux`

Header with Linux mascot and repository format list; `LinuxRepoGuide` provides install/update instructions across formats. Repository key/fingerprint may be loaded from signing config; actual available output can be environment-dependent. Command snippets/copy controls and package actions link to package endpoints. Responsive content is grouped by OS/package format.

### `/media/[token]`

A share page shell with title/creator, “Open in ArtCraft” link, then API-backed states: loading, error/not-found/private with retry, or preview + 340px details sidebar. Preview branches by media kind: image, video, audio custom player, mesh/splat WebGL viewer, or unsupported-file message; load failures offer original file. Details can show metadata, prompt/negative prompt/reference images/transcript; copy prompt/share, download, open original and Get ArtCraft actions. JavaScript is required to fetch the shared media; `<noscript>` explains this. Page is `noindex`; viewer errors do not expose private media.

### `/minimax-h3`

Campaign header and interactive H3 promptbox, then overview, model highlights, example videos, prompt tips, FAQ accordion, closing CTA. Promptbox supports up to 2000 characters, sample prompts, aspect ratios 16:9/9:16/1:1, 2K/720p, durations 5/8/10/12/15 seconds, sound switch, Ctrl/Cmd+Enter submit. Logged-out users are sent through inline signup/login gate; successful auth resumes the typed prompt. Generation adds pending result, polls every 4s up to 180 attempts, then shows video or failure/timeout. Jobs stop polling when component unmounts and can be dismissed. Account/API availability is external.

### `/news` and `/news/[slug]`

News index uses date-sorted list rows (date, title, summary, arrow); empty collection says “No updates yet”. Article page includes date in eyebrow, headline/lede, back link, optional thumbnail and Markdown body. Missing slugs return not-found. Source content is local Markdown.

### `/press-kit`

Page header describes press assets; `PressKitGallery` presents file cards/actions; contact section offers Discord and phone link. Grid/card details are in `press-kit/press-kit-gallery.tsx`; exact assets can vary with its data source.

### `/seedance-2`

Campaign hero with Vimeo embed and CTA; Features, Ownership, Reasons, Made With, Community CTA, Closing CTA. Uses shared `CampaignSection`/section shell and video/feature data. Vimeo depends on external media/network.

### `/seedance2-5`

Hero with “coming” status and CTA; overview/disclaimer, prompt tips, FAQ accordion, manifesto, shared Features/Ownership/Reasons/Made With/Community, closing CTA. FAQ content marks rumor/fact caveats. Functional forms are not present on this route.

### `/support`

Shared page header then three channel cards: Discord (external), support email (mailto), FAQ (internal). Cards include icon/index/title/description/CTA and hover states; grid becomes three columns at `md`.

### `/tutorials` and `/tutorials/[slug]`

Index header, “Filter by editor” category tabs, live video count, responsive thumbnail card grid. Filtering is client-side and updates visible cards; default is All. Article slug page redirects aliases to canonical route, includes category label, abstract, back link, optional lightweight YouTube player and Markdown. Missing slug returns not-found. Index falls back to the 2D tutorial thumbnail. Content comes from published local Markdown.

## 11. Information Architecture

### Global navigation

Desktop nav (`SiteNav`): Home; Studio dropdown (Overview, web Image, web Video, Download); Resources dropdown (Tutorials, News, FAQ, Press Kit); Wiki (external); Support; Architecture; divider; Craft Apps. Right-side group: Pricing, Discord, theme toggle, Launch App. Desktop primary links show at `lg`; Pricing/social/theme/Launch group at `md`.

Mobile/tablet nav: theme toggle and hamburger; expandable vertical panel with grouped Studio/Resources links, leaf links, full-width Launch App and Pricing/Discord footer. Internal leaf selection closes the panel. Current route is marked by inverse highlight in nav. No separate sidebar or breadcrumb system; article pages use a BackLink.

Footer repeats Studio, Craft Apps, Resources and Community; it is the broadest secondary site map. App family entries are generated from `CRAFTING_APPS`.

```mermaid
flowchart TD
  Home["/"]
  Studio["/studio"]
  Pricing["/pricing"]
  Download["/download"]
  Apps["/apps"]
  AppDetail["/apps/[slug]"]
  Resources["Resources"]
  Tutorials["/tutorials"]
  Tutorial["/tutorials/[slug]"]
  News["/news"]
  NewsItem["/news/[slug]"]
  FAQ["/faq"]
  FAQItem["/faq/[slug]"]
  Press["/press-kit"]
  Support["/support"]
  Arch["/architecture"]
  Beta["/beta"]
  Linux["/linux"]
  FreeBSD["/freebsd"]
  Media["/media/[token]"]
  Campaigns["Campaign pages"]
  Home --> Apps
  Home --> Studio
  Studio --> Download
  Studio --> Pricing
  Apps --> AppDetail
  AppDetail --> Download
  AppDetail --> Linux
  AppDetail --> FreeBSD
  Resources --> Tutorials --> Tutorial
  Resources --> News --> NewsItem
  Resources --> FAQ --> FAQItem
  Resources --> Press
  Support --> FAQ
  Home --> Pricing
  Home --> Arch
  Home --> Beta
  Home --> Media
  Campaigns --> Studio
  Campaigns --> Pricing
```

The first-party header/footer do not link every route: campaign pages, beta, creator, Linux and FreeBSD are reachable from campaign/content links or footer rather than all being top-level nav items. Outbound web app actions use `WEBAPP_URL`/`webappUrl`; social and wiki links are external.

## 12. User Journey Maps

Only flows implemented in source are included.

### Download ArtCraft Studio

```mermaid
flowchart TD
  A["Visit /download"] --> B{"Desktop platform detected?"}
  B -- "Windows/macOS/Linux" --> C["Recommend platform/architecture build"]
  B -- "Unknown/mobile" --> D["Neutral platform cards or desktop-only state"]
  C --> E{"Downloads enabled?"}
  D --> E
  E -- "No" --> F["Disabled unavailable CTA"]
  E -- "Yes, user activates download" --> G["Browser starts installer download"]
  G --> H["Open signup invitation modal"]
  H --> I["Sign up / login on web app, or close modal"]
  C --> J["Choose alternate OS/Linux format or repository guide"]
```

### Beta application

1. Start at `/beta`; enter app name, email, repository URL, description.
2. Submit; empty values/invalid email show field-level messages and stop submission.
3. Valid values enter loading and send to Google Forms; honeypot-filled submission exits as success without sending.
4. Successful client request shows confirmation; network exception shows an error and retry path.
5. No app state beyond confirmation; user may return home.

### MiniMax H3 generation

```mermaid
flowchart TD
  A["Open /minimax-h3"] --> B["Enter prompt or select sample"]
  B --> C["Choose ratio, resolution, duration, sound"]
  C --> D{"Prompt valid and account loaded?"}
  D -- "No text / too long" --> E["Validation message"]
  D -- "Signed out" --> F["Inline signup/login dialog"]
  F --> G{"Auth succeeds?"}
  G -- "No" --> F
  G -- "Yes" --> H["Resume generation with original prompt"]
  D -- "Signed in" --> H
  H --> I["Pending generation card; scroll to results"]
  I --> J{"Job status"}
  J -- "Pending" --> K["Poll every 4 seconds; max 180 attempts"]
  K --> J
  J -- "Complete" --> L["Inline video player + prompt; saved to library"]
  J -- "Failed / timeout" --> M["Failure card; dismiss or retry with another prompt"]
```

### Architecture explorer

1. Start on `/architecture`, initial Traditional EVM architecture is selected.
2. Choose one of three architecture tabs; each retains its own simulation state.
3. Pause/resume, replay, set speed, zoom, fit/reset view, or select a lifecycle stage.
4. Select node/link in stage or component list; inspector shows technical details; close/empty-stage action clears selection.
5. Read overview/security/limitations and comparison table. Reduced motion disables animated playback.

### Tutorials and articles

1. `/tutorials` shows all published tutorials.
2. Choose All or editor category tab; grid and video count filter immediately.
3. Open card to view article; optional YouTube preview starts on user action; Back to Tutorials returns to index.
4. Alias slugs permanently redirect to canonical tutorial URL.

### Shared media

1. Open a shared `/media/[token]` link.
2. Loading state fetches public media; 404/private/network errors offer retry and/or sign-in direction.
3. On success, view media and optional metadata/prompt/transcript.
4. Copy prompt/share link, download file, open original, follow a reference image, or open in ArtCraft.
5. Unsupported preview or failed media load offers original file / web app route. External fetch/API access is required.

### Pricing

1. Choose monthly or yearly cadence; prices/features update.
2. Select a plan; UI sends signup checkout if signed out, subscription checkout if signed in without paid plan, or plan switch if paid.
3. API error is shown inline; success navigates to returned checkout/portal URL.
4. Existing paid user can manage plan; credit pack CTA opens modal and one-time checkout.

## 13. Interaction Design

### Navigation and global actions

- Active nav based on pathname equality or child-prefix; child pages activate their parent dropdown.
- Desktop dropdowns use Radix Navigation Menu; mobile panel is a local React boolean. Hamburger reports `aria-expanded` and controls panel.
- Theme toggle reads saved `artcraft-theme` before hydration through inline head script; if no explicit choice, system preference is used. Toggle stores selection and animates color custom properties for 400ms (class cleanup at 450ms).
- Global scrolling uses Lenis (`lerp: .12`) plus GSAP ScrollTrigger only for users without reduced-motion. Route changes reset to top except history traversal and hash targets.
- `RevealManager` reveals from opacity 0 / y 28 / blur 8px to visible; section rules/ticks animate on entry. SSR/no-JS remains fully visible.

### Button and control states

- Buttons: primary inverted fill; secondary outline/invert hover; action subtle raised surface; destructive danger fill; ghost minimal. Loading shows spinner and disables native buttons; linked buttons are styled pointer-disabled but remain anchors in source.
- Text inputs: raised surface, line border, sharper hover, ink focus, disabled opacity; errors use danger border and mono message.
- Select: open listbox, selected check, active option inversion, keyboard support and outside-pointer close.
- Switch/checkbox: checked inversion, focus ring, disabled opacity; switch announces checked state.
- Tabs: sliding selected indicator; disabled tooltip option. Tutorial tabs filter live; architecture tabs swap diagrams; pricing tabs update billing cadence.
- Copy: copied/failed states are inline; common feedback lifetime is 1.5s.
- Tooltip: delayed (default 300ms) on pointer/focus; four position variants.
- Modal: portal, dim backdrop, scale/translate/opacity entrance (200ms), body scroll lock; Escape and outside click enabled by default; configurable close button.
- FAQ accordion: native `<details>/<summary>`; keyboard/native behavior and no custom JS state.
- Video embeds: native video controls or external iframe; lightweight YouTube click-to-load. Some decorative demos autoplay muted/loop.
- Architecture stage: node/link hover/selection, speed, lifecycle step, pause/resume, replay and camera controls.
- Download menus: OS/architecture recommendation post-hydration; Linux format menu closes on outside click/Escape and defaults Flatpak when available.
- Beta form: submit validation/loading/success/error.
- H3 promptbox: character counter, sample prompt fill, settings, loading, pending/complete/failed/timed-out cards; prompt submits on button or Cmd/Ctrl+Enter.
- Media: preview loading/error, audio play/pause/seek/volume/mute, media download progress/error, copy/share feedback.
- There are no general search/filter/sort controls observed beyond tutorial category filtering and OS download choice.

### Transition and animation values

- Theme token fade `.4s ease`.
- Button/input hover transition `150ms`.
- Inverted blocks `120ms linear`.
- Modal `200ms`.
- Marquee `36s linear infinite`, globally reduced to effectively disabled for reduced-motion.
- Ruler digits `280ms cubic-bezier(.2,.9,.2,1)`.
- Reveals use GSAP `.9s power3.out`; structural rule `.7s power2.out`; stagger/tick timings in `RevealManager`.
- Hero galaxy and intro have additional runtime/tuner-controlled movement; exact values live in tuner sources.

## 14. Responsive Design

### Desktop

- At 1024px and up, full desktop nav and optional scroll ruler; fine-pointer/no-reduced-motion required for animated ruler.
- Rail width caps at 1280px with centered content; large marketing headings up to 7xl; grids can reach 4 columns.
- Architecture inspector docks beside stage; media details take 340px right column.
- Hero WebGL viewport comparator only on fine pointer >=768px and motion allowed.

### Laptop/tablet

- `md` (768px): nav pricing/right controls appear; common grids change to 2 or 3 columns; page padding increases to 40px.
- `lg` (1024px): desktop nav replaces hamburger; many feature grids reach 3 columns; architecture inspector row becomes side-by-side; architecture stage height 620px.
- The nav uses different cutovers: the primary nav still shows mobile hamburger through `<lg`, while right controls begin at `md`.
- Interactive diagrams remain scrollable/zoomable; comparison table keeps minimum width 680px and horizontal scroll.

### Mobile

- Hamburger menu and theme control; full-height-bounded scrollable menu panel (`max-h: calc(100svh - 3rem)`).
- Most grids collapse to one column; creator grid begins two columns; app download CTA stack becomes full-width below `sm`.
- Eyebrow annotations hide below `sm`; buttons like Fit/Reset labels hide below `sm` while icon controls remain.
- Full-bleed home hero uses `100svh - 48px`; app icon galaxy composition adds vertical padding on mobile.
- Scroll ruler is omitted entirely on small/coarse-pointer/mobile UA; native scrollbar remains.
- Hero WebGL/3D viewport comparator degrades to plain video on small/coarse/reduced-motion/no-WebGL devices.
- Image/video media uses `max-height: 80svh`; 3D preview remains client-only.
- Some wide tables (architecture comparison) and code samples intentionally horizontally scroll.

**Responsive edge cases:** source defines utility-driven responsive behavior but not a bespoke breakpoint token map; actual wrap/clipping behavior at intermediate widths is not runtime-verified here.

## 15. Accessibility

### Implemented

- Root document uses `lang="en"`; main region has `id="main"`; nav is `<nav>`, page sections use headings and semantic sections/articles/lists/footer.
- Navigation exposes `aria-current="page"` for active internal links; hamburger has expanded/controls semantics and screen-reader label; external Discord gets aria-label.
- Buttons have semantic labels where icon-only; theme toggle announces destination theme; icons are often marked `aria-hidden`.
- Inputs use explicit labels; checkbox labels are wrapped; switch uses `role="switch"` / `aria-checked`; selects use listbox/option semantics and keyboard actions.
- Modal uses `role="dialog"`, `aria-modal`, labelled title or accessible title; supports Escape/outside close and locks body scroll.
- Errors/statuses use `role="alert"`, `role="status"`, `aria-live`; media loading has status; audio sliders expose value text.
- Architecture explorer implements tablist/tab/tabpanel relationships, arrow-key tab movement, accessible play/speed/zoom/stage labels and live zoom percentage.
- Tutorial/image content often has descriptive alt text; decorative images use empty alt or `aria-hidden`.
- Reduced-motion preference disables Lenis, reveal/scroll motion, global CSS animations/transitions, and hero WebGL comparator; static content remains rendered.
- Native `<details>` supports FAQ expansion without JavaScript.

### Gaps / unverified

- `Modal` has no visible focus trap or explicit focus restoration in its source; `autoFocus` is used by auth fields, but a full modal keyboard-management audit is still needed.
- `Input` renders error text but does not itself assign `aria-invalid` or connect the message with `aria-describedby`; page-level associations vary.
- `Tooltip` does not connect the trigger to its tooltip with `aria-describedby`; focus show/hide exists but screen-reader announcement linkage is unclear.
- Custom `Select` maintains an active index, but no `aria-activedescendant` is present and option focus is not moved; test with screen readers.
- Auth password visibility controls use `tabIndex={-1}`, so keyboard users cannot operate that toggle.
- Contrast ratios have not been comprehensively measured. Some small white-on-blue accent labels exist although `globals.css` comments recommend `--accent-ink` for small text.
- No accessibility audit with assistive technology or automated tooling was performed. WCAG conformance is **unknown**.

## 16. Asset Inventory

### Local assets

- `public/artcraft-icon.svg`: site/favicon brand mark.
- `public/images/`: 191 files total: 190 image-like files (`29 JPG`, `34 PNG`, `22 SVG`, `105 WebP`) plus one Markdown asset note. Subdirectories:
  - `apps/` (123 files): app icons, screenshot galleries, posters and OG images; app detail page consumes paths described by `src/lib/crafting-apps.ts`. Typical convention: `public/images/apps/<slug>/icon.webp`, `og.jpg`, shots, and demo poster.
  - `blog/` (15 files): article/news/tutorial imagery.
  - `creators/` (7 files): creator spotlights.
  - `services/` (22 files): provider/model marks such as `alibaba.svg`, `artcraft.svg`, `bytedance.svg`, `fal.svg`, `google.svg`, `kling.svg`.
  - `tutorial-thumbnails/` (3 files): `2D_Editor_Basics.jpg`, `3D_Editor_Basics.jpg`, `Turn_Images_Into_Objects.jpg`.
  - `video-thumbnails/` (5 PNG files): showcase/poster thumbnails.
- Key root images and verified dimensions:

| Asset | Dimensions | Use |
|---|---:|---|
| `public/images/og-image.png` | 1200×630 | Site/social fallback OG image |
| `public/images/artcraft-logo.png` | 600×105 | Branding/press surface |
| `public/images/3d-interface-preview.jpg` | 1920×945 | `/download` Studio screenshot |
| `public/images/2d-3d.png` | 875×525 | Product/press imagery |
| `public/images/try-free.png` | 414×330 | CTA/press promotional asset |
| `public/images/buy-credits.png` | 403×328 | Credits promotional asset |
| `public/images/try-download.png` | 389×316 | Download promotional asset |

- `public/videos/features/`: seven WebM product clips (`Background`, `Character-Pose`, `Editor`, `Make_3D`, `Mixed`, `Panel`, `WorldLabs_Demo_2`).
- `public/videos/minimax-h3/posters/`: six JPEG example video posters.
- `public/launcher-announcements.toml`: launcher announcements content.
- `public/_headers`: static deployment header rules.
- **No self-hosted font files** in `public/`; Google fonts are configured through `next/font/google`.
- **External media:** hero video/R2, 35 Seedance showcase MP4 URLs (`src/lib/landing-data.ts`), Vimeo campaign embeds, YouTube tutorials, Instagram creator content, and API/CDN-shared media. These are not part of the local asset count.
- Dimensions above were checked for the listed key files. Dimensions for every app image/video have not been extracted; source data contains image alt/caption and some documented aspect-ratio intent.

## 17. Frontend Architecture

- **Runtime/framework:** Next.js 16 App Router, React 19. Root layout is `src/app/layout.tsx`; page modules are under `src/app/**/page.tsx`; route handlers serve package artifacts and media metadata.
- **Rendering:** pages mostly server-render; client components isolate interactive UI and browser APIs. Dynamic app/article routes use `generateStaticParams`; content is read from Markdown at build/server time in `src/lib/content.ts`. `/media/[token]` fetches visitor-visible media in browser, avoiding private per-user media in server HTML.
- **Styling:** Tailwind CSS 4 imported in `src/app/globals.css`; design tokens/exception selectors in global CSS; two CSS modules (`freebsd/page.module.css`, `media/audio-player.module.css`). No CSS-in-JS or component framework is in the manifest.
- **Theme:** CSS variables and `[data-theme]`, system dark fallback, localStorage key `artcraft-theme`; prepaint script in root layout avoids initial theme flash.
- **Navigation:** Next App Router `<Link>` and `usePathname`; Radix Navigation Menu for desktop header dropdown.
- **State:** React local state/hooks for controls and UI; `zustand` is a dependency and used by tuner state (`src/lib/tuner.ts`); no app-wide Redux-like store shown for page content.
- **Motion/rendering:** Lenis + GSAP/ScrollTrigger; React Three Fiber, Three.js, Drei, Spark and postprocessing for interactive visuals; 3D media viewer is dynamically imported with SSR disabled.
- **Data/forms:** local arrays/types in `src/lib/`; Markdown parsing in `src/lib/markdown.ts`; account/API requests in `src/lib/api.ts`, `use-account.ts`; beta form posts a Google Form; H3 uses generation/job API; pricing checkout/portal uses API endpoints and web app redirects.
- **Icons:** `lucide-react` plus custom inline SVG icon modules and theme-tinted asset marks.
- **Dependencies relevant to UX:** `next`, `react`, `react-dom`, `tailwindcss`, `@tailwindcss/postcss`, `tailwind-merge`, `@radix-ui/react-navigation-menu`, `lucide-react`, `gsap`, `lenis`, `three`, `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`, `@sparkjsdev/spark`, `zustand`, `openpgp`, `fzstd`.
- **Build/deployment:** Next build; optional `NEXT_STATIC_EXPORT=1` output export; Cloudflare/Netlify-related config and worker scripts. `next.config.ts` configures static export, headers and legacy redirects. The `htmlLimitedBots` setting ensures metadata is in head for crawlers.
- **Configuration:** `next.config.ts`, `postcss.config.mjs`, `tsconfig.json`; alias `@/*` maps to `src/*`; no additional Tailwind screen config found.

## 18. UI/UX Quality Assessment

Severity reflects likely user impact from source evidence, not a formal usability study.

| Severity | Finding | Evidence / impact |
|---|---|---|
| **High** | Home hero content conflicts with ArtCraft site identity. | `src/app/page.tsx` labels the page as company home and follows with Crafting Apps/Studio content, but `Hero` in `src/components/landing/hero.tsx` says REVAULT and its CTA is “Read Documentation” / protocol language. A first-time visitor receives a mixed product narrative. |
| **Medium** | Shared launcher CTA has incorrect/inconsistent button copy. | Linux/launcher paths in `src/components/apps/app-downloads.tsx` display “Explore the Protocol”, while the component is used for ArtCraft Launcher/Crafting Apps downloads. This looks like campaign copy carried into a shared product download control. |
| **Medium** | Modal keyboard focus management is incomplete in source. | `ui/modal.tsx` provides dialog semantics, Escape, outside click, and scroll lock but no explicit focus trap or restore-to-trigger behavior. |
| **Medium** | Form error text may not be programmatically associated to fields. | `ui/input.tsx` renders `FieldError` without an error id/`aria-describedby`; `BetaForm` and auth forms rely on visual messages. |
| **Medium** | Password visibility toggle is removed from keyboard tab order. | `campaign/auth-gate-modal.tsx` sets `tabIndex={-1}` on the show/hide control. |
| **Low** | Tooltip relationship is not explicit. | `ui/tooltip.tsx` toggles `aria-hidden` and `role=tooltip`, but does not give the trigger `aria-describedby`. |
| **Low** | Accent contrast requires validation for small white text. | Global token comments distinguish accent surface from accent-ink, while some 10–11px labels are white on `--accent`. No contrast audit was run. |
| **Low** | Responsive comparison table requires horizontal scrolling. | Architecture table has `min-w-[680px]` inside overflow container; data remains available but mobile comparison is less immediately scannable. |
| **Low** | Several legacy/experimental modules and separate page vocabularies coexist. | `hero.OLD.tsx`, REVAULT panels and newer Crafting Apps/Studio work coexist; unused modules increase discovery cost and copy/style divergence. No refactor was performed. |

**No Critical issue was verified** in this source-only documentation pass. No issues were changed. Runtime, performance, cross-browser, analytics consent/privacy, and complete color-contrast testing were outside scope.

## 19. Known Gaps and Unknowns

- No screenshots or live browser rendering were inspected. The specification documents source-defined UI and should not be read as pixel-perfect viewport validation.
- Several page contents depend on API/account/session state, signing key availability, release catalogs, download feature flags, generated content, or deployment variables. Their exact production result can vary.
- The cross-linked web app at `app.getartcraft.com`, Stripe pages, Google Forms, Discord, Vimeo, YouTube, Instagram, and media CDN behavior are outside this source tree.
- Dynamic content publication flags can hide markdown files; the document lists files present, not necessarily every item visible in production.
- Public repo assets are inventoried by type and folder; not every file’s dimensions or exact component consumer was mapped.
- `src/app/page.OLD.tsx` and `src/components/landing/hero.OLD.tsx` are retained legacy sources, not assumed active.
- Current homepage’s REVAULT hero and ArtCraft content below it are treated as verified implementation, but whether this is temporary, intentional, or a release configuration issue is unknown.
- Package/repository route handlers are cataloged as non-visual service endpoints; their response details are not part of visual page documentation.
- Tests/config files exist, but no browser or test suite was run because this is documentation-only.

## 20. Source Reference Index

### Global shell / design system

- `src/app/layout.tsx` — fonts, metadata, theme prepaint, root shell, nav/footer/motion/tuner.
- `src/app/globals.css` — theme tokens, fonts, focus, reduced motion, labels, ticks, card colors, article styles, marquee.
- `src/components/site-nav.tsx` — navigation architecture and responsive behavior.
- `src/components/site-footer.tsx` — footer link hierarchy.
- `src/components/theme-toggle.tsx` — persisted theme behavior.
- `src/components/landing/section-shell.tsx` — section rail and sticky eyebrow.
- `src/components/page/page-header.tsx` — interior page / article patterns.
- `src/components/ui/` — all 13 shared UI primitives; `index.ts` export barrel.
- `DESIGN.md` — design intention and design philosophy (not authoritative for what is currently rendered).
- `TUNER.md`, `src/lib/tuner.ts`, `src/lib/intro.ts`, `src/components/landing/hero-galaxy-tunables.ts`, `src/components/ruler/ruler-tunables.ts` — tunable motion/layout values.

### Routes / page structures

- `src/app/page.tsx`, `src/app/studio/page.tsx`
- `src/app/apps/page.tsx`, `src/app/apps/[slug]/page.tsx`
- `src/app/architecture/page.tsx`
- `src/app/beta/page.tsx`, `src/app/creators/jboogxcreative/page.tsx`
- `src/app/download/page.tsx`, `src/app/pricing/page.tsx`
- `src/app/faq/page.tsx`, `src/app/faq/[slug]/page.tsx`
- `src/app/news/page.tsx`, `src/app/news/[slug]/page.tsx`
- `src/app/tutorials/page.tsx`, `src/app/tutorials/[slug]/page.tsx`
- `src/app/freebsd/page.tsx`, `src/app/linux/page.tsx`
- `src/app/media/[token]/page.tsx`
- `src/app/minimax-h3/page.tsx`, `src/app/seedance-2/page.tsx`, `src/app/seedance2-5/page.tsx`
- `src/app/press-kit/page.tsx`, `src/app/support/page.tsx`
- `src/app/sitemap.ts`, `src/app/robots.ts`, `next.config.ts` — discoverability, route redirects, endpoint headers.

### Data, content, assets, and app behavior

- `src/lib/links.ts` — site/webapp/CDN/social URLs.
- `src/lib/crafting-apps.ts`, `src/lib/crafting-app-releases.ts`, `src/lib/craft-launcher.ts` — app roster, release metadata and platform links.
- `src/lib/content.ts`, `src/content/faq/`, `src/content/news/`, `src/content/tutorials/` — markdown collections and slugs.
- `src/lib/landing-data.ts` — feature/video roster and scroll ruler section identifiers.
- `src/lib/pricing-data.ts`, `src/components/pricing/` — plans and pricing UX.
- `src/lib/api.ts`, `src/lib/use-account.ts`, `src/lib/use-platform.ts`, `src/lib/download-links.ts`, `src/lib/artcraft-studio.ts` — account/API/platform/download behavior.
- `src/lib/campaign-data.ts`, `src/components/campaign/` — campaign content and H3 prompt flow.
- `src/lib/architecture/architectures.ts`, `src/lib/architecture/types.ts`, `src/components/architecture/` — architecture diagrams and simulator.
- `src/lib/media.ts`, `src/lib/media-api.ts`, `src/lib/media-sharing.ts`, `src/components/media/` — public-media viewer.
- `public/images/`, `public/videos/`, `public/artcraft-icon.svg` — local brand, product, creator and demo resources.
- `src/app/apt/`, `src/app/arch/`, `src/app/rpm/`, `src/app/pkg/`, `src/app/oci-signatures/`, `src/app/freebsd-setup/`, `src/app/keys/` — package-related non-visual endpoints.
- `package.json`, `next.config.ts`, `postcss.config.mjs`, `tsconfig.json` — dependencies/build and frontend configuration.
