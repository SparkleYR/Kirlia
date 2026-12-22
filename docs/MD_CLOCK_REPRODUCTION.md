# Frozen clock study reproduction boundary

The published clock-study checkpoint is `745508052ffb4cd5ce04ad9660c41e7b8a925231` (Git tree
`252cb1b522406d35b8e4f42d85ec891bac1de2e4`). Its source and result records belong to that exact
revision, before this later postgame maintenance change. The original
study base was `452e6148858a842d372a2b5a23662c125fcffe17`.

Create a separate detached checkout for reproduction rather than silently
substituting current main or current runtime files:

```sh
git fetch origin
git worktree add --detach ../Kirlia-study-reproduction 745508052ffb4cd5ce04ad9660c41e7b8a925231
```

In that checkout follow the frozen benchmark's documented protocol, exact
input manifest, software/model hashes, budgets, seeds and source contract.
Provision the pinned public simulator and dependencies for that revision;
use only separately authorized local model/recording inputs if required.
Recheck the logged tree/source hashes before running results. Do not use
this later maintenance branch to regenerate or overwrite frozen outcomes.

The later maintenance changes preserve exact recognition and Rest/form
identity handling; experimental first-entry coverage remains off unless
explicitly opted in. They were not the code tested in the earlier frozen
clock campaign. Comparing the maintenance output to that campaign requires
a new predeclared evaluation, not reinterpreting the original result.

The saved synthetic rain horizon diagnosis may be inspected on later main
with the fast saved-only verifier. It reports historic-vs-current source
provenance explicitly and does not replay results against changed Rest
hydration. Run its `--rerun` or the full campaign only in the exact checkout
above; the rerun mode will refuse altered production search bytes.
