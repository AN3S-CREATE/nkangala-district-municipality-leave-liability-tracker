/**
 * Genesis Flows SDK (local runtime).
 *
 * `submitForm` / `runFlow` execute the exported automation definitions on this
 * workstation through `@/lib/local-automations`. No network call is made.
 */
export { submitForm, runFlow } from '../local-automations';
export type { FlowRunResult } from '../local-automations';
