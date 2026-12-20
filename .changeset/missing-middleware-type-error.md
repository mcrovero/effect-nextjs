---
"@mcrovero/effect-nextjs": patch
---

Report a descriptive type error naming the missing middleware when calling `Next.middleware(...)` without providing its `Layer` in `Next.make` or `Next.makeWithRuntime`, falling back to a generic message for non-literal or empty identifiers. Guard against `any` middleware identifiers so invalid string literal arguments remain rejected.
