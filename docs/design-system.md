# Frontend Design System

> The visual rules for `web/src`. Read this before adding or changing a component, page or style.
> Tokens live in `web/src/index.css`; shared pieces in `web/src/components/` (and `ui/`); springs in `web/src/lib/motion.ts`.

## 1. Direction: quiet surfaces, loud status

No theme or metaphor. Cool neutral surfaces with a slight blue hue, one accent, four status colors and one more color, orange, that means production and nothing else.

1. **Lead the eye.** Each page has one 24px title, one accent button and one status line. Everything else is 13px in two weights, so contrast does the ranking.
2. **Status before chrome.** Health, environment and container state come first on every screen, as the same dot, word and position.
3. **Production is a place.** Orange diamond, a 2px orange rule over the window and an orange confirm. Orange is never used for status.
4. **Tables you can work in.** Rows have hover, selected, editing, pending and removed states.
5. **Motion is feedback.** Springs on things you move, crossfades on things that change. Only live and in-progress states loop.

The brand is the anchor icon (`lucide` `Anchor`) in the text color beside the 600-weight wordmark. The favicon puts the same anchor in white on the accent.

## 2. Rules

- **No emojis.** Icons come from `lucide-react` (`strokeWidth` 1.5 to 2) or an official brand mark.
- **Tone and hairlines over boxes.** Separate with surface steps and a 6% hairline (`--line`), not heavy outlines.
- **Type floor 12px.** Body 14px, UI 13px, captions 12px. Numbers and ids are mono with tabular figures.
- **Status is a dot plus a word** (`StatusBadge`, `StatusDot`). Never color alone. Red is only ever failure.
- **Accent blue** marks the one thing to do on a page and the current selection. It is never a status.
- **Toggles name the action they will perform** (Pause while streaming, Play when paused).
- **Use tokens, not hex.** `bg-surface-1`, `text-fg`, `text-zinc-400` (muted), `text-down`, `bg-prod`. The grey scale and status hues in `index.css` resolve to the tokens, so both themes work everywhere.

## 3. Color (dark default, `[data-theme="light"]` swaps all of it)

| Token | Dark | Light |
|---|---|---|
| canvas | `#0b0c10` | `#f7f8fa` |
| surface 1 / 2 / 3 | `#111318` / `#161920` / `#1c1f27` | `#ffffff` / `#f3f4f7` / `#eceef2` |
| text / muted / subtle | `#eceef3` / `#a0a6b3` / `#858b99` | `#14161c` / `#4f5563` / `#646a78` |
| accent | `#5e7bff` | `#3d5cf5` |
| healthy / degraded / down | `#3fcf8e` / `#e8c547` / `#f2555a` | `#1a9d63` / `#b38600` / `#d9363e` |
| production | `#ff8b3d` | `#e8691b` |

Healthy, degraded and down differ in lightness as well as hue, so they hold up in grayscale. Theme toggle: `useTheme` in `lib/theme.ts`, set before first paint in `main.tsx`.

## 4. Type

Inter for UI, JetBrains Mono for logs, ids and numbers (both self-hosted through `@fontsource-variable`).
Title 24/30 600 · Section 16/22 600 · Body 14/20 · UI 13/18 500 · Caption 12/16 · Mono figure 20-24 600.

## 5. Motion

Springs are `motion` values (`lib/motion.ts`). Only opacity and transform animate, except section height (`Collapse`). `MotionConfig reducedMotion="user"` plus a CSS media query turn everything into an instant swap, and nothing loops.

| Element | Curve | What moves |
|---|---|---|
| Page enter | spring 380/34 | opacity, y 8 to 0 |
| List stagger | spring 420/36 | same, +35ms per item, capped at 10 |
| App row to detail | layout spring 400/38 | app name and status dot (shared `layoutId`) |
| Tab, segmented, nav indicator | spring 520/40 | indicator x and width |
| Menu, palette | spring 600/36 | scale .96 to 1, fade |
| Dialog | spring 420/34 | backdrop fade, panel scale and y |
| Expand section | 300ms | grid rows 0fr to 1fr |
| Number change | 400ms ease-out | `AnimatedNumber` counts, tabular figures |
| Status change | crossfade 200ms | one ring pulse (`StatusDot`), then still |
| Live or running | 2.2s ring | only while live (`LiveDot`) |

## 6. Components

`Button` (default is the one accent action; `outline`, `secondary`, `ghost`, `destructive`, `prod`) · `Badge` (`prod` carries the diamond) · `Card` · `Table` · `Input` · `Segmented` · `Tabs` · `Collapse` · `AnimatedNumber` · `StatusBadge` / `StatusDot` / `LiveDot` · `ConfirmDialog` (`tone="prod"` turns the confirm orange; production still requires typing the environment name).

## 7. Quality gates

```
cd web && npm run typecheck && npm run lint && npm test
```

Check both themes, keyboard focus on every control, and that nothing moves under `prefers-reduced-motion`.
