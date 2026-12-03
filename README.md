# turn-pulse

A Claude Code mod that draws a session pulse panel in the band right above the prompt box.

In the **Claude Code desktop app** (Code tab):

![turn-pulse in the Claude Code desktop app](docs/desktop.png)

## Where it runs

| Surface | What you see |
| --- | --- |
| **Desktop app** (Code tab) | The two-row panel shown above, with colored dots and a live countdown. |
| **Terminal** (`claude` CLI), 70+ columns | The same two-row panel, drawn with terminal text. |
| **Mobile and narrow terminals** | A single line: `Turn 7 · 114 tok/s · 7D 12% · 5H 77% · WARM 58:17 ✓ (1h) · ctx 13%` |

## Fields

| Field | Meaning |
| --- | --- |
| **Turn N** | Main-thread turns since the session started (or since the last `/clear`). Subagents don't count. |
| **tok/s** | Output tokens per second for the current or latest turn, measured from the first streamed chunk to the end of each request. |
| **7D / 5H** | Weekly and 5-hour usage limits (on a subscription), with the time until each resets. Green below 50 %, amber below 80 %, red above. |
| **Cache** | `WARM mm:ss` while the prompt cache is still alive, counting down to expiry; `COLD` once it has expired (the next message resends and rewrites the whole context). `✓` / `✗` shows whether the latest request read from the cache. The TTL (`5m` or `1h`) is inferred from how the latest request wrote to the cache. |
| **ctx %** | Share of the context window used by the latest request; amber from 65 % and red from 85 %. |

The countdown refreshes every second, and every model response restarts the TTL. The 7D/5H limits only appear when the API reports them (on a subscription), and the panel steps aside while a survey occupies the band.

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
