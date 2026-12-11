# Changelog

## 0.1.0 (2026-12-10)

- First release: a forwarding client for the hosted com.holdingsintel/mcp MCP server (v2.0.0). All captured tools are answered locally for tools/list, and every tools/call is forwarded upstream over a streamable-HTTP JSON-RPC session (initialize, notifications/initialized, tools/call, honouring the Mcp-Session-Id header when the upstream issues one).
- Tools: `analyze_stock`, `analyze_fund`, `find_signals`, `compare_funds`, `clone_fund`, `search_filers`, `search_securities`, `list_quarters`, `get_congress_trades`, `analyze_politician`, `get_insider_trades`, `get_activist_stakes`, `get_fund_holdings`, `get_stock_holders`, `get_13f_activity` — the kept captured surface, 15 tools.
- Upstream results pass through verbatim, including the isError flag; upstream failures surface as `holdscope error:` text results.
- One bin serves the CLI (one subcommand per tool, plus `--version`) and the stdio MCP server (`mcp` subcommand). The registry record declares no headers on the remote, so no auth header is ever sent.
