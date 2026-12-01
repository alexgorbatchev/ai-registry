## Workflow

1. Identify the PR: use the given number, else the current branch's open PR, else match the user's description against the account owner's open PRs (ask only if multiple match).
2. Fetch all three feedback sources with `gh api --paginate` into `.tmp/pr-<number>/` (each contains feedback the others omit):
   - Inline comments: `repos/{owner}/{repo}/pulls/{number}/comments`
   - Conversation comments: `repos/{owner}/{repo}/issues/{number}/comments`
   - Review submissions/bodies: `repos/{owner}/{repo}/pulls/{number}/reviews`
3. Before evaluating, react with `eyes` to every inline and conversation comment written by someone other than the account owner (compare `user.login` with `gh api user --jq .login`; skip the owner's own explanatory notes; review submissions have no reactions endpoint):
   - `POST repos/{owner}/{repo}/pulls/comments/{comment_id}/reactions -f content=eyes`
   - `POST repos/{owner}/{repo}/issues/comments/{comment_id}/reactions -f content=eyes`
   Treat `200` (existing) and `201` (created) as acknowledged; report any other status.
4. Verify every factual claim against ground truth (code on PR head, base branch for "already exists", installed dependency versions/exports for library suggestions, diff for duplication/design). Classify each comment as `valid`, `partially valid`, or `not applicable` with evidence.
5. Evaluate the complete review, then present one review item at a time with all its questions and proposed actions together (batch only when explicitly requested). Wait for the user's decision or instruction to move on before presenting the next item; queue approved actions without implementing them. Write analysis in plain language about behavior and design without code snippets (the required target code block is exempt):
   - Show both the reviewer's verbatim comment and its exact target in the same response, including reprints (a link, filename, summary, or related code does not substitute). For inline code, show the exact targeted lines in a fenced code block with file path, line numbers, and revision link (`https://github.com/{owner}/{repo}/blob/{revision}/{path}#L{line}` or `#L{start}-L{end}`); use the diff hunk and original revision for outdated comments and label current-head comparisons separately. For prose (including PR descriptions), retrieve and quote the exact criticized passage before the comment (never reconstruct from paraphrase). If no target exists or it cannot be retrieved, say so; never substitute or invent.
   - Keep prose quotes at a single blockquote level (never nest).
   - Start every item (including reprints) with `**F<ID> · <short title> (N more to go)**` (`(0 more to go)` on the last item). Count unpresented review comments remaining after this item (excluding current, already presented, author notes, and queued work); keep IDs stable and recalculate if the queue changes. An approved overlapping fix does not replace presenting a reviewer's comment.
   - Card format:
     ```markdown
     **F1 · {short title} ({N} more to go)**

     > **[`{path}`]({file-url})**: {what the file or code is}
     >
     > **Exact target**
     > {verbatim targeted prose; for code, show the targeted lines in a fenced code block instead}
     >
     > **@{author}** · [comment]({comment-html-url})
     > {comment text}

     **TL;DR:** {verdict}
     - **F1.1** {point with evidence}

     **Recommended action:**
     - **F1A1** {what to do or reply}

     ---
     ```
   - Do not draft a reply for comments needing code, design, or other actions (reply after taking the action, describing what was done). For answer-only comments, put the proposed reply directly under the action as a single-level blockquote starting with `**@{login}** · reply` (`gh api user --jq .login`), following SKILL.md Writing Rules, ending with an empty `>` line so terminal Markdown renderers close the blockquote cleanly:
     ```markdown
     - **F1A1** Reply; no code change needed:

       > **@{login}** · reply
       > {reply text}
       >
     ```
   - After reviewer comments, present issues reviewers missed one at a time using `**D1**`-style IDs.
6. Settle every item's disposition before starting fixes or posting replies; maintain a per-PR decision record with stable IDs, chosen actions, and open questions. Approved action IDs queue work without starting while other decisions remain open; `Next` moves on without approving skipped items (revisit skipped/unanswered items individually before fixes). An item is settled only by existing user direction establishing a fix, reply, no-change decision, or explicit deferral (with reason/blocker; never infer approval or silently defer). Continue investigation while decisions remain open, keeping fixes, commits, pushes, replies, and thread resolution queued unless the user changes the sequence. Once every item is settled, state the agreed queue and execute its authorized work without requesting another blanket confirmation; complete and verify fixes before posting their replies (fix auth alone does not authorize replies or thread resolution).
7. Post each approved reply (e.g., `F2A1`) after the decision phase and fix verification without asking again, writing the proposed or user-corrected body to `.tmp/pr-<number>/reply-<ID>.md` and passing `-F body=@<file>`:
   - Inline comment: `POST repos/{owner}/{repo}/pulls/{number}/comments/{comment_id}/replies` targeting the thread's top-level comment (GitHub rejects replies to replies).
   - PR-level feedback (review-submission bodies and conversation comments): post inline on the changed code directly addressing each concern via `POST repos/{owner}/{repo}/pulls/{number}/comments` (`commit_id`, `path`, `side`, `line`, plus `start_line`/`start_side` for ranges); if no valid code anchor exists, state that limitation and use `POST repos/{owner}/{repo}/issues/{number}/comments` (never attach to arbitrary code). Start **every** comment answering PR-level feedback — including supporting explanations (tests, helpers, dependencies, shared infra) and edited explanations — with a Markdown blockquote of the **verbatim passage from the original PR-level comment being addressed** (no greeting, attribution, or preamble before it), followed by the first-person answer and a link to the original review or comment (use the same quote-first body in previews):
     ```markdown
     > The query retries on errors.

     I disabled automatic retries and added coverage for an explicit retry after failure.

     Responding to [@reviewer's review](https://github.com/owner/repo/pull/123#pullrequestreview-456).
     ```
   - Inventory every comment created or edited in the round, read each back, record its URL against source ID and concern in the decision record, and verify opening verbatim quote, source link, answer, code anchor, and complete concern coverage across multi-point reviews before reporting publication complete.
8. Once every concern in a source comment is addressed, posted, and verified, replace only the account owner's `eyes` reaction with `+1` (keep `eyes` while any concern stays unanswered or deferred): list reactions, `DELETE repos/{owner}/{repo}/pulls/comments/{comment_id}/reactions/{reaction_id}` (or `issues/comments/...`; expect `204`), add `+1` if absent (`200`/`201`), and read back to confirm owner's `eyes` is gone and `+1` is present while preserving everyone else's reactions (report failures without claiming completion). Review submissions have no reactions endpoint (record addressed concerns and verified response links). Report the posted reply link; `+1` does not resolve threads or authorize closing messages, re-review, or merge.
9. When asked to resolve a reviewer's comments, list `pullRequest.reviewThreads` (`id`, `isResolved`, first comment author) and run GraphQL `resolveReviewThread` only on threads started by that named reviewer, leaving the account owner's explanatory comments open.
10. After publishing approved comments and replies, share the PR link for inspection and stop before posting the closing message or requesting re-review until separate explicit approval (fix/reply auth does not authorize handoff). Record comment publication, closing-message approval, and re-review-request approval separately in the decision record (the user may approve the latter two together, e.g., "we good" after reviewing when both are the agreed next step). Then run [Re-review handoff](#re-review-handoff) once for this PR; do not notify downstream PRs that only inherited fixes.

## Re-review handoff

1. Refresh PR head, checks, and all three feedback sources, reconciling new comments with the decision record. Require all agreed fixes pushed and verified and all approved replies/explanations posted and read back; any unanswered item, unpublished reply, or blocking deferral leaves the round incomplete. State actual validation status; never call pending or failed CI passed.
2. Collect and deduplicate GitHub logins of reviewers whose feedback was answered in this round (including PR-level reviews and conversation comments), excluding the posting account and bots unless requested, and verify each recipient's feedback is covered. If no recipients remain, skip the notice and review requests and record why.
3. With explicit closing-message approval (never bundled into reply approval or inferred from silence, elapsed time, or passing checks; honor preview requirements), check the conversation first for an existing notice covering this head and round so retries never duplicate. Save one concise first-person comment (mentioning those reviewers, pushed head/commits, and verified validation result; link replies only when useful) to `.tmp/pr-<number>/re-review.md`, post via `gh pr comment <number> --repo <owner>/<repo> --body-file <file>`, read back, and record its URL:
   > cc @reviewer-one @reviewer-two — I've addressed all your comments from this review round and posted the replies above. The fixes are pushed in `{head-sha}`; the relevant tests and required checks pass. Ready for re-review.
4. With explicit re-review-request approval, read `GET repos/{owner}/{repo}/pulls/{number}/requested_reviewers` first, skip pending requests, preserve unrelated reviewers (never remove/re-add to re-notify), and request via `gh pr edit <number> --repo <owner>/<repo> --add-reviewer <login>` or the review-request API (`reviewers` array).
5. Verify by re-reading `requested_reviewers` (or a newer review if already submitted) and record results with head and closing-comment URL. If GitHub rejects a recipient or lacks permission, keep the posted notice, report the failed request, and leave it pending without reposting. Report the notice link and request status; re-review does not imply approval, thread resolution, or merge authorization.
