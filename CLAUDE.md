# CLAUDE.md

This file provides guidance to Claude Code when working with code in this repository.

## Rules
- It is 2026!
- Make only what was asked for. Changes should be as small as possible.
- If possible spot and delete functions or code-lines that are no longer needed.

## Project Overview

Universal Agents marketing website: two static pages with GSAP-powered animations, plus an agent layer (llms.txt, markdown mirrors, an MCP server, an AI-crawler log).

## Tech Stack
- Plain HTML pages built from `src/pages/` + `src/partials/` by `node build.mjs` into the root `index.html` / `interplay.html` (edit `src/`, never the built files)
- GSAP 3.14.1 (CDN: gsap, ScrollTrigger, CustomEase, SplitText)
- Lenis 1.18 (smooth scroll, CDN)
- No framework or bundler. npm only for the two Vercel functions' dependencies (`@vercel/blob`, `@vercel/functions`)
- Deployed by Vercel from GitHub: a merge to `main` deploys production; every PR gets a preview

## Brand Tokens
```css
--ua-mint: #3FFF8C;
--ua-pink: #FF69BA;
--ua-blue: #25B1FF;
--ua-black: #0a0a0a;
--ua-dark-gray: #333333;
--ua-gray: #787878;
--ua-white: #ffffff;
```

## Fonts
- GeistMono (Regular 400, Bold 700) — local files in `assets/fonts/`
- Font stacks: `'GeistMono', monospace` for both display and body

## Design System (Osmo Supply)
- Fluid scaling system from [Osmo Supply](https://osmo.supply/)
- `--size-font` computed from container width for fluid typography
- Type scale: `--text-display`, `--text-heading`, `--text-title`, `--text-body`, `--text-label`
- 4 breakpoints: Desktop (1440), Tablet (834), Mobile Landscape (550), Mobile Portrait (390)
- Grid: 12→6→4→4 columns across breakpoints

## Animation Patterns
- **Loader**: GSAP timeline — bar fill + wordmark clip-path reveal + mint flash transition
- **Word reveal**: `[data-word-reveal]` — SplitText word-by-word with GSAP `yPercent`
- **Scroll reveal**: `[data-reveal]` — fade+translate on scroll via ScrollTrigger
- **Parallax**: `[data-parallax="trigger"]` — data-attribute driven, responsive breakpoint disabling
- **Logomark theme**: Auto-switches `is--dark` class when over `[data-theme="light"]` sections
- **Reduced motion**: All animations respect `prefers-reduced-motion: reduce`

## Easing Tokens
```css
--ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1);
--ease-out-quart: cubic-bezier(0.25, 1, 0.5, 1);
--ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
```

## File Structure
```
src/pages/          # Page sources: markup, styles, scripts (edit these)
src/partials/       # Nav, footer, wordmark, spliced in by build.mjs
index.html, interplay.html  # Built output (committed; Vercel serves the repo root)
llms.txt            # The agent summary; the MCP server's facts, prices and FAQ are read from it
index.md, interplay.md      # Markdown mirrors of the pages (served on Accept: text/markdown)
src/answers.md      # The /answers page, and the MCP server's guidance answers
api/mcp.mjs         # MCP server at /mcp: one tool, ask_universal_agents
api/mcp-beta.mjs    # Beta for invited testers at /mcp/beta: /mcp plus the "Teach Claude your writing style" skill, prompt and note
src/skills/         # Skills the beta serves over MCP (lib/skill.mjs reads them). Not the published .well-known/agent-skills/
lib/ask.mjs         # What it can answer and how a question is matched (tests/ask.test.mjs holds the question table)
api/agent-traffic.mjs, api/cron-agent-traffic.mjs, lib/agent-traffic.mjs  # AI-crawler log + daily report
middleware.js       # Markdown negotiation + AI-crawler sightings
.well-known/        # mcp.json server card, mcp-registry-auth key; ard.json, ai-catalog.json, api-catalog,
                    #   agent-skills/index.json (written by build.mjs); agent-skills/<name>/SKILL.md (hand-written)
assets/webmcp.js    # WebMCP tools in the browser, written by build.mjs from the MCP server's TOOLS
server.json         # The official MCP registry entry
scripts/agent-check.py      # Agent-readiness check: python3 scripts/agent-check.py https://universalagents.ai
assets/fonts/, assets/svg/, assets/video/
```

## Agents read this site too
- Prices and product wording come from ua-brain (the price card in `governance/pricing-rules.md`, the Interplay lexicon). When they change, update `llms.txt` (the MCP server follows) and the JSON-LD offers on `/interplay`; `agent-check` check 8 fails if JSON-LD prices disagree with `llms.txt`.
- The bar for the site's agent standards is Cloudflare's scan (isitagentready.com, or `POST https://isitagentready.com/api/scan`
  with `{"url": "https://universalagents.ai"}`), not a list of our own. `tests/agent-standards.test.mjs` guards what we publish for it.
  Publish only what is real: no A2A card or OAuth metadata for things the site doesn't have.
- `agent-check` is our own older regression check: run it after a deploy too.

## Conventions
- All styles are in `<style>` in `<head>` — no external CSS files
- All scripts are in `<script>` before `</body>` — no external JS files
- CSS custom properties for all design tokens (colors, spacing, typography, easing, durations)
- BEM-ish class naming: `.section__element.is--modifier`
- Accessibility: skip link, `sr-only`, `aria-label`, semantic HTML
- SVG shared via `<symbol>/<use>` pattern

## Deployment
- Vercel static deployment (no build step)
- Project: `ua-website` (already linked)
- Deploy: `vercel` or `vercel --prod`

## Git Conventions
- Write commit messages thinking "This commit will..." then use that verb
- Format: `<Verb> <what it does>` (e.g., `Add nav section`, `Fix mobile hero sizing`)
- Branch naming: `feature:description`, `fix:description`
