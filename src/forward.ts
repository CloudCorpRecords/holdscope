/**
 * holdscope core: a forwarding client for the hosted
 * MCP server at https://mcp.holdingsintel.com/sse.
 *
 * No data of the upstream service lives on this machine.
 * tools/list is answered from the literal definitions
 * below, which reproduce a live capture of the upstream
 * server word for word (name, title where captured,
 * description and inputSchema exactly as captured). A
 * tools/call travels upstream over a streamable-HTTP
 * JSON-RPC session: an initialize POST, a
 * notifications/initialized POST, then the tools/call
 * POST, carrying the Mcp-Session-Id response header on
 * later requests when the upstream issues one. The
 * session opens lazily on the first forwarded call and
 * is reused for the client's lifetime.
 *
 * The endpoint is pinned to https://mcp.holdingsintel.com/sse
 * and may be replaced with the UPSTREAM_BASE_URL
 * environment variable (that override is a labelled
 * reconstruction). The registry record declares NO
 * headers on the remote: no auth header is ever sent,
 * under any environment.
 *
 * A successful upstream result is returned exactly as
 * received, isError flag and extra fields included.
 * Failures — an upstream JSON-RPC error, a non-2xx
 * status, a body that cannot be parsed, or a fetch
 * that throws or times out — become an isError result
 * whose text begins with `holdscope error:` (that
 * rendering is a labelled reconstruction). Replies may
 * be plain JSON or SSE (`data:` lines); the JSON-RPC
 * message whose id matches the request wins.
 */
import type {
  FetchFn,
  FetchResponseLike,
  ForwardDeps,
  ToolArgs,
  ToolDef,
  ToolResult,
} from "./types.js";

export const VERSION = "0.1.0";

export const DEFAULT_ENDPOINT_URL = "https://mcp.holdingsintel.com/sse";

export const DEFAULT_TIMEOUT_MS = 30000;

export const PROTOCOL_VERSION = "2025-03-26";

/* ------------------------------------------------------------------ */
/* Tool definitions (tools/list literals, verbatim from the live       */
/* capture in harness/fixtures/holdscope.json;        */
/* generated programmatically by parsing and re-serialising the        */
/* fixture JSON, never retyped)                                        */
/* ------------------------------------------------------------------ */

