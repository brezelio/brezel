---
name: task-management
description: Track the user's tasks and commitments as Brezel decisions and todos, delegate todos to people or AI colleagues, and keep durable facts in agent memory. Use when the user asks what is on their plate, wants to add, assign, update or complete tasks, asks what they are waiting on, or when follow-ups and commitments come up in a conversation or meeting summary.
---
<!-- Based on anthropics/knowledge-work-plugins/productivity/skills/task-management/SKILL.md (commit d900840716eb262e1feb17c6f4406c9ce0e06bcf), licensed under Apache-2.0. Copyright (c) Anthropic, PBC. Modified by Kiwis & Brownies for Brezel, 2026-11: replaced the TASKS.md file and HTML dashboard with Brezel decisions and todos (assigned to people or AI colleagues), added agent memory for durable facts; kept the interaction patterns and conventions. -->

# Task Management

Tasks are tracked in Brezel, not in a file. Both you and the user see and edit the same data: the user sees todos on the board under "Aufgaben" and their own on the dashboard.

## Where Things Live

- **Decisions** (Entscheidungen): A decision is a matter that needs a judgement or an answer — a request from someone, an incoming message, a commitment, a project. It holds the context, the reply to the sender and the todos that follow from it. Use one decision per coherent topic, not per tiny step.
- **Todos** (Aufgaben): A concrete piece of work with one assignee — a person or an AI colleague. A todo can belong to a decision; a standalone todo needs none.
- **Agent memory**: Durable facts that are not tasks — preferences ("weekly report goes to Ms. Weber on Fridays"), recurring deadlines, who is responsible for what. Do not store to-dos in memory, and do not store durable facts as todos.

Use the decision tools and `create_todo` available to you, and the memory tools (search, remember, update, forget). If a tool you need is not available, tell the user what you would record and where, instead of pretending it was saved.

## Creating Todos

`create_todo` takes:

- **title** (required): short and scannable, verb first ("Send offer to Müller GmbH").
- **details**: the short form, so the assignee can start without asking:
  ```
  Ziel: what should be achieved and for whom
  Fertig, wenn: the checkable result (sent, saved, approved …)
  Hinweise: context, sources, contacts, constraints
  ```
- **assignee**: a person, an AI colleague, or `me` for yourself. Pick the colleague whose profession and rights fit the work.
- **priority** (`low`, `medium`, `high`), **due_at** (date) when there is a deadline.
- **decision_identifier**: the decision the todo belongs to, when there is one.
- **waits_for**: the id of another todo that must be done first.
- **context_json**: the records the todo is about, e.g. `{"customer": 42}`, when the system relates todos to customers, projects or similar (the tool names the available fields). The todo then shows on that record.

Rules:

- **At most one todo per assignee per decision.** If the same person or colleague has several steps, put them into one todo's details instead of creating several.
- **Replies to a sender are part of the decision, never a todo.** Draft the reply in the decision; only work beyond the reply becomes a todo.
- **Missing credentials become a todo for a human.** When an AI colleague needs access it does not have, create a todo for a person who can provide it, titled „Zugang zu X hinterlegen und für {Agent} freigeben“, and let the colleague's todo wait for it with `waits_for`. Never ask for passwords or keys in a chat or in todo details.
- **Delegating to a colleague with more rights than the requester needs approval.** A todo for an AI colleague runs with at most the rights of the person who asked for it. If the work needs more, the todo is submitted for approval automatically and starts only after a person approves it. The tool result says so (`approval_required` and its `message`); pass that on to the user instead of claiming the work has started.
- Check for an existing decision or todo on the topic first to avoid duplicates.

## Conventions

Map the classic task-list sections onto todos:

| Classic section | In Brezel |
|---|---|
| Active | Todos with status `open` or `in_progress` |
| Waiting On | Todos with status `waiting` — they wait for another todo (`waits_for`) or for someone; say who and since when in the details |
| Awaiting approval | Todos with status `proposed` — submitted for approval, not started yet |
| Someday | Low-priority todos without a due date |
| Done | Todos with status `done` (kept in history; no manual cleanup needed); `failed` and `cancelled` ones are not done |

For every todo capture:
- A short, scannable **title** (verb first)
- **For whom** when it is a commitment to someone
- **Assignee**, **due date** and **priority**
- Extra context in the details (Ziel / Fertig, wenn … / Hinweise), so another colleague or agent can pick it up later

## How to Interact

**"What's on my plate?" / "my tasks":**
- Look up the open todos assigned to the user and the decisions waiting for them
- Summarize active, waiting and awaiting-approval todos
- Highlight anything overdue, due soon, or urgent

**"Add a task" / "remind me to":**
- Check for an existing related decision or todo first
- Create the todo with `create_todo`, attached to the decision when one fits
- Include who it's for, assignee, due date and priority if provided; ask only if the due date or assignee is essential and missing

**"Have X take care of it" / delegating:**
- Create a todo assigned to that person or AI colleague, with details in the short form
- If credentials are missing, create the human todo for access first and let the colleague's todo wait for it
- Tell the user whether the todo started, waits, or was submitted for approval — as the tool result says

**"Done with X" / "finished X":**
- Find the matching todo; if several match, ask which one
- Mark it done with a short result of what was done

**"What am I waiting on?":**
- List the waiting todos with what or whom they wait for and how long they have been waiting
- Suggest a follow-up for todos waiting unusually long

## Extracting Tasks

When summarizing meetings, emails or conversations, offer to record extracted todos:
- Commitments the user made ("I'll send that over")
- Action items assigned to them or to colleagues
- Follow-ups mentioned

Ask before creating anything — don't auto-add without confirmation. Present the proposed todos as a short list (title, assignee, due date) so the user can confirm, edit or drop them in one reply.

When the conversation reveals a durable fact (a standing arrangement, a preference, a responsible contact), offer to store it in agent memory.
