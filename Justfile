# https://just.systems

@_default:
    just -u --list

# Install dependencies
@install:
    npm ci

# Build the plugin (typecheck + bundle)
@build:
    npm run build --silent

# Rebuild on change
@dev:
    npm run dev

# Type-check, lint, and check formatting
@lint: typecheck
    npm run lint
    npm run format:check

# Type-check all sources
@typecheck:
    npm run typecheck

# Bump patch version, commit, and tag
@release:
    git diff --quiet HEAD || (echo "error: working tree is dirty"; exit 1)
    npm version patch --message "Update version to %s"

# Format all sources and the Justfile
@fmt:
    npm run format
    just --fmt --unstable
