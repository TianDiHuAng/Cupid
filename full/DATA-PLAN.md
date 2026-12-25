# Data Plan

No external data sources: the artifact is populated by user input and its own actions.

Character portraits are build-time generated illustration assets. Current set
(2026-12-24, replacing a too-realistic set at the user's request): flat
cel-shaded 2D anime bust portraits in Japanese dating-sim visual-novel style —
clean lineart, big anime eyes, simplified nose/lips, hair as solid color
blocks, explicitly not photorealistic or 3D. Generated as four contact sheets
on a flat teal background, then gutter-split, cropped and chroma-keyed to
transparency: 17 young women + 19 young men + 4 mature women + 4 mature men (f11 is a male portrait, moved from the female pool to the male pool on 2026-12-25 with one-time legacy-save index remapping)
under `client/src/assets/portraits/`; raw sheets and a backup of the previous
realistic finals are kept in `portraits-raw-anime/` at the artifact root for
provenance and are not bundled. The earlier realistic set's raw sheets remain
in `portraits-raw/`.
