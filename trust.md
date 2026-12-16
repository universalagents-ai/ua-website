---
agent:
  instructions: "Use this search API to find relevant content across this site with keywords or natural-language queries, instead of crawling individual pages. Results are returned in Markdown."
  endpoint: "https://universalagents.ai/.well-known/search?q={query}"
  method: "GET"
  documentation: "https://developers.cloudflare.com/ai-search/how-to/search-for-agents/"
---

# Trust: who stands behind the Universal Agents MCP server

> Who is accountable for https://universalagents.ai/mcp and for each kind of answer it gives, what the `provenance` on its replies means, and what we do and do not hold.

## The server

- Endpoint: https://universalagents.ai/mcp, streamable-http, read-only.
- Operator: Universal Agents (Universal Agents Inc.), https://universalagents.ai.
- Accountable: Stu Amos (Founder, CEO), hello@universalagents.ai
- Code authors: Stu Amos (Founder, CEO), Mathew Wendell (Co-founder, COO), Ingo Eichhorst (CTO), Mario Jembrih (Systems Architect)

## The people

- Stu Amos, Founder, CEO. Accountable for the server, its code, and its product and guidance answers; code author; product and guidance answer author.
- Mathew Wendell, Co-founder, COO. Author of, and accountable for, pricing answers; product answer author; code author.
- Ingo Eichhorst, CTO. Code author.
- Mario Jembrih, Systems Architect. Code author.

## Each answer type

### `code`

The server and its code, and the reply it gives when no answer matches a question.

- Authors: Stu Amos (Founder, CEO), Mathew Wendell (Co-founder, COO), Ingo Eichhorst (CTO), Mario Jembrih (Systems Architect)
- Accountable: Stu Amos (Founder, CEO)
- Source: the server's own code.
- `agent_may`: level 3, Consult. Nothing was answered. The agent may suggest a listed question or the contact; the person decides.

### `pricing`

Answers that quote a price.

- Authors: Mathew Wendell (Co-founder, COO)
- Accountable: Mathew Wendell (Co-founder, COO)
- Source: universalagents-ai/ua-brain, governance/pricing-rules.md, effective 2026-09-28
- `agent_may`: level 1, Tell. Quote as stated, with the ranges and what they depend on. Any discount, custom quote, design-partner or contract term is level 7, Hands Off: it goes to the accountable person via the contact.

### `product`

Answers about Universal Agents from llms.txt that quote no price.

- Authors: Stu Amos (Founder, CEO), Mathew Wendell (Co-founder, COO)
- Accountable: Stu Amos (Founder, CEO)
- Source: universalagents-ai/ua-brain, knowledge/01-products-commercial/interplay-lexicon.md, effective 2026-09-28
- `agent_may`: level 1, Tell. Restate as given. Nothing is presented as shipping unless the answer states it.

### `guidance`

Answers from the public answers page that quote no price.

- Authors: Stu Amos (Founder, CEO)
- Accountable: Stu Amos (Founder, CEO)
- Source: https://universalagents.ai/answers, effective 2026-12-16
- `agent_may`: level 1, Tell. Restate as given, with the page. It is general guidance, not advice on one person's situation.

## The fields on every reply (`provenance_schema` 2)

- `provenance`: Once per reply: one entry for each answer type in it. An entry has answer_type (pricing, product or guidance; code when no answer matched); authors, each with name and title (none when no answer matched); the one accountable person, with name and title; the source (a public page, or a ua-brain repo and path) and the date it took effect; and agent_may.
- `agent_may`: In each provenance entry: what an agent may do with those answers unsupervised, as level, label and note. The level is on the Delegation Map Trust Scale, 1 Tell to 7 Hands Off.
- `answer_type`: On each answer: which provenance entry stands behind it.
- `contact`: Once per reply: where to ask what the answers do not cover.

agent_may is a level on the Delegation Map Trust Scale (ua-brain governance/delegation.md), from 1 Tell to 7 Hands Off. These are the levels this server uses.

- 1 Tell: The agent may pass the answer on as stated, without asking anyone.
- 3 Consult: The agent may propose; the person decides and acts.
- 7 Hands Off: The agent does not act: the matter goes to the accountable person via the contact.

## What we hold, and what we do not

- Auth: none — public information only, by design
- Attestations: None held: no SOC 2, ISO 27001 or similar certification or audit.
- Signatures: Nothing is signed: not the server card, the ARD manifest or the replies.
- Identity: `did:web:universalagents.ai`, with its DID document at https://universalagents.ai/.well-known/did.json. did:web ties this identity to control of the domain: resolving it fetches the DID document from the domain over HTTPS. It proves nothing more: nothing is signed with its key yet.
- Reads: Public marketing information only: https://universalagents.ai/llms.txt and https://universalagents.ai/answers.
- Stores: Nothing a caller sends is stored, except one line per tools/call in the runtime log: the tool name, the client name and version given at initialize, the outcome and the time.
- Arguments: The question in a call is never logged. The server sends nothing.

## Machine-readable

- Server card: https://universalagents.ai/.well-known/mcp.json, also at https://universalagents.ai/.well-known/mcp/server-card.json. Its `trust` block carries the server, the fields and what is held; each reply carries its own `provenance`.
- ARD manifest: https://universalagents.ai/.well-known/ard.json
- DID document: https://universalagents.ai/.well-known/did.json
- Contact: hello@universalagents.ai
