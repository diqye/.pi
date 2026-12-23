---
name: code-philosophy
description: 如何写代码的工程哲学与规范：架构演进、数据流、数据建模、复用与模块边界、注释规范。在编写、修改、审查任何代码，或进行架构设计、代码审查、重构时使用。
---

# Code Philosophy

## Evolution

- **System first**: evaluate features against the whole system's architecture, extensibility, and consistency. Revisit prior decisions as requirements evolve.

## Data Flow

- **Explicit wiring**: prefer a single callback. Pass only what's needed. No EventEmitter or listener arrays for implicit communication.
- **Single slot**: when injection cannot reach (e.g. a deep fire-and-forget or timer callback), allow one named, strongly typed slot per event, one consumer, explicitly wired at assembly.
- **Business pub/sub**: when subscribers are business data (plugins, broadcasts), model an explicit Bus with a typed API, visible boundaries, and managed lifecycle. Known consumers → injection.

## Data Modeling

- **Distinct cases, distinct types**: use discriminated unions with self-contained variants. Never encode business cases through optional-field combinations or implicit defaults.
- **Exhaustiveness**: every consumer handles every variant. Adding a variant must cause compile-time or test failures until handled.
- **Single source of truth**: derive types from schemas or existing types (`z.infer`, `z.input`, indexed access, mapped types). Never maintain parallel definitions.
- **Validate at boundaries**: parse external data (files, APIs, LLM output) once. Internals trust validated types. No redundant validation or defensive fallbacks.

## Module Boundaries

- **Directory = module**: files within a directory import freely. Directories form a recursive tree. Each node has one parent.
- **Import direction**: import your own subtree or applicable `common/`. No upward or sibling-directory imports, including type-only imports. Never share a private child across branches.
- **Scoped common**: each subtree may own a `common/`. Business-specific shared logic belongs to the consumers' nearest common ancestor. Global common contains only general-purpose utilities.
- **Common exception**: a common file may import its scope's domains, but must then never be imported by any domain. No indirect cross-domain imports.
- **Deletion test**: deleting a directory requires changing only its consumers' wiring.
- **Enforcement**: encode boundaries in a dependency checker (`check-deps`). Run after every restructuring.

```text
src/server/
  api.ts  ws.ts       # entry points, same-directory imports
  a1/
    1.ts  2.ts        # internal imports unrestricted
  a2/                 # no direct imports from a1
  common/             # shared within server/
```

## Assembly & Dependencies

- **Entry points**: provide a clear overview. Own assembly, cross-module state composition, cross-module flows, and announcements. Only the parent knows all its children. Keep handlers in their domains.
- **Factory injection**: expose cross-domain capabilities through `init(deps)`. Return methods closing over dependencies and state. No module-level mutable business state. One-time assembly bindings are allowed.
- **Minimal ports**: consumers declare exactly what they need, never import providers. Use `import type` for shared types where applicable.
- **Explicit assembly**: wire dependencies at the parent entry. Use lazy callbacks for cycles. No central wiring file, service locator, god-object context, or initialization-order dependency.
- **Injection friction**: reconsider module boundaries or extract a pure shared function. Never hide dependencies to simplify wiring.

## Ownership & Reuse

- **Reuse by meaning**: share business logic within the same domain, not merely because code looks alike. General-purpose utilities must be abstract and single-purpose.
- **Built-ins first**: verify available runtime APIs on the actual version before adding dependencies.
- **Ownership follows need**: when a second consumer appears, reassess both location and name. Name the concept, not its first consumer.
- **Sibling sharing**: exactly two channels:
  - Requires upper context or connects consumers → parent owns and injects.
  - Passive data, schemas, pure functions, or self-managed infrastructure → nearest scoped `common/`.
- **Extraction signals**: a port threaded through a second consumer's constructor or a capability acquiring its own lifecycle (reconnect, cleanup) indicates shared infrastructure. Move it to scoped common; the original owner becomes a consumer.
- **Common leaves**:
  - `const`: constants, types, schemas. Zero side effects; shareable across frontend/backend.
  - `kit`: functions, probes, dependency-inversion slots. No sibling imports.

## Comments

- **Obvious code**: no comments.
- **Non-obvious code**: explain why, not what. Document intent behind hacks, trade-offs, edge cases, and counterintuitive writes.
- **Locality**: place comments beside the code they describe. No distant inventories of routes, files, or APIs. Keep only independently useful information.

## Additional Guidelines

- When using TypeScript, read [ts.md](ts.md).
- When using React, read [react.md](react.md).
- For dependency assembly examples, see [examples.md](examples.md).
