# outside the vault root entirely

If a test ever sees this file's contents, the allowlist boundary has a hole:
this directory lives outside the vault root and should be unreachable even
via a symlink planted inside it.
