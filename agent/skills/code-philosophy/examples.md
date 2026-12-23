# TypeScript assembly

Each consumer declares its own port. Only the parent imports both domains.

```ts
// a1/index.ts
export function initA1(deps: { announce: (key: string) => void }) {
  async function save(key: string) {
    // Persist the change before announcing it.
    deps.announce(key);
  }
  return { save };
}

// a2/index.ts
export function initA2(deps: { save: (key: string) => Promise<void> }) {
  const saved = new Set<string>();
  function announce(key: string) {
    saved.add(key);
  }
  return { announce, save: deps.save, isSaved: (key: string) => saved.has(key) };
}

// api.ts
import { initA1 } from "./a1";
import { initA2 } from "./a2";

// The callback runs on save, never during construction.
let a2: ReturnType<typeof initA2>;
const a1 = initA1({ announce: key => a2.announce(key) });
a2 = initA2({ save: a1.save });
```
