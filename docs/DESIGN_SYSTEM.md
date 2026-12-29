# Nuvia design system

Light, calm and colourful. White cards on a pale background, one pastel colour per health metric, and glass only on floating controls. Light is the default theme; dark is designed separately and must look just as finished.

All colours are tokens in `src/app/globals.css`. Components never contain hex values or Tailwind palette classes (`zinc-400`, `emerald-500`, `black/20` and so on).

## Surfaces

| Use | Class |
|---|---|
| Page | `bg-app` |
| Card | `<Card>` from `components/ui`, or `ios-card` (both have the border, 22px radius and soft shadow) |
| Row or tile inside a card | `bg-elevated` or `bg-surface border border-line/60`, `rounded-2xl` |
| Floating control (nav, toast, docked timer) | `glass` |
| Dimmed backdrop behind a sheet | `bg-black/40 backdrop-blur-sm` (the one place black is allowed, plus overlays on photos) |

Cards stay solid. Blur on scrolling content is slow on phones and makes numbers harder to read.

## Text

`text-fg` for values and titles, `text-fg-soft` for body copy, `text-muted` for labels, `text-subtle` for hints. Pastel fills are never used as text colours; each has an ink version that passes 4.5:1.

## Roles

| Role | Fill | Text |
|---|---|---|
| Primary action, selection | `bg-accent text-on-accent`, `bg-accent/20` | `text-green-ink` (the accent ink, which is blue) |
| Secondary, Nuvia AI | `bg-info`, `bg-info/20` | `text-blue-ink` (lavender ink) |
| Success, done, recovered | `bg-success`, `bg-success/20` | `text-activity-ink` |
| Warning | `bg-warn/25` | `text-orange-ink` |
| Error, delete | `bg-danger/20` | `text-red-ink` |

The names `green-ink` and `blue-ink` are historical. Go by role.

## Metrics

The same colour everywhere, including charts, dots, bars and tiles.

| Metric | Fill | Text |
|---|---|---|
| Calories | `bg-calories`, `var(--theme-calories)` | `text-calories-ink` |
| Protein | `bg-protein` | `text-protein-ink` |
| Carbs | `bg-carbs` | `text-carbs-ink` |
| Fat | `bg-fat` | `text-fat-ink` |
| Workouts, activity | `bg-activity` | `text-activity-ink` |
| Body weight, measurements | `bg-info` | `text-blue-ink` |

A metric tile is `rounded-2xl p-3` with a `bg-<metric>/15` tint, a small `bg-<metric>` dot beside the label, and the value in `text-fg`.

## Shape and type

- Cards `rounded-[var(--radius-card)]` (22px), controls `rounded-[var(--radius-control)]` (14px), pills `rounded-full`.
- Primary button: `h-12`, `bg-accent text-on-accent font-bold text-sm`. Secondary: `bg-elevated text-fg font-semibold`.
- Section titles are sentence case, `text-sm font-bold text-fg`. No tracked all-caps labels.
- Smallest text is 11px. Numbers use `tabular-nums`.
- Tap targets are at least 40px.

## Motion

Short and useful: 150 to 350ms, transform and opacity only, `active:scale-[0.98]` on buttons. Reduced motion is handled globally.
