# MatchMax subagents — maintenance guide

Read-only subagent definitions. The main agent dispatches them; **all edits stay with
the main writer** (concurrent-session hazard). Each agent's prompt embeds repo
conventions that live in memory, not in code, so fresh subagents don't violate them.

## Self-improvement protocol

The main agent maintains these files continuously — this is not "set up once". After
ANY dispatch, if an agent's output was wrong, incomplete, noisy, or needed inline
corrections in the dispatch prompt:

1. **Fold the lesson in.** Append a dated line under `## Lessons` in that agent's file.
   Durable rules get promoted into the body of the prompt; one-off context gets
   deleted later. Keep lessons terse — the file is the agent's system prompt.
2. **Promote repeated inline prompts.** If the main agent hand-wrote the same
   instructions to a subagent twice in the prompt field, that instruction belongs in
   the agent file. Move it in, commit.
3. **Spawn new agents when a task type repeats.** If a third task in a session needs
   the same specialized read-only sweep (e.g. "check prod enum drift", "audit SEO
   canonicals"), create `.zcode/agents/<name>.md` for it instead of re-writing the
   prompt each time. Frontmatter: `name`, `description` (when-to-use, tells the
   main agent when to dispatch), `tools` (Read/Grep/Glob/Bash minimum; never Edit
   or Write for audit agents).
4. **Delete wrong lessons.** If a lesson was wrong or superseded, remove it in the
   same session it's discovered — stale lessons actively harm the agent.
5. **Commit every change** to this directory (small config changes ride on whatever
   branch is active, per the direct-push convention for small changes).
6. **Cross-link memory.** When a lesson is broader than one agent (e.g. a new repo
   trap that all future work needs), also save it to project memory so it survives
   even if these files are lost.

## Files

- `arc-auditor.md` — design audit vs Arc bar (shadows, weight ladder, radii, contrast, copy, motion)
- `verify-sweep.md` — eslint (hang protocol) / tsc / check:i18n battery
- `issue-scouter.md` — per-issue triage with scope guards and prod-drift traps

## Hard rules for any new agent

- Read-only: never grant Edit/Write to audit or triage agents.
- Embed repo traps in the prompt (the agent has no access to project memory).
- Bounded output: agents must report verdicts with `file:line` evidence, not dumps.
- Bash commands get strict timeouts; never let a check hang (eslint hang protocol).