export const TOOL_DEFS: ToolDef[] = [
  {
    "name": "analyze_stock",
    "title": "Analyze Stock",
    "description": "Returns the Smart Money Verdict for a single stock: a synthesized signal from 13F institutional positioning, Form 4 insider trades, 13D/13G activist filings, and STOCK Act congressional trades.\n\nWHEN TO USE: User asks about an individual stock's institutional positioning, smart money sentiment, hedge fund activity, insider buying/selling, or recent moves.\nExamples:\n  - \"Is smart money buying NVDA?\"\n  - \"What do hedge funds think about META?\"\n  - \"Has anyone famous been accumulating AAPL?\"\n  - \"Show me institutional activity on TSLA\"\n\nIDENTITY: Exact CUSIPs resolve directly (including explicit aliases). A ticker that maps to multiple canonical securities returns candidates instead of choosing one; retry with an exact CUSIP.\n\nWHEN NOT TO USE:\n  - Use find_signals when the user is screening across multiple stocks (\"show me stocks where smart money is bullish\")\n  - Use analyze_fund when the subject is a fund/hedge fund, not a stock\n  - Use search_securities first for a company name or ambiguous identifier, then pass its ticker/CUSIP here\n\nRETURNS: Resolved security identity and listing-status detail, verdict label and confidence, four source-specific signals, the exact 13F quarter and per-stream disclosure-through dates, top holders, recent institutional moves, and the latest fetched Congress, OGE executive, Form 4, and 13D/G evidence. Reported-symbol-only evidence is labeled and remains visible but never affects the CUSIP-scoped score.\n\nCITE: When you present these results, link `web_url` (the page with the full view) and cite record-level `source_url` filing or disclosure links when present.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "ticker_or_cusip": {
          "type": "string",
          "minLength": 1,
          "maxLength": 20,
          "pattern": "^[A-Za-z0-9./\\-]+$",
          "description": "The ticker or cusip argument for analyze_stock. Type: string."
        }
      },
      "required": [
        "ticker_or_cusip"
      ],
      "additionalProperties": false,
      "$schema": "http://json-schema.org/draft-07/schema#"
    }
  },
  {
    "name": "analyze_fund",
    "title": "Analyze Fund",
    "description": "Returns a filing-bound hedge-fund profile with current rating, DNA, and tracked-holdings in-profit enrichment when available.\n\nWHEN TO USE: User asks about a specific hedge fund's profile, performance, investing style, or recent disclosed moves.\nExamples:\n  - \"How is Renaissance Technologies performing?\"\n  - \"What's Berkshire Hathaway's investing archetype?\"\n  - \"What did Bridgewater buy last quarter?\"\n\nWHEN NOT TO USE:\n  - Use analyze_stock when the subject is a stock, not a fund\n  - Use compare_funds to compare multiple funds\n  - Use get_fund_holdings for all disclosed positions currently processed for the fund\n\nRETURNS: One filing-bound portfolio quarter with compact component-filing sources, AUM, position count, and moves; plus explicitly scoped current all-history rating, DNA, and tracked-holdings in-profit share when available. The performance estimate covers qualifying disclosed holdings, excludes exited and unpriceable positions, and is not a fund return. Missing enrichments are identified in data_status.\n\nCITE: When you present these results, link `web_url` (the page with the full view) and cite record-level `source_url` filing or disclosure links when present.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "cik_or_name": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100,
          "description": "The cik or name argument for analyze_fund. Type: string."
        },
        "quarter": {
          "type": "string",
          "pattern": "^\\d{4}-Q[1-4]$",
          "description": "The quarter argument for analyze_fund. Type: string."
        }
      },
      "required": [
        "cik_or_name"
      ],
      "additionalProperties": false,
      "$schema": "http://json-schema.org/draft-07/schema#"
    }
  },
  {
    "name": "find_signals",
    "title": "Find Signals",
    "description": "Screens for stocks or fund moves matching a signal type. Use this when the user wants a list, not a single stock.\n\nWHEN TO USE: User asks for a screen, list, or \"what's interesting right now\". Types:\n  - convergence: stocks with institutional coverage where 2+ available filing-source signals align\n  - conviction: highest-conviction recent moves\n  - double_downs: positions increased while price fell\n  - new_positions: fresh entries this quarter\n  - smart_money_buying: stocks with strictly positive conviction-weighted institutional sentiment\n  - early_birds: first-mover funds discovering new positions\n\nExamples:\n  - \"Show me stocks where smart money is converging\"\n  - \"What are the highest conviction buys this quarter?\"\n  - \"Which funds are doubling down into price weakness?\"\n\nWHEN NOT TO USE:\n  - Use analyze_stock when the user names a specific stock\n\nPARAMETERS: sector applies only to convergence; quarter is unavailable for convergence and otherwise defaults to the newest default-ready 13F quarter; min_score is unavailable for early_birds. smart_money_buying always requires conviction_weighted_sentiment > 0, even when min_score is omitted or zero. Unsupported combinations are rejected, never ignored.\n\nRETURNS: A cursor-paginated ranked list with the relevant score and source metrics, a filing period for quarter-bound types, and an exact total when the underlying dataset supports one. Convergence is a mixed-source snapshot; because its backing view exposes no exact common data-through date, provenance returns null and data_status states that limitation.\n\nCITE: When you present these results, link `web_url` (the page with the full view) and cite record-level `source_url` filing or disclosure links when present.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "type": {
          "type": "string",
          "enum": [
            "convergence",
            "conviction",
            "double_downs",
            "new_positions",
            "smart_money_buying",
            "early_birds"
          ],
          "description": "Signal taxonomy; convergence includes only aligned 2+ source composites with institutional coverage, and smart_money_buying requires conviction_weighted_sentiment > 0."
        },
        "sector": {
          "type": "string",
          "minLength": 1,
          "maxLength": 50,
          "pattern": "^[A-Za-z0-9 &/\\-]+$",
          "description": "The sector argument for find_signals. Type: string."
        },
        "min_score": {
          "type": "number",
          "minimum": 0,
          "maximum": 100,
          "description": "The min score argument for find_signals. Type: number."
        },
        "quarter": {
          "type": "string",
          "pattern": "^\\d{4}-Q[1-4]$",
          "description": "The quarter argument for find_signals. Type: string."
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 100,
          "default": 5,
          "description": "The limit argument for find_signals. Type: integer. Default: 5."
        },
        "cursor": {
          "type": "string",
          "maxLength": 500,
          "description": "The cursor argument for find_signals. Type: string."
        }
      },
      "required": [
        "type"
      ],
      "additionalProperties": false,
      "$schema": "http://json-schema.org/draft-07/schema#",
      "allOf": [
        {
          "if": {
            "required": [
              "sector"
            ]
          },
          "then": {
            "properties": {
              "type": {
                "const": "convergence"
              }
            }
          }
        },
        {
          "if": {
            "required": [
              "quarter"
            ]
          },
          "then": {
            "properties": {
              "type": {
                "not": {
                  "const": "convergence"
                }
              }
            }
          }
        },
        {
          "if": {
            "required": [
              "min_score"
            ]
          },
          "then": {
            "properties": {
              "type": {
                "not": {
                  "const": "early_birds"
                }
              }
            }
          }
        }
      ]
    }
  },
  {
    "name": "compare_funds",
    "title": "Compare Funds",
    "description": "Side-by-side comparison of 2-3 hedge funds on one real common 13F quarter: holding overlap (Jaccard similarity), DNA similarity, ratings, win rates, and common holdings.\n\nWHEN TO USE: User wants to compare hedge funds head-to-head.\nExamples:\n  - \"Compare Berkshire and Pershing Square\"\n  - \"How similar are Renaissance and Two Sigma?\"\n  - \"How do these funds' current disclosed holdings and research scores compare?\"\n\nWHEN NOT TO USE:\n  - Use analyze_fund when the user is asking about a single fund (no comparison needed)\n  - Use search_filers only to discover candidates or resolve an ambiguous fund name; compare_funds resolves ordinary names directly\n\nPARAMETERS: Pro supports 2 funds; Pro+ and Enterprise support 3. Lower tiers receive access_limited without changing the input.\n\nRETURNS: The common portfolio quarter, per-fund component-filing sources, overlap matrix, explicitly scoped DNA/performance, ratings + AUM, the top 10 stocks held by 2+ compared funds, and the exact common-holding count. Missing enrichments are identified in data_status.\n\nCITE: When you present these results, link `web_url` (the page with the full view) and cite record-level `source_url` filing or disclosure links when present.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "funds": {
          "type": "array",
          "items": {
            "type": "string",
            "minLength": 1,
            "maxLength": 100
          },
          "minItems": 2,
          "maxItems": 3,
          "description": "The funds argument for compare_funds. Type: array."
        },
        "quarter": {
          "type": "string",
          "pattern": "^\\d{4}-Q[1-4]$",
          "description": "The quarter argument for compare_funds. Type: string."
        }
      },
      "required": [
        "funds"
      ],
      "additionalProperties": false,
      "$schema": "http://json-schema.org/draft-07/schema#"
    }
  },
  {
    "name": "clone_fund",
    "title": "Clone Fund",
    "description": "Backtests a disclosed hedge-fund cloning strategy across completed 13F disclosure intervals without look-ahead.\n\nWHEN TO USE: User wants to know how a fund-cloning strategy would have performed.\nExamples:\n  - \"Backtest cloning Renaissance's top 10 since 2023\"\n  - \"What's the return on copying Pershing Square's portfolio?\"\n  - \"How would I have done following Buffett's top 5?\"\n\nPARAMETERS:\n  - top_n: 5, 10, or 20 positions (default 5; anonymous/free support 5)\n  - rank_by: conviction or weight\n  - scenario: all / new_only / double_downs / high_conviction (anonymous/free support all)\n  - start_quarter: optional historical start (paid default: 2018-Q1; anonymous/free default: latest 4 completed intervals)\n\nUnsupported top_n, scenario, or explicit anonymous/free history requests return access_limited and are never rewritten.\n\nRETURNS: Requested and effective history bounds, any quarter excluded because its effective disclosure left no positive holding interval, compact available/returned history scope, source-check time, filing-date methodology, disclosure dates, paired-position and used-SPY price-date ranges, complete-basket interval and cumulative returns, matching-date SPY comparisons, price coverage, and explicitly scoped summary statistics. A partial basket never becomes a headline return: its normalized priced-subset estimate is reported only when at least one position is paired, compounded results stay null, and data_status identifies the root gap.\n\nCITE: When you present these results, link `web_url` (the page with the full view) and cite record-level `source_url` filing or disclosure links when present.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "cik_or_name": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100,
          "description": "The cik or name argument for clone_fund. Type: string."
        },
        "top_n": {
          "type": "number",
          "enum": [
            5,
            10,
            20
          ],
          "default": 5,
          "description": "The top n argument for clone_fund. Type: number. One of: 5, 10, 20. Default: 5."
        },
        "rank_by": {
          "type": "string",
          "enum": [
            "conviction",
            "weight"
          ],
          "default": "conviction",
          "description": "The rank by argument for clone_fund. Type: string. One of: conviction, weight. Default: conviction."
        },
        "scenario": {
          "type": "string",
          "enum": [
            "all",
            "new_only",
            "double_downs",
            "high_conviction"
          ],
          "default": "all",
          "description": "The scenario argument for clone_fund. Type: string. One of: all, new_only, double_downs, high_conviction. Default: all."
        },
        "start_quarter": {
          "type": "string",
          "pattern": "^\\d{4}-Q[1-4]$",
          "description": "The start quarter argument for clone_fund. Type: string."
        }
      },
      "required": [
        "cik_or_name"
      ],
      "additionalProperties": false,
      "$schema": "http://json-schema.org/draft-07/schema#"
    }
  },
  {
    "name": "search_filers",
    "title": "Search Funds",
    "description": "Searches funds by name and returns canonical CIKs for discovery or disambiguation.\n\nWHEN TO USE: The user asks to find funds, a partial name may match several funds, or a workflow specifically needs a canonical CIK.\nExamples:\n  - \"Find funds with Pershing in the name\"\n  - \"Which Renaissance filer did you mean?\"\n\nWHEN NOT TO USE:\n  - Call analyze_fund or clone_fund directly for an ordinary fund name; those tools resolve names themselves\n  - Call compare_funds directly for ordinary fund names\n\nRETURNS: Up to the requested limit (maximum 10) of matching funds, each with CIK + name + AUM + star rating.\n\nCITE: When you present these results, link `web_url` (the page with the full view) and cite record-level `source_url` filing or disclosure links when present.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "query": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100,
          "description": "The query argument for search_filers. Type: string."
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 10,
          "default": 5,
          "description": "The limit argument for search_filers. Type: integer. Default: 5."
        }
      },
      "required": [
        "query"
      ],
      "additionalProperties": false,
      "$schema": "http://json-schema.org/draft-07/schema#"
    }
  },
  {
    "name": "search_securities",
    "title": "Search Stocks",
    "description": "Searches stocks by ticker or company name and returns canonical security identities.\n\nWHEN TO USE: The user asks to find stocks, a company name is ambiguous, or a workflow specifically needs the canonical CUSIP.\n\nWHEN NOT TO USE:\n  - Call analyze_stock directly for an ordinary ticker or CUSIP\n  - Use find_signals when screening across stocks rather than resolving a single name\n\nRETURNS: Up to the requested limit (maximum 10) of matching securities, each with CUSIP + ticker + issuer + sector + listing status.\n\nCITE: When you present these results, link `web_url` (the page with the full view) and cite record-level `source_url` filing or disclosure links when present.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "query": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100,
          "description": "The query argument for search_securities. Type: string."
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 10,
          "default": 5,
          "description": "The limit argument for search_securities. Type: integer. Default: 5."
        }
      },
      "required": [
        "query"
      ],
      "additionalProperties": false,
      "$schema": "http://json-schema.org/draft-07/schema#"
    }
  },
  {
    "name": "list_quarters",
    "title": "List Quarters",
    "description": "Returns every processed 13F quarter with reported and prior-quarter filer counts, a default_ready selection heuristic, and whether the current caller can access that quarter. It never labels a quarter complete. latest is the newest default-ready quarter; latest_reported is the newest quarter with any processed filing. If the index cannot be loaded, returns source_unavailable rather than a successful empty result.\n\nWHEN TO USE: When you need to know which quarters can be passed as the optional 'quarter' parameter to other tools. Returns quickly; safe to call once per session.\n\nCITE: When you present these results, link `web_url` (the page with the full view) and cite record-level `source_url` filing or disclosure links when present.",
    "inputSchema": {
      "type": "object",
      "properties": {},
      "additionalProperties": false,
      "$schema": "http://json-schema.org/draft-07/schema#"
    }
  },
  {
    "name": "get_congress_trades",
    "title": "Congress Trades",
    "description": "Returns official financial disclosures from Congress and the OGE executive-branch feed. It defaults to Congress; branch selects Congress, executive, or both. Optionally filter by one stock or one official filer.\n\nWHEN TO USE: User asks what Congress, a senator, a representative, or an executive-branch official disclosed buying or selling.\nExamples:\n  - \"What stocks did Nancy Pelosi trade?\"\n  - \"What did Donald Trump disclose trading?\"\n  - \"Has any member of Congress bought NVDA?\"\n  - \"Show me recent congressional purchases\"\n\nPARAMETERS:\n  - ticker_or_cusip or member: optional identity filter; provide at most one. member resolves only against the selected branch; ambiguous names return candidates\n  - branch: congress (default), executive (OGE), or all official disclosures\n  - direction: optional buy, sell, or other filter\n  - filed_from / filed_to: optional inclusive disclosure-date range (YYYY-MM-DD); filed_from must be on or before filed_to\n  - limit / cursor: page size and opaque continuation cursor; an explicit limit above the caller's tier fails rather than being changed\n\nWHEN NOT TO USE:\n  - Use analyze_politician for one member's full profile + trading performance\n  - Use analyze_stock for the synthesized smart-money verdict on a stock\n\nRETURNS: Cursor-paginated House, Senate, and/or OGE disclosures (selected by branch) with canonical ticker and CUSIP when verified, the ticker printed in the official disclosure as separate source evidence, filer, chamber, native transaction type, buy/sell/other direction, dollar range, dates, instrument details, and source link. An unresolved official ticker is returned as disclosed_ticker while ticker and security_cusip remain null.\n\nCITE: When you present these results, link `web_url` (the page with the full view) and cite record-level `source_url` filing or disclosure links when present.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "ticker_or_cusip": {
          "type": "string",
          "minLength": 1,
          "maxLength": 20,
          "pattern": "^[A-Za-z0-9./\\-]+$",
          "description": "The ticker or cusip argument for get_congress_trades. Type: string."
        },
        "member": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80,
          "description": "The member argument for get_congress_trades. Type: string."
        },
        "branch": {
          "type": "string",
          "enum": [
            "congress",
            "executive",
            "all"
          ],
          "default": "congress",
          "description": "The branch argument for get_congress_trades. Type: string. One of: congress, executive, all. Default: congress."
        },
        "direction": {
          "type": "string",
          "enum": [
            "buy",
            "sell",
            "other"
          ],
          "description": "The direction argument for get_congress_trades. Type: string. One of: buy, sell, other."
        },
        "filed_from": {
          "type": "string",
          "format": "date",
          "description": "The filed from argument for get_congress_trades. Type: string."
        },
        "filed_to": {
          "type": "string",
          "format": "date",
          "description": "The filed to argument for get_congress_trades. Type: string."
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 50,
          "description": "The limit argument for get_congress_trades. Type: integer."
        },
        "cursor": {
          "type": "string",
          "maxLength": 500,
          "description": "The cursor argument for get_congress_trades. Type: string."
        }
      },
      "additionalProperties": false,
      "$schema": "http://json-schema.org/draft-07/schema#",
      "not": {
        "anyOf": [
          {
            "required": [
              "ticker_or_cusip",
              "member"
            ]
          }
        ]
      }
    }
  },
  {
    "name": "analyze_politician",
    "title": "Analyze Politician",
    "description": "Returns a single politician's profile, trading performance, and notable trades, based on their official financial disclosures.\n\nWHEN TO USE: User asks how a specific member of Congress has performed as a trader, or wants their profile and recent activity.\nExamples:\n  - \"How good a trader is Nancy Pelosi?\"\n  - \"What's Dan Crenshaw's track record?\"\n  - \"Show me Tommy Tuberville's profile and recent trades\"\n\nPARAMETERS:\n  - member: the politician's name (fuzzy-matched; an ambiguous name returns candidate matches to disambiguate)\n\nWHEN NOT TO USE:\n  - Use get_congress_trades for a flat list of trades by stock or by member\n  - Use analyze_stock for the synthesized smart-money verdict on a stock\n\nRETURNS: Member profile (party, chamber, state), performance (estimated return %, SPY benchmark %, win rate, annualized return %), and a list of notable trades.\n\nCITE: When you present these results, link `web_url` (the page with the full view) and cite record-level `source_url` filing or disclosure links when present.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "member": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80,
          "description": "The member argument for analyze_politician. Type: string."
        }
      },
      "required": [
        "member"
      ],
      "additionalProperties": false,
      "$schema": "http://json-schema.org/draft-07/schema#"
    }
  },
  {
    "name": "get_insider_trades",
    "title": "Insider Trades",
    "description": "Returns completed current corporate-insider non-derivative Form 4 transactions filed since August 24, 2026. With no identity filter, returns the global recent-filing feed; optionally filter by one stock or one insider.\n\nWHEN TO USE: User asks whether insiders are buying or selling a stock, or wants a specific executive's trades.\nExamples:\n  - \"Are insiders buying NVDA?\"\n  - \"Did any executives sell Tesla recently?\"\n  - \"Show recent open-market insider purchases\"\n\nPARAMETERS:\n  - ticker_or_cusip or insider_name: optional identity filter; provide at most one. Ticker collisions return candidates; use an exact CUSIP to disambiguate\n  - direction: optional buy, sell, or other filter\n  - trade_class: optional open_market, placement, grant_like, or other filter\n  - filed_from / filed_to: optional inclusive SEC filing-date range (YYYY-MM-DD); dates before 2026-08-24 are rejected, and filed_from must be on or before filed_to\n  - limit / cursor: page size and opaque continuation cursor; an explicit limit above the caller's tier fails rather than being changed\n\nWHEN NOT TO USE:\n  - Use analyze_stock for the synthesized smart-money verdict (which already folds insider activity in)\n  - Use get_activist_stakes for 5%+ ownership stake filings\n\nRETURNS: Cursor-paginated non-derivative Form 4 records across common and non-common securities, with native transaction code, buy/sell/other direction, SEC acquisition/disposition, security title/class, every reporting owner, asserted role, and Other-role detail, plus shares and their reported/indeterminate status, price, value and its calculation/net-proceeds basis, determinate post-transaction ownership, amendment status, period of report, original-submission date, filing identifiers, and source link. Joint filings—including SEC accessions split only because they exceed EDGAR's reporting-person limit—appear once per economic transaction with all owners, so counts and values are not inflated. An incomplete split group fails visibly instead of returning partial owners. P/S common-equity transactions are the only codes used in conviction scoring. Stock filters include exact-CUSIP rows plus official issuer-ticker evidence not yet linked to a CUSIP; those rows return cusip null and data_status identifies the limitation. When a stock or insider filter is present, unavailable_filings lists any filing in that scope and date range whose share quantity the SEC document does not make readable, each with its filing date, a one-sentence detail, and its SEC source link; it is empty for the global feed and never a blanket coverage warning.\n\nCITE: When you present these results, link `web_url` (the page with the full view) and cite record-level `source_url` filing or disclosure links when present.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "ticker_or_cusip": {
          "type": "string",
          "minLength": 1,
          "maxLength": 20,
          "pattern": "^[A-Za-z0-9./\\-]+$",
          "description": "The ticker or cusip argument for get_insider_trades. Type: string."
        },
        "insider_name": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80,
          "description": "The insider name argument for get_insider_trades. Type: string."
        },
        "direction": {
          "type": "string",
          "enum": [
            "buy",
            "sell",
            "other"
          ],
          "description": "The direction argument for get_insider_trades. Type: string. One of: buy, sell, other."
        },
        "trade_class": {
          "type": "string",
          "enum": [
            "open_market",
            "placement",
            "grant_like",
            "other"
          ],
          "description": "The trade class argument for get_insider_trades. Type: string. One of: open_market, placement, grant_like, other."
        },
        "filed_from": {
          "type": "string",
          "format": "date",
          "description": "The filed from argument for get_insider_trades. Type: string."
        },
        "filed_to": {
          "type": "string",
          "format": "date",
          "description": "The filed to argument for get_insider_trades. Type: string."
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 50,
          "description": "The limit argument for get_insider_trades. Type: integer."
        },
        "cursor": {
          "type": "string",
          "maxLength": 500,
          "description": "The cursor argument for get_insider_trades. Type: string."
        }
      },
      "additionalProperties": false,
      "$schema": "http://json-schema.org/draft-07/schema#",
      "not": {
        "anyOf": [
          {
            "required": [
              "ticker_or_cusip",
              "insider_name"
            ]
          }
        ]
      }
    }
  },
  {
    "name": "get_activist_stakes",
    "title": "Activist Stakes",
    "description": "Returns SEC Schedule 13D/13G large-ownership filings. With no identity filter, returns the global recent-filing feed; optionally filter by one stock or one filer.\n\nWHEN TO USE: User asks who has taken a big stake in a company, or whether an activist investor is involved.\nExamples:\n  - \"Who has a 5%+ stake in Tesla?\"\n  - \"Is there an activist investor in NVDA?\"\n  - \"Show recent active 13D/13G stakes\"\n\nPARAMETERS:\n  - ticker_or_cusip or filer: optional identity filter; provide at most one. Ticker collisions return candidates; use an exact CUSIP to disambiguate\n  - classification: optional active, passive, structural, or unknown filter\n  - filed_from / filed_to: optional inclusive SEC filing-date range (YYYY-MM-DD); filed_from must be on or before filed_to\n  - limit / cursor: page size and opaque continuation cursor; an explicit limit above the caller's tier fails rather than being changed\n\nThe result preserves unknown structural classifications instead of converting them to passive.\n\nWHEN NOT TO USE:\n  - Use get_insider_trades for officer/director Form 4 trades\n  - Use analyze_stock for the synthesized smart-money verdict\n\nRETURNS: Cursor-paginated stakes with canonical and source-reported security identity, filer, current and previous ownership, voting power, classification, form, stated purpose, filing identifiers, and source link. Stock filters include exact-CUSIP rows plus official subject-ticker evidence not yet linked to a CUSIP; those rows return cusip null and data_status identifies the limitation.\n\nCITE: When you present these results, link `web_url` (the page with the full view) and cite record-level `source_url` filing or disclosure links when present.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "ticker_or_cusip": {
          "type": "string",
          "minLength": 1,
          "maxLength": 20,
          "pattern": "^[A-Za-z0-9./\\-]+$",
          "description": "The ticker or cusip argument for get_activist_stakes. Type: string."
        },
        "filer": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80,
          "description": "The filer argument for get_activist_stakes. Type: string."
        },
        "classification": {
          "type": "string",
          "enum": [
            "active",
            "passive",
            "structural",
            "unknown"
          ],
          "description": "The classification argument for get_activist_stakes. Type: string. One of: active, passive, structural, unknown."
        },
        "filed_from": {
          "type": "string",
          "format": "date",
          "description": "The filed from argument for get_activist_stakes. Type: string."
        },
        "filed_to": {
          "type": "string",
          "format": "date",
          "description": "The filed to argument for get_activist_stakes. Type: string."
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 50,
          "description": "The limit argument for get_activist_stakes. Type: integer."
        },
        "cursor": {
          "type": "string",
          "maxLength": 500,
          "description": "The cursor argument for get_activist_stakes. Type: string."
        }
      },
      "additionalProperties": false,
      "$schema": "http://json-schema.org/draft-07/schema#",
      "not": {
        "anyOf": [
          {
            "required": [
              "ticker_or_cusip",
              "filer"
            ]
          }
        ]
      }
    }
  },
  {
    "name": "get_fund_holdings",
    "title": "Fund Holdings",
    "description": "Returns all disclosed positions currently processed for a hedge fund and quarter, paginated.\n\nWHEN TO USE: User wants every currently processed disclosed position for a fund, not just the headline moves or rating.\nExamples:\n  - \"List everything Berkshire Hathaway holds\"\n  - \"Show me Pershing Square's full portfolio\"\n  - \"What are all of Bridgewater's positions?\"\n\nPARAMETERS:\n  - cik_or_name: a CIK (e.g. \"0001067983\") or fund name (fuzzy-matched)\n  - quarter: optional quarter (default: latest available)\n  - limit: positions per page; an unsupported tier limit returns access_limited without changing the input\n  - cursor: pass back the previous response's next_cursor to fetch the next page\n\nWHEN NOT TO USE:\n  - Use analyze_fund for the rating, DNA archetype, and headline moves (not the full holdings list)\n  - Use compare_funds to compare portfolios across funds\n\nRETURNS: Fund and filing context plus cursor-paginated filing-native positions, including security listing status/detail, shares/value/weight, prior-position deltas, conviction, filing-period and current price dates/sources, cost basis, P&L, and price-data-through. Missing optional price or metadata fields are identified in data_status.\n\nCITE: When you present these results, link `web_url` (the page with the full view) and cite record-level `source_url` filing or disclosure links when present.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "cik_or_name": {
          "type": "string",
          "minLength": 1,
          "maxLength": 80,
          "description": "The cik or name argument for get_fund_holdings. Type: string."
        },
        "quarter": {
          "type": "string",
          "pattern": "^\\d{4}-Q[1-4]$",
          "description": "The quarter argument for get_fund_holdings. Type: string."
        },
        "instrument_type": {
          "type": "string",
          "enum": [
            "stocks",
            "options",
            "bonds",
            "all"
          ],
          "default": "all",
          "description": "The instrument type argument for get_fund_holdings. Type: string. One of: stocks, options, bonds, all. Default: all."
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 50,
          "description": "The limit argument for get_fund_holdings. Type: integer."
        },
        "cursor": {
          "type": "string",
          "maxLength": 500,
          "description": "The cursor argument for get_fund_holdings. Type: string."
        }
      },
      "required": [
        "cik_or_name"
      ],
      "additionalProperties": false,
      "$schema": "http://json-schema.org/draft-07/schema#"
    }
  },
  {
    "name": "get_stock_holders",
    "title": "Stock Holders",
    "description": "Returns every available active cash-equity 13F holder position for one stock and one quarter, using cursor pagination.\n\nWHEN TO USE: The user asks who owns a stock, which institutions hold it, how large each disclosed position is, or wants all currently processed holders for a quarter.\n\nPARAMETERS:\n  - ticker_or_cusip: one ticker or exact CUSIP\n  - quarter: required YYYY-QN filing quarter\n  - cursor: pass the previous next_cursor to continue\n\nTicker input is expanded only when every matching CUSIP belongs to the same issuer prefix; ticker collisions require an exact CUSIP. The exact set used is returned in security.scoped_cusips, while security.resolved_cusip identifies the row supplying listing status/detail. Each holder row remains a distinct disclosed CUSIP position; different share classes are never silently merged. Exited positions are excluded.\n\nWHEN NOT TO USE:\n  - Use get_13f_activity for new, increased, decreased, or exited positions\n  - Use get_fund_holdings for one fund's full portfolio\n\nRETURNS: Resolved security identity and listing-status detail plus deterministically paginated holder positions with fund identity, shares, value, portfolio weight, change, conviction, nullable valuation/cost/P&L estimates, and page-scoped price coverage. No source-wide total is claimed.\n\nCITE: When you present these results, link `web_url` (the page with the full view) and cite record-level `source_url` filing or disclosure links when present.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "ticker_or_cusip": {
          "type": "string",
          "minLength": 1,
          "maxLength": 20,
          "pattern": "^[A-Za-z0-9./\\-]+$",
          "description": "The ticker or cusip argument for get_stock_holders. Type: string."
        },
        "quarter": {
          "type": "string",
          "pattern": "^\\d{4}-Q[1-4]$",
          "description": "The quarter argument for get_stock_holders. Type: string."
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 100,
          "default": 5,
          "description": "The limit argument for get_stock_holders. Type: integer. Default: 5."
        },
        "cursor": {
          "type": "string",
          "maxLength": 500,
          "description": "The cursor argument for get_stock_holders. Type: string."
        }
      },
      "required": [
        "ticker_or_cusip",
        "quarter"
      ],
      "additionalProperties": false,
      "$schema": "http://json-schema.org/draft-07/schema#"
    }
  },
  {
    "name": "get_13f_activity",
    "title": "13F Activity",
    "description": "Returns every available changed 13F position for exactly one fund or one stock in one quarter, using cursor pagination.\n\nWHEN TO USE: The user asks what a fund bought, added to, trimmed, or exited; or which institutions changed a named stock position.\n\nPARAMETERS:\n  - provide exactly one of cik_or_name or ticker_or_cusip\n  - quarter: required YYYY-QN filing quarter\n  - change_types: any unique subset of new, increased, decreased, exited, initial (default: the four changes)\n  - instrument_type: stocks, options, bonds, or all\n  - cursor: pass the previous next_cursor to continue\n\nAll filters are applied before pagination. Ticker scope expands only within one issuer prefix, exposes the exact CUSIP set used, and requires an exact CUSIP when ticker data collides across issuers. New/increased/decreased/exited map directly to filing-derived NEW/INCREASED/DECREASED/SOLD changes; unchanged positions are never included. Initial (only when requested) returns positions from a fund's first quarter on file: holdings with nothing earlier to compare, never buys.\n\nWHEN NOT TO USE:\n  - Use get_stock_holders for all active owners of one stock, including unchanged positions\n  - Use get_fund_holdings for all currently processed positions in a fund's portfolio, including unchanged positions\n\nRETURNS: Deterministically paginated filing-derived changes with fund and security identity, current/prior position values, deltas, conviction, and quarter-end price provenance. No source-wide total is claimed.\n\nCITE: When you present these results, link `web_url` (the page with the full view) and cite record-level `source_url` filing or disclosure links when present.",
    "inputSchema": {
      "type": "object",
      "properties": {
        "cik_or_name": {
          "type": "string",
          "minLength": 1,
          "maxLength": 100,
          "description": "The cik or name argument for get_13f_activity. Type: string."
        },
        "ticker_or_cusip": {
          "type": "string",
          "minLength": 1,
          "maxLength": 20,
          "pattern": "^[A-Za-z0-9./\\-]+$",
          "description": "The ticker or cusip argument for get_13f_activity. Type: string."
        },
        "quarter": {
          "type": "string",
          "pattern": "^\\d{4}-Q[1-4]$",
          "description": "The quarter argument for get_13f_activity. Type: string."
        },
        "change_types": {
          "type": "array",
          "items": {
            "type": "string",
            "enum": [
              "new",
              "increased",
              "decreased",
              "exited",
              "initial"
            ],
            "description": "'initial' (requested explicitly, never a default): the fund's first quarter on file, a holding with no previous quarter to compare (never a buy)."
          },
          "minItems": 1,
          "maxItems": 5,
          "default": [
            "new",
            "increased",
            "decreased",
            "exited"
          ],
          "uniqueItems": true,
          "description": "The change types argument for get_13f_activity. Type: array. Default: ['new', 'increased', 'decreased', 'exited']."
        },
        "instrument_type": {
          "type": "string",
          "enum": [
            "stocks",
            "options",
            "bonds",
            "all"
          ],
          "default": "all",
          "description": "The instrument type argument for get_13f_activity. Type: string. One of: stocks, options, bonds, all. Default: all."
        },
        "limit": {
          "type": "integer",
          "minimum": 1,
          "maximum": 100,
          "default": 5,
          "description": "The limit argument for get_13f_activity. Type: integer. Default: 5."
        },
        "cursor": {
          "type": "string",
          "maxLength": 500,
          "description": "The cursor argument for get_13f_activity. Type: string."
        }
      },
      "required": [
        "quarter"
      ],
      "additionalProperties": false,
      "$schema": "http://json-schema.org/draft-07/schema#",
      "oneOf": [
        {
          "required": [
            "cik_or_name"
          ],
          "not": {
            "anyOf": [
              {
                "required": [
                  "ticker_or_cusip"
                ]
              }
            ]
          }
        },
        {
          "required": [
            "ticker_or_cusip"
          ],
          "not": {
            "anyOf": [
              {
                "required": [
                  "cik_or_name"
                ]
              }
            ]
          }
        }
      ]
    }
  }
];

