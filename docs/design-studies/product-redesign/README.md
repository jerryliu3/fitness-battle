# Redesign study artifacts

These are review artifacts, not integrated product screens. The [audit and delivery decisions](../../reviews/product-redesign/README.md) control their interpretation.

- [Full composition studio](index.html): eight destinations and owner-feedback refinements.
- [Original seven-concept lab](reference-preview/index.html): built from the pinned Tandem PR 4 source in `reference-source/`. Generated output is collapsed by default in GitHub; expand it when needed.
- [Initial Crew-only visual](early-crew-prototypes/overtaek-shared-week.html): the first narrow exploration that prompted the broader audit.
- [Initial interactive Crew visual](early-crew-prototypes/overtaek-shared-week-interactive.html): the early interaction variant.
- [Initial standalone preview](early-crew-prototypes/standalone-preview.html): the original exported wrapper, including its sandboxed visualization.

The early prototypes are preserved unchanged for history. They are superseded by the full audit and later owner decisions; their style or data does not override the priority design system. Fonts and some original visualization icons use external CDNs.

From the repository root, serve with `python3 -m http.server 8766 --bind 127.0.0.1 --directory docs/design-studies/product-redesign`, then open `http://127.0.0.1:8766/`. Preview rebuild instructions and validation limits are in the audit.
