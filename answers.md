---
agent:
  instructions: "Use this search API to find relevant content across this site with keywords or natural-language queries, instead of crawling individual pages. Results are returned in Markdown."
  endpoint: "https://universalagents.ai/.well-known/search?q={query}"
  method: "GET"
  documentation: "https://developers.cloudflare.com/ai-search/how-to/search-for-agents/"
---

# Answers

> Plain answers to the questions businesses ask on the way to becoming agent-native: agents, playbooks, orchestration and control. From Universal Agents.

## Agents

### What does it mean for a business to be agent ready?

Agent readiness is a spectrum. Most businesses use AI for simple tasks: research, summarising data, drafting. Being agent ready means going further: multi-step reasoning, and agents that act within guardrails you have designed.

### Will AI agents replace my team?

No. Your people are the one thing nobody can copy. People stay in control: the agent flags what needs a person and leaves the decision to them.

### What happens to our AI setup when a new model comes out?

Your company brain is plain markdown, so it loads into any model. When the next GPT or Claude ships, the brain works unchanged. The model is rented; what persists is yours.

### What is a universal agent?

One orchestrator for every conversation and every channel. In Interplay, it reads your playbook, picks the right Living Blocks for the job and calls them. It flags what needs a person and leaves the decision to them.

## Playbooks and your company brain

### What is an AI playbook?

The judgment your agent works from on every turn. It holds your brand system (strategy, design and growth), your plays (how each job gets done) and the knowledge that ties them together.

### What is a play in a playbook?

A play is a method: how your organisation does a particular job. A playbook holds the plays by department, plus how you win new work and grow the work you have.

### What is the difference between a brain and a playbook?

The brain is the place; the playbook is what is in it. The brain is plain markdown in a private repository you control. It holds judgment, not data: client material stays where its access control lives.

### Can one playbook work in both Claude and ChatGPT?

Yes, because it is plain markdown in your own repository. Claude Code, ChatGPT, Codex, Interplay or a future tool can read it. Nothing in it belongs to one vendor.

### Who owns the playbook when the work is done?

You do. It sits in your own private repository, on open standards. You could stop working with Universal Agents tomorrow and the brain would keep working. You can copy it, extend it, or run it on any platform that reads markdown.

### What should stay out of an AI playbook?

Access rules and review gates: they enforce the playbook but are not part of it. Live systems such as SharePoint, the CRM and billing sit beside it, each with a short card saying what it is the authority on. Client material stays where it is.

### How do you keep an AI playbook up to date?

Let each part change at its own pace. Strategy is locked and rarely changes. Design changes need approval. For growth, the measures are agreed and the readings are live.

### How do we stop losing know-how when people leave?

Put it in one place every AI tool can read. Universal Agents' Agent Sprint sets up your company brain: a small, governed folder of markdown files that carries your identity and institutional knowledge across every platform and every change of model.

### How can a junior work the way our best strategist does?

Package the method. In Interplay, a Living Block is your skill, packaged so a coworker can do it the way you do, with the credit kept on it. It puts your best strategist's method in the hands of a junior on a Tuesday afternoon.

## Orchestration

### What is AI agent orchestration?

Deciding which knowledge, which engine and which runtime an agent uses, and under whose authority, then keeping a record of that decision. Storing knowledge is a separate job.

### Do we have to replace our tools to use agents?

No. Your company brain is plain files the tools you already use can read. Interplay, our product for creative agencies, plugs into your existing stack: it connects and converts, it does not replace. Fewer tools, not another tool.

### Where should our AI agents run?

Wherever suits you: your own cloud, or a managed service. Universal Agents plugs into whatever you run and takes no side on it.

### If Claude Code can already run agents, what is left to do?

Decide what they are pointed at. The more capable the runtime, the more valuable the layer that chooses the knowledge, the engine and the authority. Universal Agents works on that layer and leaves the runtime to the companies that build it.

## Control

### How do I control what an AI agent is allowed to do?

Set it action by action. Our Delegation Map gives each action a level, from 1 (the agent decides and tells you after) through 3 (it proposes, a person approves) to 7 (a person decides and acts). Anything not listed starts at 3. More on [our trust page](https://universalagents.ai/trust).

### What if an agent reads something it should not trust?

Raise the bar. Outside sources make the rules stricter, never looser. Once unknown material is involved, an action the agent could have taken alone needs a person's approval.

### What about agents that run when nobody is watching?

Treat anything a person starts and walks away from like a fully automatic job. It looks supervised, but it writes while no one is watching. Its changes should arrive as proposals, never as settled facts.

## What we offer

### What is an Agent Sprint?

Universal Agents' Agent Sprint opens a paid pilot. It turns your organisation's expertise into a company brain your AI tools can read, and you own the brain.

### How much does an Agent Sprint cost, and how long does it take?

It opens a paid pilot, inside one budget quarter: $24–28K for 8 to 10 weeks, depending on team size and speed of rollout. 50% at pilot start, the rest trailed monthly.

### What is Interplay?

Interplay is for independent creative agencies. It is your agency's living library and playbook, with one universal agent that understands your business. It puts your people's best work in everyone's hands.

## Who stands behind these answers

Our MCP server gives AI assistants these same kinds of answers. Every reply names its authors, the one person accountable for it, and what an agent may do with it. This is the card the server publishes about itself:

```json
// universalagents.ai/.well-known/mcp/server-card.json (trimmed)
{
  "name": "universal-agents",
  "description": "Universal Agents helps businesses become agent-native. Ask what we offer, our pricing, and common questions; draft an intro email. Read-only, no sign-in.",
  "url": "https://universalagents.ai/mcp",
  "authentication": "none",
  "tools": [
    "about_universal_agents",
    "get_pricing",
    "answer_faq",
    "request_intro"
  ],
  "trust": {
    "accountable": {
      "name": "Stu Amos",
      "title": "Founder, CEO"
    },
    "reads": "Public marketing information only: https://universalagents.ai/llms.txt.",
    "stores": "Nothing a caller sends is stored, except one line per tools/call in the runtime log: the tool name, the client name and version given at initialize, the outcome and the time.",
    "attestations": {
      "held": [],
      "statement": "None held: no SOC 2, ISO 27001 or similar certification or audit."
    },
    "signed": "Nothing is signed: not the server card, the ARD manifest or the replies.",
    "page": "https://universalagents.ai/trust"
  }
}
```

The full account, including what we do not hold, is on [our trust page](https://universalagents.ai/trust).

## Ask us

Not answered here? Email [hello@universalagents.ai](mailto:hello@universalagents.ai), or let your AI ask us directly at [universalagents.ai/mcp](https://universalagents.ai/mcp).
