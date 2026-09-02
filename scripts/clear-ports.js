#!/usr/bin/env node
import { execSync } from 'child_process';

const ports = [3000, 3001];

for (const port of ports) {
  try {
    const output = execSync(`lsof -ti :${port}`, { stdio: ['pipe', 'pipe', 'ignore'] })
      .toString()
      .trim();

    const pids = output.split('\n').filter(Boolean);

    for (const pid of pids) {
      const numPid = Number(pid);
      if (!isNaN(numPid) && numPid !== process.pid) {
        try {
          process.kill(numPid, 'SIGKILL');
          console.log(`🧹 Cleared stale process ${numPid} on port ${port}`);
        } catch {
          // Process already terminated
        }
      }
    }
  } catch {
    // No process listening on port
  }
}
