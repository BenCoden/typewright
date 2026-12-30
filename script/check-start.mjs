// Starts the app the way the README says, asks for a page and the library, and stops it.
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';

const windows = process.platform === 'win32';

async function answers(path) {
  const response = await fetch(`http://localhost:5000${path}`, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`${path} gave ${response.status}`);
  return response.text();
}

for (const command of ['start', 'dev']) {
  const log = fs.openSync('app.log', 'w');
  const app = spawn(`npm run ${command}`, { shell: true, detached: !windows, stdio: ['ignore', log, log] });

  let problem = 'no answer';
  for (let attempt = 0; attempt < 30 && problem; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    try {
      if (!(await answers('/')).includes('<div id="root">')) throw new Error('/ is not the app');
      await answers('/api/books');
      problem = null;
    } catch (error) {
      problem = error;
    }
  }

  // Only this app and what it started, never another program that happens to use the port.
  if (windows) execSync(`taskkill /pid ${app.pid} /t /f`);
  else process.kill(-app.pid);

  if (problem) {
    console.error(`npm run ${command}:`, problem, `\n${fs.readFileSync('app.log', 'utf8')}`);
    process.exit(1);
  }
  console.log(`npm run ${command} works`);
}
process.exit(0);
