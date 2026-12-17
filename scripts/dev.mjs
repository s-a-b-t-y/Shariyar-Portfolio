import { spawn } from 'node:child_process';
import path from 'node:path';

let port = '3000';
let host = '0.0.0.0';

for (const arg of process.argv.slice(2)) {
  if (arg.startsWith('--port=')) {
    port = arg.slice('--port='.length) || port;
  } else if (arg.startsWith('--host=')) {
    host = arg.slice('--host='.length) || host;
  }
}

const nextBin = path.resolve(process.cwd(), 'node_modules', '.bin', 'next');
const child = spawn(nextBin, ['dev', '-p', port, '-H', host], {
  stdio: 'inherit',
  env: process.env,
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    child.kill(sig);
  });
}
