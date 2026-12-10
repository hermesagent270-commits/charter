// Before/after harness: the real door app (src/door/server.ts) serving the built web app (web/dist) of <worktree>,
// with no payment gate (x402 'free-for-tests', so the page runs in its dev mode) and a stub host on the live
// door's hourly schedule (test-host HOURLY: 3600 s). The host counts the lease's first tick, but the door's paid
// send to it times out (SendTimeoutError, as a slow hidden-service host can), so the door books the loss and
// stops the lease (server.ts ledger.stop in the tick's catch). Nothing in the ledger is written by hand.
// Usage: tsx door.mts <worktree> <port>   prints the lease id, then serves until killed.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const wt = process.argv[2]!;
const port = Number(process.argv[3] ?? 8811);
const { doorApp } = await import(join(wt, 'src/door/server.ts'));
const { DoorLedger } = await import(join(wt, 'src/door/ledger.ts'));
const { listedRegistry, HOURLY: OFFER } = await import(join(wt, 'src/tenant/test-host.ts'));
const { SendTimeoutError } = await import(join(wt, 'src/errors.ts'));
const LEASE = 'c'.repeat(32);
let lease: any;
const api = {
  open: async (job: any) => {
    lease = { id: LEASE, offerId: OFFER.id, job, state: 'awaiting_first_tick', createdAt: Date.now(), paidIntervals: 0 };
    return { leaseId: LEASE, state: 'awaiting_first_tick' };
  },
  tick: async (_id: string, index: number) => {
    // The host counts the interval and runs the lease for the paid hour...
    lease = { ...lease, state: 'running', paidIntervals: index + 1, paidThrough: Date.now() + OFFER.intervalSeconds * 1000 };
    // ...but its answer does not reach the door in time.
    throw new SendTimeoutError();
  },
  status: async () => lease,
  output: async () => Buffer.alloc(0),
  outputPart: async () => { throw new Error('no output'); },
  spent: () => 0n,
};
const dir = mkdtempSync(join(tmpdir(), 'charter-ev-1210e-'));
const app = doorApp({ offers: async () => [OFFER], api: () => api, registry: listedRegistry(dir), ledger: new DoorLedger(join(dir, 'ledger.json')), x402: 'free-for-tests', webDir: join(wt, 'web/dist'), dataDir: dir });
const server = app.listen(port, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${port}`;
const open = await fetch(`${base}/v1/leases`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ offerId: `${OFFER.hostId}:${OFFER.id}`, urls: ['https://example.com/'] }) });
console.log(`door ${base} (web ${join(wt, 'web/dist')}); open ${open.status} lease ${LEASE}`);
