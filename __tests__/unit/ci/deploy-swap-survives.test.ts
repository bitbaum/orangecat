/**
 * The swap in scripts/deploy-selfhost.sh, run for real in a temporary folder.
 *
 * 2026-12-25: GitHub and the forge shipped the same merge at once into one
 * staging folder. `.env` vanished from it, the unit could not start, and the
 * failed `systemctl restart` ended the script before its own rollback. The site
 * stayed down. Only the commands that need the server are replaced here.
 */
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const SCRIPT = readFileSync(join(__dirname, '../../../scripts/deploy-selfhost.sh'), 'utf8');
const SWAP = SCRIPT.split("<<'REMOTE'\n")[1].split('\nREMOTE\n')[0];
const STAGE = 'app-next.test';

let root: string;
let base: string;

function release(name: string, id: string, without: string[] = []) {
  const dir = join(base, name);
  mkdirSync(dir, { recursive: true });
  const files: Record<string, string> = {
    'server.js': '// server',
    '.release': `sha=${id}`,
    '.env': 'KEY=value',
    'launch.sh': 'exec /usr/bin/node "$HERE/server.js"',
  };
  for (const [file, text] of Object.entries(files)) {
    if (!without.includes(file)) {
      writeFileSync(join(dir, file), text);
    }
  }
}

function command(name: string, body: string) {
  const path = join(root, 'bin', name);
  writeFileSync(path, `#!/usr/bin/env bash\n${body}\n`);
  chmodSync(path, 0o755);
}

/** `refuses`: a release id the unit will not start on. */
function swap(refuses = 'none') {
  // Like the real unit: no .env, no start. `up` stands for the running process.
  command(
    'systemctl',
    `[ "$1" = restart ] || exit 0
rm -f "${root}/up"
[ -s "${base}/app/.env" ] || exit 1
grep -q "sha=${refuses}$" "${base}/app/.release" && exit 1
touch "${root}/up"`
  );
  // The scratch port always answers; the live port only when the unit is up.
  command(
    'curl',
    `case "$*" in *:4003*) [ -e "${root}/up" ] || { printf 000; exit 7; } ;; esac
printf 200`
  );
  return spawnSync('bash', ['-s'], {
    input: SWAP,
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${join(root, 'bin')}:${process.env.PATH}`,
      BASE: base,
      STAGE,
      SVC: 'app',
      PORT: '4003',
      BOOT: '4099',
      HEALTH: '/api/health',
    },
  });
}

const live = () => readFileSync(join(base, 'app/.release'), 'utf8');

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'oc-swap-'));
  base = join(root, 'srv');
  mkdirSync(join(root, 'bin'));
  mkdirSync(base);
  for (const name of ['chown', 'fuser', 'flock']) {
    command(name, 'exit 0');
  }
  command('sudo', `[ "$3" = mktemp ] && { echo "${root}/boot.log"; }; exit 0`);
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('the deploy swap', () => {
  it('puts the new release live and keeps the previous one', () => {
    release('app', 'old');
    release(STAGE, 'new', ['.env', 'launch.sh']);
    const run = swap();
    expect(run.stderr).toBe('');
    expect(run.status).toBe(0);
    expect(live()).toBe('sha=new');
    expect(readFileSync(join(base, 'app-old/.release'), 'utf8')).toBe('sha=old');
    expect(existsSync(join(root, 'up'))).toBe(true);
  });

  it('goes back to the previous release when the restart itself fails', () => {
    release('app', 'old');
    release(STAGE, 'new', ['.env', 'launch.sh']);
    const run = swap('new');
    expect(run.status).toBe(1);
    expect(run.stdout).toContain('ROLLING BACK');
    expect(live()).toBe('sha=old');
    expect(existsSync(join(root, 'up'))).toBe(true);
  }, 60_000);

  it('repairs a live folder that lost its .env, and never keeps it to go back to', () => {
    release('app', 'damaged', ['.env']);
    release('app-old', 'good');
    release(STAGE, 'new', ['.env', 'launch.sh']);
    const run = swap();
    expect(run.status).toBe(0);
    expect(live()).toBe('sha=new');
    expect(readFileSync(join(base, 'app/.env'), 'utf8')).toBe('KEY=value');
    expect(readFileSync(join(base, 'app-old/.release'), 'utf8')).toBe('sha=good');
  });

  it('leaves the live release alone when there is no .env anywhere', () => {
    release('app', 'old', ['.env']);
    release(STAGE, 'new', ['.env', 'launch.sh']);
    const run = swap();
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('live release untouched');
    expect(live()).toBe('sha=old');
  });
});

describe('the staging folder', () => {
  it('belongs to one deploy, so two copies cannot delete each other’s files', () => {
    expect(SCRIPT).toMatch(/^STAGE_DIR="app-next\.\$\(date[^\n]*\$\$-\$RANDOM"$/m);
    expect(SCRIPT).toContain('"$OC_BOX:$OC_APP_BASE/$STAGE_DIR/"');
    expect(SCRIPT).not.toMatch(/(APP_BASE|BASE)\/app-next/);
  });
});
