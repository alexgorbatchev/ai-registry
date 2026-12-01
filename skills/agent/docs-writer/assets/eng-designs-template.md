# Engineering Design Doc Template

Follow path, lifecycle, exactness, and ambiguity-sweep rules in [engineering design rules](../references/eng-designs.md).

## 1. Required sections

Use this structure unless a narrower doc is requested:

1. **Objective and non-goals**: what the feature changes and what is explicitly out of scope.
2. **Current codebase baseline**: verified current files, routes, schema, and behavior.
3. **Non-negotiable constraints**: product, data, migration, compatibility, and UX constraints.
4. **Exact architecture choice**: chosen top-level design and explicit rejection of the main wrong alternatives.
5. **Data model / schema**: exact SQL tables, columns, indexes, migration rules, and ownership.
6. **Types and contracts**: persisted shapes, message payloads, unions, and enums.
7. **Exact file plan**: every added and modified file with its responsibility.
8. **Runtime behavior**: state transitions, persistence timing, streaming behavior, and replay rules.
9. **Validation rules**: checks required before accepting output or state changes.
10. **Exact API surface**: request, response, and event-stream TypeScript types for every endpoint.
11. **Implementation order**: sequence minimizing integration risk.
12. **Testing plan**: server, frontend, and end-to-end coverage.
13. **Out-of-scope / rejection list**: behaviors implementations must reject during review.
14. **Definition of done**: objectively testable completion criteria, including an independent review pass via a review workflow or review subagent (e.g., `engdesign:review` or equivalent) resolved until a completely clean review is returned.

## 2. Endpoint and stream contracts

```ts
### `POST /api/example`

interface PostExampleRequest {
  field: string;
}

interface PostExampleResponse {
  result: string;
}

type ExampleStreamEvent =
  | { type: 'progress'; label: string }
  | { type: 'final'; payload: ExamplePayload }
  | { type: 'error'; message: string };
```

State explicitly when relevant: persistence timing, ordering guarantees, idempotency, delete semantics, reversibility of side effects, and immutability of historical snapshots.

## 3. State and entity types

```ts
type ViewState =
  | { kind: 'list' }
  | { kind: 'detail'; id: string }
  | { kind: 'draft' };

interface ExampleEntity {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}
```

When live overlays differ from historical snapshots, define the immutable historical payload, the overlay state, and the UI merge rule separately.

## 4. File plan

```md
### Add
- `server/routes/example.ts` — <responsibility>
- `server/routes/example/types.ts` — <responsibility>
- `dashboard/components/example/ExampleView.tsx` — <responsibility>

### Modify
- `server/index.ts` — <responsibility>
- `dashboard/App.tsx` — <responsibility>
```
