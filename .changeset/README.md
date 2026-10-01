# Changesets

Release notes live here as small markdown files, one per change, created with
`pnpm changeset`. `pnpm version-packages` folds them into version bumps and
CHANGELOGs. The three packages are `linked`, so they move together.

Publishing is a human's action, not a milestone's: `pnpm pack:dry` proves the
tarballs are right; `npm publish` is never run by a builder.
