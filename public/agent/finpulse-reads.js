// FinPulse's public reads for the agent network.
//
// The assistant page (site-actions.js) and the action bridge that other agent sites load
// (bridge/bridge-actions.js) both register these. Each one calls the FinPulse server's
// own read-only API, the same endpoints the dashboard uses, and returns a compact copy
// for the model. None of them places an order, signs anything or reads a wallet.

/**
 * The read actions, their schemas, and the calls to the FinPulse API behind them.
 */
export class FinPulseReads {
  /**
   * The assets FinPulse scores, as server/lib/score.js lists them.
   */
  static SYMBOLS = ["BTC", "ETH", "SOL", "XRP", "BNB"];

  /**
   * The FinPulse API root. This file sits in /agent/, the API in /api/.
   */
  static API = new URL("../api/", import.meta.url);

  /**
   * The dashboard, where visitors trade with their own wallet.
   */
  static DASHBOARD = new URL("../", import.meta.url).href;

  /**
   * The largest order the risk check accepts, in USD. The server refuses above 1e7.
   */
  static MAX_ORDER_USD = 1000000;

  /**
   * Every read action, for registerActions in the page and in the bridge.
   *
   * :return: The action definitions.
   */
  static definitions() {
    return [
      FinPulseReads.signalsAction(),
      FinPulseReads.trackRecordAction(),
      FinPulseReads.orderRiskAction(),
      FinPulseReads.verifiedOrdersAction(),
    ];
  }

