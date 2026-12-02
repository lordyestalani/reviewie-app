# Working on Reviewie

Start with [PROJECT.md](PROJECT.md) for agreed behavior and [IMPLEMENTATION.md](IMPLEMENTATION.md) for the next milestone and its acceptance checks. The documents under `docs/superpowers/` are historical references. Record an approved change to scope or stack in the root references in the same task that adopts it.

Group related design questions into one message with recommended defaults. Let the owner approve the batch or name individual changes in one reply.

## Deliver every completed task to main

1. Check the current branch, working tree, and configured remote before editing. Work on `main`. If other changes are present, preserve them and stage only files or hunks that belong to the task.
2. Verify the task through its normal entry point. For a documentation-only task, check links, examples, and consistency with the project reference.
3. Review the staged diff. Commit every completed task separately, including small fixes and documentation edits. Write a short lowercase imperative subject such as `add diagram questions`, leave a blank line, then write a detailed body explaining what changed, why, and how it was checked.
4. Push each task's commit directly to `origin/main` with `git push origin main`. Confirm the remote contains the commit. Do this for each task, including work smaller than a milestone.
5. If the push fails, preserve the local commit and resolve the cause. If remote work arrived, fetch and integrate it, verify again, and retry a normal push. If credentials, permissions, or a conflicting change require the owner, report the commit ID and the exact blocker. Never force-push over someone else's work.

## Example commit

```text
add diagram questions

Generate a recall prompt from the labeled arrows on a source page and
keep the figure visible while the learner answers. This lets learners
practice relationships that appear only in the diagram.

Verified the question against the butterfly fixture and checked that an
unreadable label produces no card.
```
