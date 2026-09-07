---
name: DreamBees
description: Living Room, Luminous Hive, and Split Arena with the Witness.
colors:
  rust: "#b74632"
  rust-hover: "#b73826"
  paper: "#f4f0e6"
  cream: "#fbf8f0"
  sage: "#e7e9dd"
  field: "#fffdf7"
  forest: "#203b32"
  body-ink: "#273c34"
  muted-ink: "#59685b"
  paper-line: "#cecebd"
  hive-ground: "#0d1825"
  arena-ground: "#101b24"
  game-ink: "#f3ede2"
  game-muted: "#bed0d4"
  mint: "#c6e2dc"
  mint-ink: "#132d34"
  arena-action: "#d3e3c6"
  coral: "#f09b82"
  lavender: "#adaafb"
  honey: "#efc594"
typography:
  display:
    fontFamily: "DreamEditorial, Georgia, serif"
    fontSize: "clamp(46px, 5.5vw, 76px)"
    fontWeight: 400
    lineHeight: 1.03
    letterSpacing: "-0.04em"
  game-display:
    fontFamily: "Outfit, sans-serif"
    fontSize: "clamp(40px, 5.3vw, 78px)"
    fontWeight: 500
    lineHeight: 0.98
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "DreamEditorial, Georgia, serif"
    fontSize: "30px"
    fontWeight: 500
    lineHeight: 1.05
  body:
    fontFamily: "DreamSpace, system-ui, sans-serif"
    fontSize: "15px"
    lineHeight: 1.6
  game-body:
    fontFamily: "Inter, sans-serif"
    lineHeight: 1.6
  label:
    fontFamily: "DreamSpace, sans-serif"
    fontSize: "13px"
    fontWeight: 500
rounded:
  artwork: "2px"
  room-control: "3px"
  game-control: "5px"
  dialog: "9px"
spacing:
  compact: "12px"
  control: "16px"
  inset: "20px"
  section: "28px"
components:
  room-primary:
    backgroundColor: "{colors.rust}"
    textColor: "#fffaf0"
    rounded: "{rounded.room-control}"
    padding: "13px 19px"
  game-primary:
    backgroundColor: "{colors.mint}"
    textColor: "{colors.mint-ink}"
    rounded: "{rounded.game-control}"
    padding: "16px 23px"
  room-input:
    backgroundColor: "{colors.field}"
    textColor: "{colors.body-ink}"
    rounded: "{rounded.room-control}"
---

# Design System: DreamBees

## Overview

**Creative North Star: "Living Room, Luminous Hive, Split Arena"**

DreamBees has three approved, connected visual directions. Living Room gives creation and conversation a warm paper ground, forest typography and rust actions. Luminous Hive places authored visions, a porcelain-winged host and a four-cell HoneyComb in a dark atmospheric space. Split Arena puts two competitors on equal visual footing, with coral and lavender identifying sides and the Witness presenting official results.

The shared navigation changes ground when entering a game; each experience retains its own materials and hierarchy. The former cobalt navigation rail and Design Wonderland are superseded, not alternate current authorities. This document records the built frontend from `living-room.css`, `play.css` and their components; it does not certify backend availability or comp fidelity.

**Key Characteristics:**

- Warm editorial creation surfaces and dark immersive game surfaces.
- Large serif expression, geometric game headlines and compact readable controls.
- Artwork leads; navigation, metadata and receipts stay subordinate.
- Visible state labels, keyboard focus and separate inspection actions.

## Colors

The frontmatter records observed primitives; roles are scoped to their experience.

### Primary

Rust owns Living Room actions and current-tab underlines; forest owns its heading and identity voice. Mint owns Hive actions. Arena actions use pale green, with coral and lavender assigned to the opposing competitors.

### Secondary

Honey marks the Honey balance independently of Credits. Game currency icons, labels and amounts remain separate; their colors do not imply conversion or settlement.

### Neutral

Paper is the room canvas, cream a supporting surface, sage a participation or creation field, and near-white the editable field. Forest, body ink and muted ink establish text hierarchy; a fine paper line separates content. Hive and Arena use their own navy grounds, warm pale text and cool muted supporting text. The immersive navigation has its own near-black ground.

**The Ground Boundary Rule.** Keep room tokens within Living Room and game tokens within immersive experiences; do not flatten all three into one theme.

## Typography

Living Room uses locally served DreamEditorial for display and artwork captions and DreamSpace for body and controls. Games use Outfit display and Inter body, with DreamEditorial for expressive emphasis and secondary headings and DreamSpace for controls and numerals. Font assets and licenses live in `public/fonts`; the existing Outfit/Inter stacks are defined by the application.

