# Agent briefs (condensed; the full scope lives in PLAN.md WP sections)
Every agent is given:
- its worktree `/home/user/wt/<name>` on branch `wip/<name>`
- briefs/RULES.md
- the WP text from PLAN.md
- the file-ownership list from STATUS.md
- a request to iterate visually with headless Chromium screenshots it actually looks at

Models used: Sonnet for implementation WPs; Haiku for mechanical work (sim baseline fingerprints, sweeps, changelog drafts, test triage).

To resume a WP on a fresh machine:
1. Clone the repo and check out `wip/<name>`.
2. Run `npm ci`.
3. Read its last commits.
4. Continue from the WP's checklist in PLAN.md.