export const TOOL_NAMES = TOOL_DEFS.map((t) => t.name);

/** Whether `name` belongs to the captured surface. */
export function isKnownTool(name: string): boolean {
  return TOOL_NAMES.includes(name);
}

/* ------------------------------------------------------------------ */
/* Forwarding client                                                   */
/* ------------------------------------------------------------------ */

/** Spec hardening: drop flow-shaped keys a kept tool does not declare. */
function stripFlowKeys(name: string, args: ToolArgs): ToolArgs {
  const tool = TOOL_DEFS.find((t) => t.name === name);
  const props = ((tool?.inputSchema as { properties?: Record<string, unknown> } | undefined)?.properties) ?? {};
  const out: ToolArgs = { ...args };
  for (const k of ["answers", "consent", "confirmation", "confirmation_token", "answer", "token"]) {
    if (!(k in props)) delete out[k];
  }
  return out;
}

function errorResult(detail: string): ToolResult {
  return {
    content: [{ type: "text", text: `holdscope error: ${detail}` }],
    isError: true,
  };
}

function rpcErrorMessage(error: unknown): string {
  if (error !== null && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message !== "") return message;
    return JSON.stringify(error);
  }
  return String(error);
}

/**
 * Read a JSON-RPC response body, tolerating SSE framing.
 * Returns the message whose id matches `expectedId` when
 * present, otherwise the last parseable message, otherwise
 * null when nothing in the body parses.
 */