The room display grows fluidly to the frontmatter maximum and becomes 49px on mobile. Room section headings are generally 27–35px; artwork captions are 20–23px. Game headings vary with the scene; the frontmatter describes the shared base rather than every scene override. Actual `em` elements receive italic styling. Game prose is limited to 65ch; game controls are generally 13px. Amounts and competitive scores retain readable numeric alignment.

## Layout

Living Room uses a horizontal navigation header and compact account strip, with a centered workspace capped at 1600px and fluid horizontal padding. The room toolbar combines tabs and membership. On desktop, a gallery and contextual conversation column share the page. When at least three artworks exist, the left artwork spans two rows and two discoveries stack at right; the composer follows the art. Empty or shorter collections render their real available state.

At 1100px, navigation and context tighten. At 760px and below, navigation scrolls horizontally, the workspace uses 20px side padding, actions wrap, the first artwork spans the gallery, and conversation moves below the main content. Room membership stacks under tabs. The account strip contains account tools rather than a decorative eyebrow.

Games use a compact HUD followed by scene-specific composition. Opponent images remain side by side on mobile, with independent inspection controls. Hive's visual style catalog uses four columns on desktop and one contained card per row on mobile. The desktop finale uses a grid with host, central HoneyComb and reward/actions; from 651–999px the actions move to a full-width row. Mobile uses a dedicated spatial arrangement and a smaller gate host clear of the title. Game mobile rules switch at 650px; room mobile rules switch at 760px.

## Elevation & Depth

Living Room is primarily flat, using paper, sage, fine dividers and open captions. Games use authored imagery, soft dark image shadows and atmospheric radial light to give scenes depth. Native dialogs have a dark blurred backdrop and ambient shadow. The honeycomb is a rotated, clipped collection object rather than a generic card grid.

Motion is event-specific: room image inspection hover scales gently over 240ms; game actions respond over 160ms. Received art, acknowledged choices, assembly, leader changes and official results each have bounded transitions. Number interpolation presents authoritative targets. Reduced-motion rules remove spatial animation, pulses and interpolation while preserving information and actions.

**The Receipt Before Celebration Rule.** Animation may present an acknowledged event; it must not invent a choice, payment, winner or settled reward.

## Shapes

Room artwork has nearly square corners; room controls have a small radius. Game buttons are slightly softer and dialogs more rounded. Hive portals and clipped hexagonal cells are signature scene forms, not a global container style. The Witness is an inline geometric aperture figure. Repeated icons remain labeled or have accessible names.

## Components

### Buttons

Room primary buttons pair rust with warm-white text; secondary controls inherit the light surface and fine border. Game buttons use mint or arena green, with side-colored voting actions and separate quiet inspection controls. Disabled states reduce emphasis and prevent repeat commands. Game keyboard focus is a three-pixel warm outline with a five-pixel offset; room focus inherits the scoped brand outline.

### Inputs / Fields

Room forms use a near-white fill, visible label, fine border and small corners. The sage composer has a forest top rule and a persistent prompt; generation receipts retain explicit running, unknown, failed or completed state. Missing artwork receives an explicit unavailable treatment.

### Navigation

The horizontal brand-and-links header persists across destinations. Current destinations use `aria-current` and an underline; small screens retain horizontally scrollable links. Game routes darken the header and hide the room account strip, replacing it with the game HUD.

### Cards / Containers

Artwork captions remain outside the image. Sage supports creator setup and participation. Style choices clip their artwork and contain wrapping labels. Notices expose recovery rather than substituting demo content. Native inspection dialogs show the full image with an explicit close action and do not submit a choice or vote.

### HoneyComb and Arena

Four cells represent four acknowledged selections, not a ranking. The host accompanies entry and resolution. In Arena, the competitive bar and visible totals share the same authoritative data; the Witness announces the result without determining it. Side color, voting state and winner labels reinforce each other.

## Do's and Don'ts

### Do:

- Do retain the three approved visual directions and their scoped grounds.
- Do let real artwork lead and keep inspection separate from selection.
- Do preserve simultaneous opponents, visible focus and reduced-motion behavior.
- Do distinguish pending receipts from settled balances and outcomes.

### Don't:

- Don't restore the superseded cobalt rail or build Design Wonderland.
- Don't treat local preview content as production account or game state.
- Don't turn the Hive host or Witness into financial or game-state authority.
