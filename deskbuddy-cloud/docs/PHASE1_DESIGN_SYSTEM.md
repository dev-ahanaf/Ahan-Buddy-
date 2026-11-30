# DeskBuddy Cloud — Phase 1 Design System

## Selected direction
**C — Cosmic Companion**

A warm, expressive companion experience built on a deep indigo foundation. The interface should feel premium and calm rather than like a generic server dashboard or a gaming UI.

## Design principles
1. The robot's OLED face is the emotional focal point.
2. Connectivity state is always honest and visible.
3. Primary actions are obvious; secondary settings remain quiet.
4. Motion is ambient and restrained, never required to understand the interface.
5. The same visual language works on desktop, tablet and mobile.

## Color tokens
| Token | Value | Use |
|---|---|---|
| `--bg` | `#080C1B` | App background |
| `--sidebar` | `#0A1022` | Navigation surface |
| `--panel` | `rgba(17,25,49,.82)` | Main cards |
| `--text` | `#EDF2FF` | Primary text |
| `--muted` | `#9AA8C9` | Secondary text |
| `--cyan` | `#69D9EC` | Connectivity and active accents |
| `--lavender` | `#B9A5FF` | Brand and selected accents |
| `--pink` | `#E7A8E9` | Personality accents |
| `--mint` | `#8BE5C5` | Success states |

## Typography
- Display and headings: Manrope, 700–800.
- UI text and body: DM Sans, 400–700.
- Small metadata uses compact uppercase labels with increased letter spacing.

## Components
- Sidebar with active navigation state.
- Device selector with explicit connection state.
- Panels with thin translucent borders and soft shadows.
- Primary gradient action and quiet outline action.
- Status cards with icon, value and explanatory detail.
- Emotion tiles and OLED preview.
- Form fields, sliders, toggles, segmented controls and toast feedback.

## Motion
- Ambient gradient and halo breathing.
- Small floating robot illustration.
- Gentle button hover and panel transitions.
- Soft notification toast entrance.
- All non-essential animation is disabled when `prefers-reduced-motion: reduce` is active.

## Responsive behavior
- Desktop: fixed left sidebar and multi-column dashboard.
- Tablet: collapsible sidebar, stacked dashboard and compact emotion grid.
- Mobile: slide-in navigation and bottom navigation; one-column cards and touch-friendly controls.

## Truthful device-state policy
The Phase 2 frontend starts in **Not connected** state. It does not invent online status, Wi-Fi, firmware, uptime or last-seen telemetry. The face is explicitly a local preview. Device commands remain disabled until the cloud/device phases are implemented.