  /**
   * Describe the read of the current FinPulse Scores.
   *
   * :return: The action definition.
   */
  static signalsAction() {
    return {
      name: "get_market_signals",
      description: "Read the current FinPulse Score (-100..100) and stance (ACCUMULATE, REDUCE or NEUTRAL) for BTC, ETH, SOL, XRP and BNB, with the components behind each score (ETF flows, momentum, trend, participation, sector, news headlines), the data time, macro event risk and the dashboard link. Call it before answering about a score, a stance, prices or what drives them, and again in each turn that needs it: scores update during the day. Pass symbol to read one asset.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          symbol: {
            type: "string",
            enum: FinPulseReads.SYMBOLS,
            description: "One asset to read. Leave it out to read all five.",
          },
        },
      },
      execute: FinPulseReads.readSignals,
    };
  }

  /**
   * Describe the read of the backtest and the live forward-test ledger.
   *
   * :return: The action definition.
   */
  static trackRecordAction() {
    return {
      name: "get_track_record",
      description: "Read how FinPulse signals have performed: the walk-forward backtest against a naive baseline with the same long/short mix (hit rate and edge per horizon), and the live forward-test ledger that grades every recorded signal after 24 h, 72 h and 7 days, with its most recent entries. Call it whenever the visitor asks whether the signals work, can be trusted or how accurate they are.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {},
      },
      execute: FinPulseReads.readTrackRecord,
    };
  }

  /**
   * Describe the pre-trade risk check on the SoDEX order book.
   *
   * :return: The action definition.
   */
  static orderRiskAction() {
    return {
      name: "check_order_risk",
      description: "Run FinPulse's pre-trade risk check for a hypothetical spot order on the SoDEX testnet: walks the live order book for the expected fill, slippage and fee, and returns each check (minimum size, spread, book depth, slippage, alignment with the FinPulse Score, macro event risk) and whether the order would be blocked. It is a preview only: nothing is sent to the exchange. Needs the asset, buy or sell, and a USD amount; ask the visitor for any that is missing.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["symbol", "side", "usd"],
        properties: {
          symbol: {
            type: "string",
            enum: FinPulseReads.SYMBOLS,
            description: "The asset to trade against vUSDC.",
          },
          side: {
            type: "string",
            enum: ["buy", "sell"],
            description: "Buy or sell, as the visitor said.",
          },
          usd: {
            type: "number",
            minimum: 1,
            maximum: FinPulseReads.MAX_ORDER_USD,
            description: "Order size in US dollars, as the visitor gave it.",
          },
        },
      },
      execute: FinPulseReads.checkOrderRisk,
    };
  }

  /**
   * Describe the read of the execution trail of orders placed from FinPulse.
   *
   * :return: The action definition.
   */
  static verifiedOrdersAction() {
    return {
      name: "get_verified_orders",
      description: "Read the latest orders placed from the FinPulse dashboard on the SoDEX testnet, newest first: the signal at order time, the expected price, whether the exchange accepted the order, its order id, the actual fills, slippage against the expected price, and mark-to-market profit or loss. Call it when the visitor asks what FinPulse has actually traded or how real orders filled.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          limit: {
            type: "integer",
            minimum: 1,
            maximum: 20,
            description: "How many orders to read, newest first. Default 5.",
          },
        },
      },
      execute: FinPulseReads.readVerifiedOrders,
    };
  }

  /**
   * Read the current scores.
   *
   * :param args: The validated arguments, with an optional symbol.
   * :return: The scores, or {ok: false, reason} when FinPulse cannot compute them now.
   */
  static async readSignals(args) {
    const got = await FinPulseReads.getJson("signals");
    if (!got.ok) {
      return got;
    }
    const data = got.data;
    const wanted = args && args.symbol;
    const assets = [];
    for (const asset of data.assets) {
      if (!wanted || asset.symbol === wanted) {
        assets.push(FinPulseReads.compactAsset(asset));
      }
    }
    const sources = {};
    for (const source of data.sources || []) {
      sources[source.source] = (sources[source.source] || 0) + 1;
    }
    return {
      ok: true,
      dataTime: FinPulseReads.time(data.generatedAt),
      dataSource: "SoSoValue API",
      dataFreshness: sources,
      scoreScale: `-100..100. ACCUMULATE at ${data.methodology.threshold} or above, REDUCE at -${data.methodology.threshold} or below, NEUTRAL in between.`,
      componentWeights: data.methodology.weights,
      macroEventRisk: {
        level: data.macro.level,
        upcoming: data.macro.upcoming,
      },
      assets: assets,
      dashboard: FinPulseReads.DASHBOARD,
    };
  }

  /**
   * Keep what the model needs from one scored asset.
   *
   * :param asset: One entry of the API's assets list.
   * :return: The compact asset.
   */
  static compactAsset(asset) {
    const components = {};
    for (const [name, part] of Object.entries(asset.components)) {
      components[name] = {
        value: part.value,
        weight: part.weight,
        detail: part.detail,
      };
      if (part.headlines && part.headlines.length) {
        components[name].headlines = part.headlines.map(FinPulseReads.headline);
      }
    }
    return {
      symbol: asset.symbol,
      name: asset.name,
      price: `$${asset.price}`,
      change24h: FinPulseReads.percent(asset.change24h, 2),
      score: asset.score,
      stance: asset.stance,
      confidence: `${asset.confidence}%`,
      dataCoverage: FinPulseReads.percent(asset.coverage, 0),
      components: components,
    };
  }

  /**
   * Keep a headline's title, link and tone.
   *
   * :param item: A headline from the news component.
   * :return: The headline.
   */
  static headline(item) {
    return {
      title: String(item.title || "").trim(),
      link: item.link,
      tone: item.tone,
    };
  }

  /**
   * Read the backtest and the forward-test ledger.
   *
   * :return: The track record. The backtest part says why when it is not available.
   */
  static async readTrackRecord() {
    const [signals, ledger] = await Promise.all([
      FinPulseReads.getJson("signals"),
      FinPulseReads.getJson("ledger"),
    ]);
    if (!signals.ok && !ledger.ok) {
      return signals;
    }
    return {
      ok: true,
      backtest: signals.ok ? FinPulseReads.compactBacktest(signals.data.backtest) : {available: false, reason: signals.reason},
      forwardLedger: ledger.ok ? FinPulseReads.compactLedger(ledger.data) : {available: false, reason: ledger.reason},
      dashboard: FinPulseReads.DASHBOARD,
    };
  }

  /**
   * Keep the backtest's horizons and its method note.
   *
   * :param backtest: The API's backtest object.
   * :return: The compact backtest.
   */
  static compactBacktest(backtest) {
    return {
      period: `${backtest.from} to ${backtest.to}`,
      componentsUsed: backtest.componentsUsed,
      method: backtest.note,
      horizons: backtest.horizons.map(function horizon(h) {
        return {
          horizon: `${h.horizonDays} day${h.horizonDays === 1 ? "" : "s"}`,
          signals: h.signals,
          longs: h.longs,
          shorts: h.shorts,
          hitRate: FinPulseReads.percent(h.hitRate, 1),
          naiveSameMixHitRate: FinPulseReads.percent(h.naiveHitRate, 1),
          edge: h.edge == null ? null : `${h.edge > 0 ? "+" : ""}${(h.edge * 100).toFixed(1)} pp`,
          avgSignedReturn: FinPulseReads.percent(h.avgSignedReturn, 2, true),
        };
      }),
    };
  }

  /**
   * Keep the ledger's statistics and its ten newest entries.
   *
   * :param ledger: The API's ledger summary.
   * :return: The compact ledger.
   */
  static compactLedger(ledger) {
    return {
      signalsRecorded: ledger.total,
      recordingSince: FinPulseReads.time(ledger.since),
      grading: "A directional signal is a hit when the price moved its way by the horizon. NEUTRAL signals are recorded but not graded.",
      horizons: ledger.stats.map(function stat(s) {
        return {
          horizon: `${s.horizonHours} h`,
          graded: s.graded,
          pending: s.pending,
          hitRate: FinPulseReads.percent(s.hitRate, 1),
          avgSignedReturn: FinPulseReads.percent(s.avgSignedReturn, 2, true),
        };
      }),
      recent: (ledger.recent || []).slice(0, 10).map(function entry(e) {
        const outcomes = {};
        for (const [hours, outcome] of Object.entries(e.outcomes || {})) {
          outcomes[`${hours} h`] = {
            return: FinPulseReads.percent(outcome.ret, 2, true),
            hit: outcome.hit,
          };
        }
        return {
          symbol: e.symbol,
          time: FinPulseReads.time(e.ts),
          score: e.score,
          stance: e.stance,
          confidence: `${e.confidence}%`,
          price: `$${e.price}`,
          outcomes: outcomes,
        };
      }),
    };
  }

  /**
   * Run the server's order preview and keep the checks and the expected fill.
   *
   * :param args: The validated symbol, side and usd.
   * :return: The risk check, or {ok: false, reason} when the server refuses.
   */
  static async checkOrderRisk(args) {
    const query = new URLSearchParams({
      symbol: `v${args.symbol}_vUSDC`,
      side: args.side,
      usd: String(args.usd),
    });
    const got = await FinPulseReads.getJson(`sodex/preview?${query}`);
    if (!got.ok) {
      return got;
    }
    const p = got.data;
    // An empty book gives no order, no spread and no slippage: the checks say why.
    return {
      ok: true,
      previewOnly: "Nothing was sent to the exchange. Orders are placed on the FinPulse dashboard with the visitor's own wallet.",
      exchange: `SoDEX ${p.network}`,
      market: p.market.symbol,
      order: `${args.side} $${args.usd} of ${args.symbol}`,
      pricedAt: FinPulseReads.time(p.order ? p.order.pricedAt : Date.now()),
      book: {
        bestBid: p.book.bestBid,
        bestAsk: p.book.bestAsk,
        spread: FinPulseReads.percentOfPercent(p.book.spreadPct, 3),
        lastTradePrice: p.book.lastPx,
      },
      expectedFill: {
        averagePrice: p.fill.avgPrice,
        quantity: p.fill.qty,
        slippage: FinPulseReads.percentOfPercent(p.fill.slippagePct, 3),
        estimatedFeeUsd: p.fill.estFee == null ? null : Number(p.fill.estFee.toFixed(4)),
        bookLevelsUsed: p.fill.levelsUsed,
        unfilledUsd: p.fill.unfilledUsd,
      },
      wouldBeBlocked: p.blocked,
      checks: p.checks.map(function check(c) {
        return {
          check: c.id,
          passed: c.ok,
          ifFailed: c.level === "block" ? "blocks the order" : "warning only",
          message: c.message,
        };
      }),
      plannedOrder: p.order ? {
        type: `${p.order.type} ${p.order.timeInForce}`,
        limitPrice: p.order.price,
        quantity: p.order.quantity,
        note: p.order.note,
      } : null,
      limits: p.limits,
      dashboard: FinPulseReads.DASHBOARD,
    };
  }

  /**
   * Read the execution trail, newest first, without wallet addresses.
   *
   * :param args: The validated arguments, with an optional limit.
   * :return: The orders, or {ok: false, reason}.
   */
  static async readVerifiedOrders(args) {
    const got = await FinPulseReads.getJson("sodex/executions");
    if (!got.ok) {
      return got;
    }
    const limit = (args && args.limit) || 5;
    const sorted = Array.from(got.data).sort(function newestFirst(a, b) {
      return b.ts - a.ts;
    });
    return {
      ok: true,
      exchange: "SoDEX testnet",
      ordersOnRecord: sorted.length,
      orders: sorted.slice(0, limit).map(FinPulseReads.compactExecution),
      dashboard: FinPulseReads.DASHBOARD,
    };
  }

  /**
   * Keep what the model needs from one execution.
   *
   * :param e: One entry of the API's executions list.
   * :return: The compact order, without the wallet address.
   */
  static compactExecution(e) {
    const order = {
      time: FinPulseReads.time(e.ts),
      market: e.symbol,
      side: e.order.side === 1 ? "buy" : "sell",
      signalAtOrder: e.signal,
      limitPrice: e.order.price,
      quantity: e.order.quantity,
      expectedPrice: e.expected ? e.expected.avgPrice : null,
      accepted: e.accepted,
      orderId: e.orderID,
      error: e.error,
      filledQuantity: e.filledQty,
      averageFill: e.avgFill,
    };
    if (e.slippageVsExpectedPct != null) {
      order.slippageVsExpected = FinPulseReads.percent(e.slippageVsExpectedPct / 100, 3, true);
    }
    if (e.markPrice != null) {
      order.markPrice = e.markPrice;
      order.unrealizedPnlUsd = Number(e.unrealizedPnl.toFixed(4));
      order.unrealizedReturn = FinPulseReads.percent(e.unrealizedPct / 100, 2, true);
    }
    return order;
  }

  /**
   * GET one FinPulse API path and parse its JSON.
   *
   * :param path: The path under /api/, with any query.
   * :return: {ok: true, data} or, when the server cannot answer, {ok: false, reason}.
   */
  static async getJson(path) {
    let response;
    try {
      response = await fetch(new URL(path, FinPulseReads.API), {
        credentials: "omit",
        headers: {accept: "application/json"},
      });
    } catch (error) {
      return {ok: false, reason: `The FinPulse server could not be reached (${error.message}).`};
    }
    let data = null;
    try {
      data = await response.json();
    } catch {
      // A proxy error page is not JSON; the status below explains it.
    }
    if (!response.ok) {
      const detail = data && data.error ? data.error : `HTTP ${response.status}`;
      return {ok: false, reason: `FinPulse could not answer: ${detail}`};
    }
    return {ok: true, data: data};
  }

  /**
   * Format a time for the model: ISO and readable UTC, since the model has no clock.
   *
   * :param ms: Milliseconds since the epoch.
   * :return: For example "2026-12-11T13:37:00Z (Fri, Dec 11, 2026, 13:37 UTC)".
   */
  static time(ms) {
    if (!Number.isFinite(ms)) {
      return null;
    }
    const date = new Date(ms);
    const readable = date.toLocaleString("en-US", {
      timeZone: "UTC",
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    return `${date.toISOString().slice(0, 16)}Z (${readable} UTC)`;
  }

  /**
   * Format a value the API already gives in percent, such as spreadPct.
   *
   * :param value: For example 0.0021 for 0.0021%, or null when the book is empty.
   * :param digits: Decimal places.
   * :return: The percentage text, or null when there is no value.
   */
  static percentOfPercent(value, digits) {
    return value == null ? null : FinPulseReads.percent(value / 100, digits);
  }

  /**
   * Format a fraction as a percentage.
   *
   * :param fraction: For example 0.0419 for 4.19%.
   * :param digits: Decimal places.
   * :param signed: True to add "+" before a positive value.
   * :return: The percentage text, or null when there is no value.
   */
  static percent(fraction, digits, signed) {
    if (fraction == null || !Number.isFinite(fraction)) {
      return null;
    }
    const text = `${(fraction * 100).toFixed(digits)}%`;
    return signed && fraction > 0 ? `+${text}` : text;
  }
}
