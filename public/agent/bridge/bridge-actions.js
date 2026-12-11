// The reads FinPulse shares with other agent sites, through its action bridge.
// When another site's assistant runs the FinPulse network, the bridge loads this module
// in a hidden frame on this site's origin. The reads are the page's own actions with the
// same names and inputs, so the network's instructions fit both.
//
// Every read returns only what the public FinPulse dashboard already shows (scores,
// backtest, ledger, order-book previews and the public execution trail, without wallet
// addresses), so every site may call them. No write is shared: orders need the visitor's
// wallet on the FinPulse dashboard.
import { FinPulseReads } from "../finpulse-reads.js";

/**
 * Every site on the web may call these reads.
 */
const EVERY_SITE = ["*"];

/**
 * Register the shared reads.
 *
 * :param actions: The runtime registry facade with a register(definition) method.
 */
export function registerActions(actions) {
  for (const definition of FinPulseReads.definitions()) {
    actions.register({
      ...definition,
      availability: "bridge",
      callerOrigins: EVERY_SITE,
    });
  }
}
