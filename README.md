# holdscope

SEC filings intelligence: 13F, insider, activist and congressional trade data. holdscope is a local forwarding client for the hosted MCP service at mcp.holdingsintel.com: it answers `tools/list` on your own machine from the captured tool definitions and forwards every call to the service, returning the answers exactly as they come back. Verdicts and ratings are the vendor's synthesis of public filings; they are not investment advice or official determinations.

## The tools

- **`analyze_stock`** — Returns the Smart Money Verdict for a single stock: a synthesized signal from 13F institutional positioning, Form 4 insider trades, 13D/13G activist filings, and STOCK Act congressional trades. Required: `ticker_or_cusip`.
- **`analyze_fund`** — Returns a filing-bound hedge-fund profile with current rating, DNA, and tracked-holdings in-profit enrichment when available. Required: `cik_or_name`.
- **`find_signals`** — Screens for stocks or fund moves matching a signal type. Required: `type`.
- **`compare_funds`** — Side-by-side comparison of 2-3 hedge funds on one real common 13F quarter: holding overlap (Jaccard similarity), DNA similarity, ratings, win rates, and common holdings. Required: `funds`.
- **`clone_fund`** — Backtests a disclosed hedge-fund cloning strategy across completed 13F disclosure intervals without look-ahead. Required: `cik_or_name`.
- **`search_filers`** — Searches funds by name and returns canonical CIKs for discovery or disambiguation. Required: `query`.
- **`search_securities`** — Searches stocks by ticker or company name and returns canonical security identities. Required: `query`.
- **`list_quarters`** — Returns every processed 13F quarter with reported and prior-quarter filer counts, a default_ready selection heuristic, and whether the current caller can access that quarter.
- **`get_congress_trades`** — Returns official financial disclosures from Congress and the OGE executive-branch feed.
- **`analyze_politician`** — Returns a single politician's profile, trading performance, and notable trades, based on their official financial disclosures. Required: `member`.
- **`get_insider_trades`** — Returns completed current corporate-insider non-derivative Form 4 transactions filed since August 24, 2026.
- **`get_activist_stakes`** — Returns SEC Schedule 13D/13G large-ownership filings.
- **`get_fund_holdings`** — Returns all disclosed positions currently processed for a hedge fund and quarter, paginated. Required: `cik_or_name`.
- **`get_stock_holders`** — Returns every available active cash-equity 13F holder position for one stock and one quarter, using cursor pagination. Required: `ticker_or_cusip`, `quarter`.
- **`get_13f_activity`** — Returns every available changed 13F position for exactly one fund or one stock in one quarter, using cursor pagination. Required: `quarter`.

## Install and run

As an MCP server via npm:

```bash
npx -y @reneturcios/holdscope mcp
```

MCP client configuration:

```json
{
  "mcpServers": {
    "holdscope": {
      "command": "npx",
      "args": ["-y", "@reneturcios/holdscope", "mcp"]
    }
  }
}
```

As a container:

```bash
docker run -i ghcr.io/cloudcorprecords/holdscope
docker run --rm ghcr.io/cloudcorprecords/holdscope analyze_stock '<json-args>'
```

## CLI

One binary serves both the command line and the MCP server. Each tool is a subcommand taking a single JSON string with that tool's arguments:

```bash
holdscope analyze_stock '{"ticker_or_cusip":"test ticker or cusip"}'
holdscope analyze_fund '{"cik_or_name":"test cik or name"}'
holdscope --version
```

Exit codes: `0` when the forwarded call succeeds, `1` when the upstream result is an error, and `2` for usage problems such as an unknown subcommand or a malformed JSON argument.

## Configuration

- `UPSTREAM_BASE_URL` — Overrides the upstream endpoint. The default is the pinned hosted endpoint, `https://mcp.holdingsintel.com/sse`. (The override variable is a reconstruction added by this rebuild.)

The upstream registry record declares no headers on its remote, so holdscope sends no authentication header of any kind — the calls are keyless.

Upstream failures — a JSON-RPC error from the service, a non-2xx response, an unreadable body, or a request that fails outright — are reported to the caller as an error result whose text starts with `holdscope error:`.

## How forwarding works

The first forwarded call opens a session: an `initialize` request (protocol version `2025-03-26`), followed by a `notifications/initialized` notification, then the `tools/call` itself. If the service answers the initialize request with an `Mcp-Session-Id` header, that value is carried on every later request, and the open session is reused for the rest of the process. Replies are accepted either as plain JSON or as server-sent events. Successful results pass through verbatim, including any `isError` flag and any extra fields the service includes. The kept captured surface is 15 tools.

## Development

```bash
npm install
npm run build   # tsc -> dist/ (dist/cli.js is the bin)
npm test        # tsx --test test/*.test.ts — stubbed upstream, no network
npm run dev     # run the CLI from source
```

The test suite checks the served tool list against the captured fixture, exercises the session handshake and its reuse, asserts that no `Authorization` header is sent under any environment, and verifies that arguments go upstream untouched and results come back untouched.

## License

MIT — see `LICENSE`. Copyright (c) 2026 Rene Turcios.
