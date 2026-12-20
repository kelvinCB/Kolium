import { spawnSync } from 'node:child_process';

const branch = process.env.AMPLIFY_BACKEND_BRANCH_ARN ?? '';
if (process.env.AMPLIFY_ENVIRONMENT_NAME !== 'preview' ||
    !/:app\/kolium-migration-preview\/environment\/preview\/branch\/source-upload$/.test(branch)) {
    throw new Error('This release is restricted to the isolated Amplify preview backend.');
}

const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const result = spawnSync(npm, ['exec', '--', 'adapter-nodejs', 'build', '--entrypoint',
    'backend/src/amplify-mcp-pilot-entry.js', '--route', '/api', '--static-dir', 'dist'], {
    stdio:'inherit',
    shell:process.platform === 'win32',
    env:{...process.env, KOLIUM_AMPLIFY_PREVIEW:'1', KOLIUM_AMPLIFY_UI_PARITY:'1', KOLIUM_AMPLIFY_MCP:'1'},
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
