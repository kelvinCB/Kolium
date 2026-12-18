# Kolium MCP pilot handoff (local only)
No production deployment, migrations, credentials, private data, or active app changes are included. Do not deploy this branch.

## Start here
- `lab/stateless-kolium-schema-lab.test.mjs` checks database authorization against Kolium's public migrations with fictitious users. It checks owner isolation, creation only, separate requests without a browser session, expiry, revocation, an off-by-default switch, and duplicate prevention.
- `lab/stateless-reply-lab.test.mjs` checks that a conflict or dropped connection does not produce a false confirmation.
- `lab/session-*` and `lab/hosted-shape-lab.test.mjs` are earlier session-based experiments. Per-instance session memory is not suitable for deployment across multiple instances.
- `archived-ui-api.patch` preserves the earlier Mi cuenta UI and backend exploration. It expects its original base commit, e0308052bffe023e045339b670f94109a5f5c604. Inspect it; do not apply or deploy wholesale. Some SQL drafts assume database roles that the managed preview did not permit.

For the focused tests, from this directory go to `lab`, use Node 22+, install disposable dependencies with `npm install --no-save @electric-sql/pglite@0.6.3`, then run `node --test stateless*.test.mjs`. Earlier MCP tests also use `@modelcontextprotocol/sdk@1.32.2`, `express@5.3.0`, and the repo's pinned Amplify backend SDK. Run the HTTP fixture only with temporary local TLS credentials.

## Hosted acceptance
First verify in a controlled Amplify environment that capability validation works without logging its credential or exposing the private schema. Verify the scope, account, expiry, revocation and off switch without giving the MCP administrative permissions. Then use a limited production pilot on the existing host: a new test account and one explicitly authorized existing account, one token per Codex, Claude Code and Gemini CLI. Confirm the task appears in the issuing account, isolated from the other account; retry without a duplicate and revoke one token without affecting the others. Do not change DNS, enable the feature for everyone, or send credentials in URLs. This handoff does not establish that any of the three real clients have passed.
