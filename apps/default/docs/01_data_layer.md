# 01 - Data layer (standalone)

This app no longer talks to a Taskade gateway. Data lives on this
workstation in the local Tri-Key engine.

## Storage

| Layer | Key / location |
|---|---|
| Seed bundle | `src/data/seed.json` |
| Primary store | IndexedDB `genesis:idb:<spaceId>` |
| Mirror / fallback | localStorage `genesis:local:db:<spaceId>` (only while <= 4 MB) |
| Media | `public/media/<filename>` |

First run hydrates the in-memory cache from IndexedDB, then localStorage, then
the seed bundle. Writes persist asynchronously and dispatch
`genesis-data-updated` on `window`.

## Project rows: `@/lib/genesis-data`

```ts
import {
  getNodes, createNode, updateNode, deleteNode,
  getFieldValue, getFieldNumber,
} from '@/lib/genesis-data';

const rows = await getNodes(PROJECT_ID);                       // GenesisNode[]
const status = getFieldValue(rows[0], 'Status', '/attributes/@sts9h');
const score = getFieldNumber(rows[0], 'Score') ?? 0;           // never NaN
const newId = await createNode(PROJECT_ID, { Name: 'Maria', Status: 'New' });
await updateNode(PROJECT_ID, newId, { Status: 'Contacted' });
await deleteNode(PROJECT_ID, newId);
```

`GenesisNode`: `{ id: string; fieldValues: Record<string, string>; parentId: string | null }`.

- `getNodes` returns ALL rows as one FLAT array - never filter by `parentId`.
- Every value is mirrored under `@fieldId`, `/attributes/@fieldId` and the
  field's display name. Reads fall back across all three.
- Writes are validated: empty ids and prototype-pollution keys are rejected.

## Automations: `@/lib/genesis-flows`

```ts
import { submitForm, runFlow } from '@/lib/genesis-flows';

await submitForm(FLOW_ID, { name: 'Maria', email: 'maria@acme.com' });
await runFlow(FLOW_ID, { orderId: '789' });
```

Flows execute locally via `@/lib/local-automations`: task create/update,
local workspace reads, AI prompts (local model with offline fallback), HTTP
actions through the egress guard, and a local email outbox. Unsupported
actions log a WARN and are skipped.

## Secrets: `GenesisClient.proxy()`

Import from `@taskade/genesis-client` - the Vite/TS alias points at
`src/lib/genesis-client-shim.ts`.

```ts
import { GenesisClient } from '@taskade/genesis-client';

const client = new GenesisClient({ spaceId: 'local' });
const res = await client.proxy({
  secretAlias: 'openai',
  url: 'https://api.openai.com/v1/chat/completions',
  method: 'POST',
  headers: { Authorization: 'Bearer {{secret}}' },
  body: { model: 'gpt-4o-mini', messages: [{ role: 'user', content: 'Hi' }] },
});
```

`{{secret}}` resolves from `VITE_SECRET_<ALIAS>` in `.env.local` or the local
Settings vault. Non-loopback hosts are blocked unless external egress is
enabled in Local Settings. Values are never logged.

## Per-user data

Standalone mode is single-tenant local operator access (`GenesisAuth` +
`useAuth` from `@/lib/genesis-auth`). Multi-profile switching can be enabled in
Settings; the active profile's id is written to `Owner ID` on new ledger rows.
