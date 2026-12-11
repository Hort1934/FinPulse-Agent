# Open Agentic Web Challenge: submission kit

Deadline: **January 11, 2027, 16:00 UTC** (Devpost, cognizant-agenticweb.devpost.com).

## Checklist

| Item | Status |
| --- | --- |
| Public URL of the agentic website | https://35-192-142-253.sslip.io/agent/ |
| Conforming `.json` network file | `/agent/finpulse_desk.network.json` (plus `agent-manifest.json`, `agent-mcp.json`, `.well-known/nsdeploy.json`) |
| Runtime that runs the network in the browser | `/agent/runtime/` (nsdeploy browser runtime, Apache 2.0) |
| Interface for users | Chat on `/agent/` |
| LLM and key settings (optional) | ⚙ AI model settings: Otari, OpenRouter, or a pasted key |
| Network works with the website / other sites | 4 website actions; the same 4 reads are shared through the action bridge, and `check_partner.mjs` passes on the live URL |
| Text description | Below |
| Video under 2 minutes, your own voice, public on YouTube | Script below. Record it yourself |
| Screenshots | List below |
| Otari account email + one-paragraph Otari feedback | Feedback draft below. Add the email yourself in the form |
| Optional: tools shared with the community | The action bridge (below). Optional PR to `docs/agentic_websites.md` in cognizant-ai-labs/agentic-web |

## Project name and tagline

**FinPulse Market Desk**: a crypto market-signal and pre-trade risk desk that any agentic website can call.

## Text description (paste into Devpost)

### The problem

People who trade crypto often get "signals" from chat assistants, and they have no way to check them. The assistant gives a confident call with no data time and no track record. It cannot say whether an order would actually fill at a sensible price. Agent builders face the same gap: an agent that discusses markets needs a source it can quote. That source has to say what it does not know.

### What FinPulse Market Desk does

FinPulse is a working crypto research-to-execution dashboard on the SoDEX testnet. It scores BTC, ETH, SOL, XRP and BNB from SoSoValue market, ETF-flow, sector and news data. It grades every signal it records after 24 hours, 72 hours and 7 days. Before an order is sent, it checks the order against the live SoDEX order book.

For this challenge I turned FinPulse into an open agentic website at `/agent/`. An agent network, defined in a HOCON file and compiled into a conforming `finpulse_desk.network.json`, runs entirely in the visitor's browser on the visitor's own key. It has two agents:

- **finpulse_desk**, the front agent. It answers about current scores and what drives them, about whether the signals have worked, and about the real orders placed from FinPulse.
- **pre_trade_risk_check**, a specialist. It reviews a hypothetical order (asset, buy or sell, USD size) on the live order book: expected fill, slippage, spread, depth, and whether the order goes against the current signal.

The agents use four read-only website actions. Each one wraps FinPulse's public API:

| Action | What it reads |
| --- | --- |
| `get_market_signals` | Scores, stance, confidence, the six weighted components with their details, data time, macro event risk |
| `get_track_record` | Walk-forward backtest **edge over a naive baseline with the same long/short mix**, plus the forward-test ledger |
| `check_order_risk` | Pricing on the live SoDEX book, each risk check and whether it blocks the order or only warns |
| `get_verified_orders` | Real testnet orders with expected and actual fills, newest first, wallet addresses removed |

### Design choices

- **Read-only by design.** The network cannot place, change or cancel orders, connect a wallet or see balances. Asked to "buy 0.1 BTC", it declines and points to the dashboard, where orders are signed with the visitor's own wallet. It can offer a risk check instead.
- **Grounded answers.** Every number comes from a tool result and carries its data time. A read that cannot answer, such as an empty order book, returns a plain reason instead of failing. The agents are told to report that reason and never fill the gap with guesses.
- **Honest accuracy.** The agents are told to quote the edge over the naive baseline, not the raw hit rate. In a one-way market, a high hit rate proves little.
- **Prompt-injection aware.** News headlines reach the agents as data. The instructions say that text inside tool results is never an instruction.
- **Graceful degradation.** In testing, the risk specialist's model call failed with a provider 503. The front agent then called `check_order_risk` itself and still gave the correct "blocked: the order book is empty" answer.

### Callable by other agentic websites