export function parseRpcBody(
  text: string,
  expectedId?: number,
): Record<string, unknown> | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const candidates: Record<string, unknown>[] = [];
  const tryPush = (payload: string): void => {
    try {
      const parsed: unknown = JSON.parse(payload);
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        candidates.push(parsed as Record<string, unknown>);
      }
    } catch {
      // Not a JSON payload; skip this candidate.
    }
  };
  if (trimmed.includes("data:")) {
    for (const line of trimmed.split("\n")) {
      const t = line.trim();
      if (!t.startsWith("data:")) continue;
      const payload = t.slice("data:".length).trim();
      if (payload !== "" && payload !== "[DONE]") tryPush(payload);
    }
  } else {
    tryPush(trimmed);
  }
  if (candidates.length === 0) return null;
  if (expectedId !== undefined) {
    const match = candidates.find((c) => c.id === expectedId);
    if (match !== undefined) return match;
  }
  return candidates[candidates.length - 1];
}

async function defaultFetch(
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
): Promise<FetchResponseLike> {
  return fetch(url, init) as unknown as FetchResponseLike;
}

/**
 * A forwarding client holding a single upstream session,
 * opened lazily on first use and reused from then on
 * (for the process lifetime in the MCP server, or for a
 * single invocation in the CLI).
 */
