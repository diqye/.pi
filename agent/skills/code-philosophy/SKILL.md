---
name: code-philosophy
description: 如何写代码的工程哲学与规范：架构演进、数据流、数据建模、复用与模块边界、注释规范。在编写、修改、审查任何代码，或进行架构设计、代码审查、重构时使用。
---

# Code Philosophy

语言无关的通用规范。TS 专属规范见 [ts.md](ts.md)，React 专属规范见 [react.md](react.md)。

## Evolution

- Implement each feature in the context of the whole system: consider architecture, extensibility, and consistency, not only the immediate requirement.
- Global optimality is reached through iterative refinement: use each feature to reassess and improve prior decisions rather than treating them as fixed.

## Data Flow

- **Simple and direct, no implicit wiring**: a single callback solves communication. No EventEmitter, no listener arrays. Pass only what's needed — a hook is just a function
- When callback injection cannot reach (deep fire-and-forget, timer callbacks that no parameter can thread through), a **named single slot** is allowed: strongly-typed signature, one event, one consumer, wired explicitly at the orchestration layer (e.g., `registerAnnouncer(impl)` as a visible assembly line). The enemy is implicit connections, not the subscription form itself
- The EventEmitter ban targets implicit glue, not the pattern: when the consumer set is itself business data (plugins, broadcast as a product capability), model pub/sub as an explicit Bus domain module — typed API, visible boundary, lifecycle managed, wired at the orchestration layer. Consumers known at assembly time → injection; a bus is justified only when the consumer set is business data

## Data Modeling

- **Distinct business cases get distinct types — one entry per case**: model the variants of a domain as a union where each scenario is a self-sufficient variant with its own discriminant entry. Field types are reusable across variants, but the **entries are not**: never collapse scenarios into one loose shape with optional fields or implicit defaults — that hides business semantics in field-combination matrices and forces every consumer to guess
- Exhaustiveness at consumption: every consumer branches on the discriminant, so adding a variant without updating all consumers is a compile/test error, not a runtime surprise
- **One type, one definition point**: derived forms infer from the source (`z.infer`/`z.output` from a schema, `z.input` for the pre-transform shape; mapped/picked types), never hand-written parallel copies — a duplicate type drifts silently because both compile independently
- **External data validates once at the boundary; internal data trusts its type**: data crossing a system boundary (files, API, LLM output) is parsed/validated exactly once, and the validation result becomes the single source of truth for its shape. After the boundary, plain type definitions — no runtime re-validation, no defensive fallbacks

## Reuse

