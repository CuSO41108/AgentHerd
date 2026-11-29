# ADR 0108: A task push publishes a clean branch

- Status: Accepted
- Date: 2026-11-29
- Amends: [ADR 0043](0043-tasks-work-on-hidden-copies.md), [ADR 0056](0056-leaving-the-mac-asks-and-questions-close.md), and [ADR 0064](0064-permission-follows-the-work-and-intake-starts-on-trial.md).

## Context

A task copy starts from a Git snapshot that can contain the owner's staged, unstaged, and
untracked files. A normal push can send that snapshot as an ancestor, even when the task
commits only its own files. The copy can also contain ignored local settings such as `.env`.

## Decision

A Git push request from a task copy always asks the owner, even if `allowedSteps` includes
`push`. After approval, AgentHerd handles a standalone push to one branch on one configured
remote. It compares the copy with its owner-only baseline. It uses a temporary index based on
the owner's committed tree to build a commit of the task's changes. The commit uses the
owner's configured Git identity and names the task in its message. Ignored local files
stay out of the publish.

AgentHerd holds the publish when file ownership overlaps or is unclear, when the target is
protected, or when an existing branch cannot be verified as the last branch AgentHerd
published for the task. It lists the reason and relevant paths on the card. The push uses
an exact lease to require an absent branch or the previous published commit. In the latter
case the previous commit is the direct parent, so the push can only fast-forward.

The original request always receives a denial. The success card names the branch and file
count. The decision log records the owner's answer, and the publish audit records the
outcome. The owner can still see the task's edits in the project as before.

## Consequences

The snapshot stays in the local repository. The task's branch and the owner's index are
untouched by the publish. The copy shares local refs with other worktrees, so rewriting a
ref before allowing the original command would still leave a race. The original command's
Git configuration could also send other refs. AgentHerd sends one explicit refspec and
leaves the task's original command blocked.
