---

type: Policy
description: "Mandatory post-edit linting and verification steps before claiming a task is complete."
tags: [lint, post-edit, verification]
generated:
by: "antigravity/gemini"
at: "2026-12-14T08:27:29Z"
sources:

- id: pkg-scripts
  resource: /package.json
  title: "Package scripts defining lint:fix"

---

# Post-Edit Rules

Whenever any file in the repository is modified, run `bun lint:fix` (at least on the modified file(s)) and fix all reported issues before claiming the task is complete.[^pkg-scripts]

[^pkg-scripts]: `lint:fix` is defined in `package.json`.