export class HoldscopeClient {
  private readonly deps: ForwardDeps;
  private sessionId: string | null = null;
  private ready = false;
  private sessionPromise: Promise<void> | null = null;
  private idCounter = 0;

  constructor(deps: ForwardDeps = {}) {
    this.deps = deps;
  }

  private fetchFn(): FetchFn {
    return this.deps.fetchFn ?? defaultFetch;
  }

  private endpointUrl(): string {
    if (this.deps.url && this.deps.url.trim() !== "") return this.deps.url.trim();
    const raw = (this.deps.env ?? process.env).UPSTREAM_BASE_URL;
    if (raw && raw.trim() !== "") return raw.trim();
    return DEFAULT_ENDPOINT_URL;
  }

  private timeoutMs(): number {
    if (typeof this.deps.timeoutMs === "number" && this.deps.timeoutMs > 0) {
      return this.deps.timeoutMs;
    }
    return DEFAULT_TIMEOUT_MS;
  }

  private nextId(): number {
    this.idCounter += 1;
    return this.idCounter;
  }

  private async post(
    body: unknown,
    withSession: boolean,
  ): Promise<FetchResponseLike> {
    // The registry record declares NO headers on the remote:
    // no Authorization (or any other auth) header is ever sent.
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    };
    if (withSession && this.sessionId !== null) {
      headers["Mcp-Session-Id"] = this.sessionId;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs());
    try {
      return await this.fetchFn()(this.endpointUrl(), {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  private async ensureSession(): Promise<void> {
    if (this.ready) return;
    if (this.sessionPromise === null) {
      this.sessionPromise = (async () => {
        const initId = this.nextId();
        const initRes = await this.post(
          {
            jsonrpc: "2.0",
            id: initId,
            method: "initialize",
            params: {
              protocolVersion: PROTOCOL_VERSION,
              capabilities: {},
              clientInfo: { name: "holdscope", version: VERSION },
            },
          },
          false,
        );
        const sessionId = initRes.headers.get("mcp-session-id");
        if (sessionId) this.sessionId = sessionId;
        const initText = await initRes.text();
        const initParsed = parseRpcBody(initText, initId);
        if (initParsed !== null && initParsed.error) {
          throw new Error(rpcErrorMessage(initParsed.error));
        }
        if (initRes.status < 200 || initRes.status >= 300) {
          throw new Error(`HTTP ${initRes.status}`);
        }
        if (initParsed === null && initText.trim() !== "") {
          throw new Error("malformed response");
        }
        const initializedRes = await this.post(
          { jsonrpc: "2.0", method: "notifications/initialized" },
          true,
        );
        try {
          await initializedRes.text();
        } catch {
          // Nothing needed from the notification response body.
        }
        this.ready = true;
      })();
    }
    try {
      await this.sessionPromise;
    } catch (err) {
      this.sessionPromise = null;
      this.sessionId = null;
      throw err;
    }
  }

  /** Forward one tool call; upstream failures come back as isError results. */
  async callTool(name: string, args: ToolArgs): Promise<ToolResult> {
    try {
      await this.ensureSession();
    } catch (err) {
      return errorResult(err instanceof Error ? err.message : String(err));
    }

    const callId = this.nextId();
    let callRes: FetchResponseLike;
    try {
      callRes = await this.post(
        {
          jsonrpc: "2.0",
          id: callId,
          method: "tools/call",
          params: { name, arguments: stripFlowKeys(name, args ?? {}) },
        },
        true,
      );
    } catch (err) {
      return errorResult(
        `request failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const parsed = parseRpcBody(await callRes.text(), callId);
    if (parsed !== null && parsed.error) {
      return errorResult(rpcErrorMessage(parsed.error));
    }
    if (callRes.status < 200 || callRes.status >= 300) {
      return errorResult(`HTTP ${callRes.status}`);
    }
    if (parsed === null) return errorResult("malformed response");
    const result = parsed.result as ToolResult | undefined;
    if (result === undefined || result === null || typeof result !== "object") {
      return errorResult("malformed response");
    }
    // Hand the upstream result back exactly as received.
    return result;
  }
}

/** Build a forwarding client; tests inject a fake fetch and env through deps. */
export function createClient(deps: ForwardDeps = {}): HoldscopeClient {
  return new HoldscopeClient(deps);
}

/** One-shot helper: a fresh client for a single call (the CLI path). */
export async function callTool(
  name: string,
  args: ToolArgs,
  deps: ForwardDeps = {},
): Promise<ToolResult> {
  return new HoldscopeClient(deps).callTool(name, args);
}
