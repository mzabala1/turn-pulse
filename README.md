# turn-pulse

A Claude Code mod that draws a session pulse panel in the band right above the prompt box:

```
Turn 7         7D ●•••••••••     5H ●●●●●●●●••     WARM 58:17 ✓     ctx 13%
114 tok/s      12% · 22h 35m     77% · 3h 45m      cache 1h         ●•••••••••
```

| Field | Meaning |
| --- | --- |
| **Turn N** | Main-thread turns since the session started (or since the last `/clear`). Subagents don't count. |
| **tok/s** | Output tokens per second for the current or latest turn, measured from the first streamed chunk to the end of each request. |
| **7D / 5H** | Weekly and 5-hour usage limits (on a subscription), with the time until each resets. Green below 50 %, amber below 80 %, red above. |
| **Cache** | `WARM mm:ss` while the prompt cache is still alive, counting down to expiry; `COLD` once it has expired (the next message resends and rewrites the whole context). `✓` / `✗` shows whether the latest request read from the cache. The TTL (`5m` or `1h`) is inferred from how the latest request wrote to the cache. |
| **ctx %** | Share of the context window used by the latest request; amber from 65 % and red from 85 %. |

The countdown refreshes every second, and every model response restarts the TTL. The desktop app and wide terminals get the two-row panel; mobile and narrow terminals get a single line. The 7D/5H limits only appear when the API reports them (on a subscription), and the panel steps aside while a survey occupies the band.

`/turn-pulse` prints the same data as text, plus which events the mod has seen, for diagnostics.

## Installation

From the prompt of a Claude Code session:

```
/plugin install turn-pulse --marketplace mzabala1/turn-pulse
```

Answer `y` to add the marketplace and pick an install scope.

From a shell:

```
claude plugin marketplace add mzabala1/turn-pulse
claude plugin install turn-pulse@turn-pulse
```

From a local copy of this folder:

```
claude plugin marketplace add <path-to-this-folder>
claude plugin install turn-pulse@turn-pulse
```

## Development

```
claude plugin validate .
claude plugin test .
```

MIT licensed.
