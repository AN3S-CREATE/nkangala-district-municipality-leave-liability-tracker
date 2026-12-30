/**
 * Genesis Flows SDK - local automation engine.
 *
 * @example
 * ```typescript
 * import { submitForm, runFlow } from '@/lib/genesis-flows';
 *
 * await submitForm(contactFormFlowId, { name, email, reason });
 * await runFlow(refundFlowId, { orderId, amount });
 * ```
 */
export { submitForm, runFlow } from './client';
export type { FlowRunResult } from './client';