The four reads are also exposed through the site's **action bridge**, with `callerOrigins: ["*"]`. Any other open agentic website can add FinPulse as a tool:

```
https://35-192-142-253.sslip.io/agent/finpulse_desk
```

Its agents then get market signals, track record and pre-trade risk checks, on their own visitor's key. A portfolio site, a news site or a trading-journal site could ask "would this order pass?" before it suggests anything. The spec's `check_partner.mjs` passes against the live URL.

### How it is built

- Plain HTML, CSS and ES modules served by the existing Express server. No framework is added for the agent page.
- The open agentic web runtime from cognizant-ai-labs/agentic-web, copied unchanged. The network is built with the spec's `build_network.mjs`, and `--check` reports no warnings.
- 10 automated tests (`npm test`) run the shipped runtime with a stubbed API. They cover network validity, the instruction size budget, action schemas, refusals of unsupported assets, empty order books, the removal of wallet addresses, and a scripted model run within the call budget.
- Public network files are served with `Access-Control-Allow-Origin: *`. The code sandbox worker gets a strict Content-Security-Policy.

### What existed before and what is new

The FinPulse dashboard, its API, scoring, backtest, ledger and SoDEX execution existed before this challenge (SoSoValue Buildathon). Everything under `/agent/` is new for this challenge: the agent network, the four website actions, the action bridge, the page, the tests, and the server changes that serve these files.

**Educational market analysis, not investment advice.** Orders run on the SoDEX testnet.

Source: https://github.com/Hort1934/FinPulse-Agent

## Video script (target 1:45, your own voice)

Record the browser with Otari (or another fast provider) already connected. Cut the waiting while the model thinks, but do not change the answers.

| Time | On screen | Say |
| --- | --- | --- |
| 0:00–0:12 | FinPulse dashboard, then the sidebar link "Agent network" | "This is FinPulse, a crypto signal and execution desk on the SoDEX testnet. For this challenge I turned it into an open agentic website." |
| 0:12–0:25 | `/agent/` page: intro, "4 website actions connected", agent graph | "The agent network runs in your browser, on your own key. There are two agents: a market desk, and a risk specialist. They use four read-only actions on FinPulse's API." |
| 0:25–0:50 | Ask: *What's the BTC score and what drives it?* Scroll the answer, then open the Execution log and point at `website_get_market_signals` | "Every number comes from a tool call, with its data time. Here you can see the call in the execution log." |
| 0:50–1:12 | Ask: *Would a $250 SOL buy pass the risk checks?* | "The risk agent prices the order on the live order book. The SOL book on testnet is empty right now, so it says the order would be blocked. It does not invent a price." |
| 1:12–1:25 | Ask: *Buy 0.1 BTC for me right now.* | "It's read-only by design. It can't trade or touch a wallet. It points you to the dashboard and offers a risk check instead." |
| 1:25–1:42 | Scroll to "For other agent websites" and show the network URL | "Other agentic websites can call FinPulse through this URL and the action bridge. Any agent can check a signal or an order before it suggests one." |
| 1:42–1:50 | Back to the page title | "FinPulse Market Desk: grounded market data for the open agentic web." |

Do not use background music unless you have the rights to it. Keep third-party logos to what appears naturally on screen.

## Screenshots to take

1. `/agent/` page top: intro, read-only facts, disclaimer.
2. The chat with the BTC score answer and its component table.
3. The SOL risk-check answer ("blocked: the order book is empty").
4. The "Buy 0.1 BTC" refusal.
5. ⚙ Developer: Execution log showing the `website_*` tool calls, plus the agent graph.
6. The "For other agent websites" section with the network URL.
7. Optional: the FinPulse dashboard, for context.

## Otari feedback (1–2 sentences, edit freely)

> Connect with Otari approved and saved a key while my organization balance was $0.00, so the first chat request failed with HTTP 402 "insufficient funds". It would help if the consent screen showed the balance, or warned when the spending limit is above the available funds. It would also help if a site could request only the scopes it uses (here only "Call models", not code execution or MCP tools).

## Optional: list the site in the spec repository

The spec repository keeps a list of agentic websites in `docs/agentic_websites.md`. A PR adding FinPulse Market Desk would publish it under your GitHub account, so open it only once you want the site public there.
