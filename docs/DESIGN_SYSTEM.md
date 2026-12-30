# Nuvia design system

White cards on a pale background, with one pastel colour per health metric. Colour belongs to data, actions and status; everything else is neutral. Light is the default theme, and dark is designed separately and must look just as finished.

All colours are tokens in `src/app/globals.css`. Components never contain hex values or Tailwind palette classes (`zinc-400`, `emerald-500`, `black/20` and so on).

## Surfaces

| Use | Class |
|---|---|
| Page | `bg-app` |
| Card | `<Card>` from `components/ui`, or `ios-card` (both have a 1px border and 16px radius, no shadow) |
| Rows inside a card | `divide-y divide-line` |
| Inputs, nested editors and lists inside a card | `bg-elevated`, `rounded-2xl` |
| Floating control (nav, toast, docked timer) | `floating` (opaque, border, small shadow) |
| Dimmed backdrop behind a sheet | `bg-black/40` (the one place black is allowed, plus overlays on photos) |

Every surface is opaque. Blur is slow on phones and makes numbers harder to read.

## Text

`text-fg` for values and titles, `text-fg-soft` for body copy, `text-muted` for labels, `text-subtle` for hints. Pastel fills are never used as text colours; each has an ink version that passes 4.5:1.

## Roles

| Role | Fill | Text |
|---|---|---|
| Primary action, selection | `bg-accent text-on-accent`, `bg-accent/20` | `text-green-ink` (the accent ink, which is blue) |
| Secondary | `bg-info`, `bg-info/20` | `text-blue-ink` (lavender ink) |
| Success, done, recovered | `bg-success`, `bg-success/20` | `text-activity-ink` |
| Warning | `bg-warn/25` | `text-orange-ink` |
| Error, delete | `bg-danger/20` | `text-red-ink` |

The names `green-ink` and `blue-ink` are historical. Go by role.

## Metrics

Each metric keeps its colour in charts, dots and bars.

| Metric | Fill | Text |
|---|---|---|
| Calories | `bg-calories`, `var(--theme-calories)` | `text-calories-ink` |
| Protein | `bg-protein` | `text-protein-ink` |
| Carbs | `bg-carbs` | `text-carbs-ink` |
| Fat | `bg-fat` | `text-fat-ink` |
| Workouts, activity | `bg-activity` | `text-activity-ink` |
| Body weight, measurements | `bg-info` | `text-blue-ink` |

Show a metric as a plain column: a small `bg-<metric>` dot beside the label, the value in `text-fg`, and a bar if there is a target. Don't put it in a tinted box.

## Shape and type

- Cards `rounded-[var(--radius-card)]` (16px), controls `rounded-[var(--radius-control)]` (12px). `rounded-full` is for filters and round icon buttons.
- Primary button: `h-12`, `bg-accent text-on-accent font-bold text-sm`. Secondary: `bg-elevated text-fg font-semibold`.
- Section titles are sentence case, `text-sm font-bold text-fg`. No small label above a page title.
- Smallest text is 11px. Numbers use `tabular-nums`.
- Tap targets are at least 40px.

## Leave out

- Gradients on buttons or icons, glows, background blobs, blur and glass.
- Sparkle icons for AI features.
- Pills around text that can't be tapped, such as "2 meals" or "Recovery day". Use plain text.
- Icons in coloured squares or circles. Use the bare icon in `text-muted`, or no icon.
- Copy that praises or lectures. Say what happened and what to do next.

## Motion

Short and useful: 150 to 350ms, transform and opacity only, `active:scale-[0.98]` on buttons. Reduced motion is handled globally.
