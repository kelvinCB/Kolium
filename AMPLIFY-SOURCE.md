# Kolium Amplify source snapshot

The Vercel/Supabase code remains in the repository for legacy use. The Amplify Vite entry is selected explicitly and uses its own managed Auth/Data API and Node compute routes. The example config is not a deployment instruction or a copy of any environment; production auth settings, OAuth application IDs, credentials, and runtime environment values are deliberately absent. Automatic account linking is disabled in the example.

## Local build and tests

Use Node 22 and install the pinned dependencies with `npm ci --ignore-scripts` and `npm --prefix backend ci --ignore-scripts`. For tests, run `npm exec -- vitest run src/amplify-preview/SessionTransition.test.tsx src/amplify-preview/BoardLoading.test.tsx src/amplify-preview/taskCsv.test.ts src/test/components/AmplifyRecoveryPages.test.tsx`. For local fixture builds, use a dummy URL and publishable key; never copy values from a browser bundle. Set a project's endpoint and its public client key in the build environment only via that project's authorized configuration.

The following build switches are explicitly recognized (value `1` enables each). Record the selected values alongside any build in a private release record, not credential values:

- Entry and board: `KOLIUM_AMPLIFY_PREVIEW`, `KOLIUM_AMPLIFY_UI_PARITY`, `KOLIUM_AMPLIFY_PRIVATE_PRODUCTION`
- Account and features: `KOLIUM_AMPLIFY_PROFILE_EDITOR`, `KOLIUM_AMPLIFY_TRASH_ACTIONS`, `KOLIUM_AMPLIFY_CSV_IMPORT`, `KOLIUM_AMPLIFY_AI`, `KOLIUM_AMPLIFY_DRAFT_AI`
- Files: `KOLIUM_AMPLIFY_GUARDED_FILES`, `KOLIUM_AMPLIFY_MULTI_ATTACHMENTS`
- OAuth: `KOLIUM_AMPLIFY_GOOGLE_LOGIN`, `KOLIUM_AMPLIFY_GITHUB_LOGIN`, `KOLIUM_AMPLIFY_ACCOUNT_LINKING` (off unless the environment owner deliberately chooses a linking policy)
- Client configuration variable names: `AMPLIFY_BACKEND_URL`, `AMPLIFY_BACKEND_PUBLISHABLE_KEY`

Use `npm run build` for the static bundle. For a standalone compute artifact, run the Node adapter with `--entrypoint backend/src/amplify-production-files-entry.js --route /api --static-dir dist`. Verify that the output contains the physical transitive production runtime dependencies, not workspace symlinks. If the adapter does not include them, install the pinned backend production dependencies from its lockfile in a clean packaging directory (`npm ci --omit=dev --ignore-scripts` there) and copy the resulting physical dependency closure to the Node entry's resolvable runtime location. Cold-start that artifact in isolation without developer `NODE_PATH` or workspace dependencies before deploying. Do not commit build or packaging output.

`amplify-schema/` contains source migrations for review, not a production DB export. Do not apply migrations directly to any deployed environment without reviewing its migration history. This snapshot does not include a provider-link prototype, databases, dumps, runtime configuration exports, or deployment reports.
