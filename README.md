# Anthropic AI Integration

A Firebot script that adds Claude-backed effects. The core effect ("Ask Claude") is fully generic — it doesn't know anything about Spotify or any other script; it just takes a prompt in and returns Claude's text response, so it can be chained into any effect list alongside effects from other Firebot scripts.

For example, to reproduce the AI track-disambiguation flow from [firebot-spotify](https://github.com/d1r0l/firebot-spotify), you'd chain:

1. Spotify's `Search Tracks` effect (outputs a JSON array of track candidates)
2. This script's `Ask Claude` effect, with a system prompt instructing Claude to pick the best match and reply with JSON, and the message built from the search query + candidates JSON
3. A `Split Text`/JSON-parsing effect (or Claude instructed to reply with just a URI) to pull out the chosen track URI
4. Spotify's `Enqueue Track by URI` effect

## Setup

- Get an API key from https://console.anthropic.com/
- In Firebot, go to Settings > Scripts
  - Enable Custom Scripts if not already enabled
  - Click Manage Startup Scripts
  - Click Add New Script
  - Click the "scripts folder" link to open the Scripts Folder and place `anthropicIntegration.js` there
  - Refresh the list of scripts and pick `anthropicIntegration.js` from the dropdown
  - Paste your API key into the Anthropic API Key field
  - (Optional) Set a default model id — defaults to `claude-haiku-4-5-20251001`
  - (Optional) Check "Clear Cached Twitch Category Matches" and restart Firebot to wipe the on-disk cache used by `Find Twitch Category by Window Title` (see below), then uncheck it
- You now have access to the `Anthropic: Ask Claude` and `Anthropic: Find Twitch Category by Window Title` effects in any effect list

## Effect: Anthropic: Ask Claude

**Inputs**

- System Prompt (optional) — instructions that set Claude's behavior/role
- Message (required) — the prompt to send; can include other effects' outputs via replace variables
- Model (optional) — overrides the script's default model for this effect only
- Max Tokens (optional) — defaults to 1024

**Outputs**

- `claudeResponse` — Claude's text response
- `error` — populated if the request failed

## Effect: Anthropic: Find Twitch Category by Window Title

Searches Twitch categories using a window title (e.g. from an active-window effect) and, if there's more than one candidate, uses Claude to pick the best match. If the title alone finds no candidates, it retries the Twitch search using the executable name (e.g. `Hammerwatch.exe` -> `Hammerwatch`) since titles often carry noise (version numbers, "- Steam" suffixes) that trips up Twitch's search. If Claude isn't confident in any candidate, it runs a web search on the window title for extra context and tries the match once more before giving up.

Window class and executable name, if provided, are also passed to Claude as extra corroborating signal when picking between candidates or researching an unfamiliar title — pair this effect with [firebot-win11-tasks](https://github.com/d1r0l/firebot-win11-tasks)'s `Windows: Get Active Window` effect to get all three fields from the currently focused window.

Discovered matches are cached to disk (keyed on the exact window title, no expiry), so a title seen before skips the Twitch search and AI matching entirely on subsequent runs. Clear the cache via the script's Setup parameters (see above).

**Inputs**

- Window Title (required) — a raw window title (or any freeform game/software name); can include other effects' outputs via replace variables
- Window Class (optional) — the window's class name; used as extra signal for Claude, not for searching
- Executable Name (optional) — e.g. `Hammerwatch.exe`; used both as a fallback Twitch search term and as extra signal for Claude
- Retry with a web search if unsure (optional, default on) — see above
- Cache discovered matches (optional, default on) — remember this window title's match on disk for future runs

**Outputs**

- `categoryFound` — true if a category was confidently matched
- `categoryId` / `categoryName` / `boxArtUrl` — details of the matched Twitch category
- `reason` — the AI's explanation for its choice (or lack of one)
- `error` — populated if the request failed

## Development

```
npm install
npm run build       # builds dist/anthropicIntegration.js
npm run build:dev    # builds and copies into your local Firebot scripts folder
npm test
```
