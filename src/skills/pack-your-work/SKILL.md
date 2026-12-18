---
name: pack-your-work
description: Get a person ready to move to a new assistant, such as Interplay or the one their agency or company is bringing in, by packing up how they work. Use it whenever someone mentions moving, switching or getting set up in another assistant or tool, asks you to bring their stuff, work, projects or skills over, asks what you know about how they work so they can take it with them, or wants to export their instructions or memory. It writes their instructions and memory word for word, finds the jobs they repeat, writes each method as a skill with no client named, and files each client's work apart, in one Markdown file they check and download.
---

# Pack your work

*So your next assistant knows how you work on day one.*

Write one Markdown file, laid out like `assets/pack.md`. Nothing leaves this chat until the person downloads it. Put every word-for-word text in a fenced block.

## First, ask three things in one message

If your app can ask with choices, offer them: teams to pick from, and what you found as items to tick. Leave name and role free.

1. **Who you are at work:** name, role, and team (strategy, creative, media, client engagement, data…).
2. **What to bring:** everything, or only some projects, clients or methods. Offer to look first and suggest.
3. **Where it's going,** if they know.

If they say "just do it", go ahead.

## Then pack, in this order

1. **About me.** Their instructions and your memory of them, **word for word, exactly as stored.** Then how they like answers, what they push back on, what they keep asking for. Mark each of these lines "stated by me" or "inferred", and give the evidence for an inferred one ("in 9 chats since March"). Under 5,000 characters, most important first. Your memory is saved as topics and you may not hold them all: if they can, ask them to export it (Settings › Your Claude › Export memory) and attach the file, then copy each topic from it. Otherwise mark what you write "as recalled, may be incomplete".
2. **The jobs I do again and again.** First check you can search past chats. If you can't, say why (memory off for this chat, search off in settings, or turned off by their organisation) and how to turn it on, and count nothing from memory alone. For each job, in agency words (a go-to-market plan, a monthly media report, a persona): how often, for which clients, and when last. Count only what you found.
3. **My methods.** Each job they repeat, written as a skill: a short name, when to use it, the standing instructions word for word, the inputs that change each time, the steps, and what good looks like (their standards, and corrections they gave more than once). **Name no client in a method,** not even in its inputs or steps: write "the client", so a coworker can run it for another. Copy any saved skill or saved prompt in whole, exactly as written: if it names a client, say so in your summary and let them decide, but don't change it. A saved skill can carry files the text doesn't: ask them to download it too (in their skills list, … › Download).
4. **My clients' work,** apart from the methods. For each client: where it stands (only what still stands, never a decision later reversed), the sources (name, link, what was taken from it, never the contents), the files made (each marked final or replaced), what each chart or visual in a final file shows, in words and numbers, and the next three steps.
   Under Files made, also list the docs, decks and sheets they made in this app (their artifacts). Mark every source and file by where it lives: "lives in SharePoint, link carried" (or Drive, the web…), or "only here" when it was uploaded to or made in this chat or project and you know of no other copy.
5. **Left out:** what you didn't bring, and why. Name anything personal only by its kind ("one personal chat"), never what it was about.

**Projects.** Outside a project you can't see its chats or files. List the projects you know of under Left out, and tell them to open each one they want and say "pack this project". In a project, write `pack-<project>.md` with only the project's own instructions and memory word for word, then My methods and My clients' work.

## Before they download

Summarise each part as items they can keep or strike (as choices, if your app can), and what's left out. Ask them to strike anything they don't want to bring, and **wait for their answer before you save.** Then save `pack.md`. If you can make files, put every "only here" file you can reach into `pack-files.zip` beside it, and list the ones they must download themselves. They give it all to the new assistant. In Interplay, they drop them on Home.

## Limits

- **Only what you hold.** Say where you're unsure. Never invent a preference, a job, a count or a client.
- **Work only.** Leave out anything personal, unless they ask for that item by name.
- **No secrets.** Never write a password, key or token into the pack, even one you saw.
- **No one else's words.** Name coworkers and client contacts by role. Bring what stands, not the chats.
- **The person decides** what goes, and where.