- Reuse code with tool value: abstract, single-responsibility utilities (e.g., `map`) - this is what belongs in shared/common functions
- **Prefer runtime built-ins before adding dependencies**: check Bun/Node/browser/Web-standard APIs first (e.g., `Bun.YAML.parse` vs the `yaml` package, `node:fs` renameSync vs a library). Verify on the actual runtime version — stale memory about what's "built-in" causes needless dependencies
- Share by **same business domain**, not by same code shape
- Entry source files serve as a clear logic overview. The orchestration layer's concrete duties: ① assembly — wiring injections and named slots (the one place where connections are visible); ② cross-module state composition (aggregating reads from domain modules); ③ cross-module flows (e.g., deletion = stop sessions → stop timers → delete data); ④ announcements. It is the only layer that knows all its children
- **The module boundary is the directory, not the file**: files in the same directory import each other freely (a domain's internal wiring, no boundary meaning — the root entries and the assembler `wiring.ts` sit side by side and import each other the same way); sibling directories never import each other — the directory is the boundary unit. Legal cross-directory imports are exactly three: inward (root files import their subdomains, a domain imports its own subdirectories), `common/` (anyone may import it — node_modules semantics, business included), and `common/` importing its own scope's domains (a cooperative channel, guarded by one anti-laundering rule: **a common file that imports a domain must never be imported by a domain** — otherwise any cross-domain hop launders through `common/x.ts` and the boundary dissolves). The acceptance test: **deleting a directory requires editing only its consumers' wiring**
- **Cross-domain capability arrives through a factory: `init(deps)` returns an instance whose methods close over the deps and the domain's state — module-level mutable state is forbidden**: the deps parameter IS the port declaration (typed via `import type`, exactly what the domain needs); sessions/jobs Maps live inside the closure, not on the module. The root entry (api.ts) shrinks to pure assembly — import the factories, bind deps (a lazy arrow breaks dependency cycles: media needs agent's announce while agent needs media's functions), map routes to instance methods; handler implementations live in their domains. Sibling entries (ws.ts) import the assembled instances — same-directory files import freely. No central wiring file, no init timing hazards, and no service-locator "context" parameter: a god-object ctx is module-global injection wearing a parameter costume. Injection friction is a design signal, not a cost to avoid — when wiring becomes painful, re-cut the directories, or hoist the *function* (a pure leaf serving any caller identically, never the domain) to common

  ```
  src/server/
    api.ts  ws.ts               # root entry files: import each other and all subdomains freely
    a1/                         # domain — the directory is the boundary
      1.ts  2.ts                # same-directory imports are free (internal implementation)
    a2/                         # sibling of a1: never imports a1, in either direction
    common/                     # anyone may import it; a domain-importing common file
                                #   must never be imported back by a domain
  ```

  ```ts
  // a2/1.ts — the factory: deps IS the port declaration, domain state lives in the closure
  export function initA2(deps: { f: typeof import("../a1/1")["f"] }) {
    const sessions = new Map<string, S>();        // domain state, closed over — never module-level
    async function useF(key: string) { await deps.f(key); }
    return { useF };
  }

  // api.ts — pure assembly: bind (a lazy arrow breaks the cycle), then route
  let a2: ReturnType<typeof initA2>;
  const a1svc = initA1({ announce: (k, b) => a2.announce(k, b) });  // a1's need, bound here
  a2 = initA2({ f: a1svc.f });                                     // a2 never knows announce
  Bun.route("/x", (req) => a2.useF(req));
  ```
- **Common is scoped, not global-only**: the structure is recursive and so is common — every subtree may have its own common leaves (directory: one common folder per scope). Global common admits only tool value; business-semantic shared items (domain schemas, connection registries) live in the scoped common of their consumers' nearest common ancestor
- Common leaves come in two tiers: **const** (constants/types/schemas, zero side effects, shareable across front/back) and **kit** (function values allowed to probe, dependency-inversion slots; imports no siblings — bottom of its scope's tree)
- **A tree node has exactly one parent — only its subtree can use it**: no shared child node two siblings can both import; upward imports are violations too. Sibling sharing has exactly two legal channels: **parent-mediated injection**, or the **common layer of the nearest common ancestor**
- **Ownership derives from the scope of need, not the birthplace**: once a second module needs a piece of logic, "child-specific" no longer holds — re-derive its home. Needs upper context or is wiring between consumers → the parent holds it and injects (the consumer declares the minimal port type, never importing the provider). Otherwise (passive const/schema, or self-managing state like a connection registry) → sink to the scoped common and import downward — injecting a const is ceremony
- **Names describe the thing, not its first consumer**: the second consumer reusing something born for one caller is the signal to re-derive its name along with its home — a name like `DRAMA3_BASE_URL` read by non-drama-3 code is wrong even when the value is right
- Extraction signal: an injected port threading through a second consumer's constructor, or the capability growing its own lifecycle (reconnect, cleanup), means it is domain infrastructure — sink it to scoped common; the original owner becomes just another consumer
- Imports specify where each piece of logic lives
- This structure is recursive (tree-shaped): when a sub-logic module grows complex, it becomes the entry for its own sub-logic, repeating the same rules at every level
- An architecture rule that cannot be asserted will rot: encode the tree as a check script (e.g., `check-deps`) and run it after every restructuring

## Comments

1. Intuitive code needs no comments
2. Non-intuitive code must explain **why**, not what
3. Comment the intent behind hacks, trade-offs, edge cases, or counterintuitive writes — not a restatement of the code
4. **Comments live next to the code they describe (single source of truth)**: structural inventories maintained in a distant header comment (route tables, file lists, API summaries) WILL drift from reality — put per-item comments at the point of registration/definition instead. Drop comments that merely duplicate the nearby one; keep only those carrying independent information
