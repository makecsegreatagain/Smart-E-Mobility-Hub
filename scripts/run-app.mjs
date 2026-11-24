import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const scripts = {
  dev: ['dev', 'dev'],
  start: ['start', 'preview'],
};
const mode = process.argv[2];
const npm = process.env.npm_execpath;

if (!Object.hasOwn(scripts, mode) || !npm) {
  console.error('Run this application with npm run dev or npm start.');
  process.exit(1);
}

const grouped = process.platform !== 'win32';
const children = new Set();
let stopping = false;

function stop(exitCode) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;

  for (const child of children) {
    if (!child.pid) continue;
    try {
      if (grouped) process.kill(-child.pid, 'SIGTERM');
      else child.kill('SIGTERM');
    } catch (error) {
      if (error.code !== 'ESRCH') console.error(error.message);
    }
  }
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

function launch(workspace, script) {
  const child = spawn(process.execPath, [npm, 'run', script, '--workspace', workspace], {
    stdio: 'inherit',
    detached: grouped,
  });
  children.add(child);

  child.on('error', (error) => {
    console.error(`Could not start ${workspace}: ${error.message}`);
    stop(1);
  });

  child.on('close', (code) => {
    children.delete(child);
    if (!stopping) {
      console.error(`${workspace} stopped.`);
      stop(code || 1);
    }
  });
}

async function waitForApi() {
  const healthUrl = `http://127.0.0.1:${process.env.PORT || 3000}/api/health`;
  const deadline = Date.now() + 12_000;

  while (!stopping && Date.now() < deadline) {
    const response = await fetch(healthUrl, { signal: AbortSignal.timeout(500) }).catch(() => undefined);
    if (response?.ok) return true;
    await delay(150);
  }
  return false;
}

const [backendScript, frontendScript] = scripts[mode];
launch('backend', backendScript);

if (await waitForApi()) {
  if (!stopping) launch('frontend', frontendScript);
} else if (!stopping) {
  console.error('The API did not become ready. Run npm run db:setup and check the backend output.');
  stop(1);
}
