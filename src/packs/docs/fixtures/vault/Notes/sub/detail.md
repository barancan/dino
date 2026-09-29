# Allowlist boundary detail

The docs adapter must never index a folder that was not explicitly
allowlisted. An empty or unconfigured allowlist indexes nothing, and any
configured folder that escapes the vault root — via `..` or a symlink — is
rejected outright.

## Why

The real corpus is a personal vault. It contains a credentials file.
