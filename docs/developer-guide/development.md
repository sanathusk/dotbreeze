# Local Development, Debugging & Testing Guide

## Prerequisites

- [Bun](https://bun.sh/) (tested with `v1.4.4`)
- Git

## Setup

```bash
git clone git@github.com:sanathusk/dotbreeze.git
cd dotbreeze
bun install
```

## Running Locally

Run the CLI directly with Bun:

```bash
bun run index.ts --help
bun run index.ts --version
```

To test the `dotbreeze` binary name globally on your machine:

```bash
bun link
dotbreeze --help
```

## Typechecking

```bash
bun run typescript_typecheck
```

## Testing

Run the full test suite (`tests/`):

```bash
bun test
```

Run a single test file or watch for changes:

```bash
bun test tests/cli.test.ts
bun test --watch
```

## Debugging

Start Bun with the inspector enabled to attach a debugger (VS Code or `debug.bun.sh`):

```bash
bun --inspect index.ts --help
# Or pause on the first line before execution:
bun --inspect-brk index.ts --help
```
