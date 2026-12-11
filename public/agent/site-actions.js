// Registers FinPulse's operations with the agent runtime on the assistant page.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Every action is a read of the FinPulse server's public API (finpulse-reads.js). The
// assistant cannot place orders: trading stays on the dashboard, where the visitor
// signs with their own wallet.
import { FinPulseReads } from "./finpulse-reads.js";

/**
 * Register every read with the runtime.
 *
 * :param actions: The runtime registry facade with a register(definition) method.
 */
export function registerActions(actions) {
  for (const definition of FinPulseReads.definitions()) {
    actions.register(definition);
  }
}
