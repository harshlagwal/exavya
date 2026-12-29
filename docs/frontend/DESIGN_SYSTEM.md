# Frontend Design System — AI-Proctored Assessment Platform

**Visual Direction:** Modern Academic SaaS — calm, high-trust, light-first, with Facebook-blue primary action buttons.

## 1. Color Tokens (`src/styles/tokens.css`)

| Token | Value | Purpose |
|---|---|---|
| `--color-primary` | `#1877F2` | Facebook-blue primary button & brand accent |
| `--color-primary-hover` | `#166FE5` | Primary button hover (WCAG 2.2 AA contrast with bold/15px+ white text) |
| `--color-primary-active` | `#1464CC` | Primary button active/pressed |
| `--color-brand-900` | `#14233B` | Headings and high-contrast nav text |
| `--color-surface` | `#FFFFFF` | Cards, panels, and exam workspace |
| `--color-page` | `#F5F7FA` | Page background |
| `--color-border` | `#E2E7EF` | Card boundaries and dividers |
| `--color-text` | `#172235` | Primary body copy |
| `--color-muted` | `#5B6779` | Secondary labels (verified >= 4.5:1 on white) |
| `--color-success` | `#16794A` | Saved, submitted, completed states |
| `--color-warning` | `#9A5B00` | Attention and review states |
| `--color-danger` | `#B42318` | Errors and confirmed termination states |

## 2. Typography & Motion
- **Font:** `Inter`, system sans-serif fallback.
- **Timers & Question Numbers:** `font-variant-numeric: tabular-nums` to prevent layout jitter.
- **Reduced Motion:** Respect `prefers-reduced-motion: reduce`; no decorative animation on exam screens.
