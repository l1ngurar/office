const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { promisify } = require('node:util');
const run = promisify(require('node:child_process').execFile);

const shell = path.join(__dirname, 'dist');
const apps = [
  { folder: 'dobavka', repo: 'dobavka', files: ['index.html', 'favicon.svg', 'manifest.webmanifest', 'pwa.js', 'sw.js', 'icons'] },
  { folder: 'picking', repo: 'wb-pick-list', files: ['index.html'], fallbackIcon: true },
  { folder: 'imei', repo: 'imei-writeoff', files: ['index.html', 'app.js', 'style.css', 'jszip.min.js', 'favicon.svg'] },
];

async function copyAsset(source, destination) {
  const entry = await fs.lstat(source);
  if (entry.isDirectory()) {
    await fs.mkdir(destination, { recursive: true });
    for (const name of await fs.readdir(source)) {
      await copyAsset(path.join(source, name), path.join(destination, name));
    }
  } else if (entry.isFile()) {
    await fs.copyFile(source, destination);
  } else {
    throw new Error('Unsupported asset: ' + source);
  }
}

async function build() {
  const stamp = new Date().toISOString().replaceAll(/[:.]/g, '-');
  const output = path.resolve(process.argv[2] || path.join(__dirname, 'synced', stamp));
  const tempRoot = await fs.realpath(os.tmpdir());
  const temporary = await fs.mkdtemp(path.join(tempRoot, 'office-build-'));
  try {
    const staged = path.join(temporary, 'site');
    await fs.mkdir(staged);
    for (const file of ['index.html', 'office.css', 'office.js', 'favicon.svg']) {
      await copyAsset(path.join(shell, file), path.join(staged, file));
    }
    const commits = {};
    for (const app of apps) {
      const source = path.join(temporary, app.folder);
      const url = 'https://github.com/l1ngurar/' + app.repo + '.git';
      await run('git', ['clone', '--depth', '1', '--branch', 'main', url, source], { timeout: 60000 });
      const { stdout } = await run('git', ['-C', source, 'rev-parse', 'HEAD']);
      commits[app.repo] = stdout.trim();
      const destination = path.join(staged, 'tools', app.folder);
      await fs.mkdir(destination, { recursive: true });
      for (const file of app.files) await copyAsset(path.join(source, file), path.join(destination, file));
      if (app.fallbackIcon) {
        const upstream = path.join(source, 'favicon.svg');
        const fallback = path.join(shell, 'tools', app.folder, 'favicon.svg');
        const hasIcon = await fs.access(upstream).then(() => true, () => false);
        await copyAsset(hasIcon ? upstream : fallback, path.join(destination, 'favicon.svg'));
      }
    }
    await fs.writeFile(path.join(staged, 'versions.json'), JSON.stringify(commits, null, 2) + '\n');
    await fs.mkdir(path.dirname(output), { recursive: true });
    // Work on a new directory so the local preview can keep serving its current files.
    await fs.mkdir(output);
    await copyAsset(staged, output);
    console.log(output);
    for (const [repo, sha] of Object.entries(commits)) console.log(repo + ' ' + sha);
  } finally {
    const resolved = await fs.realpath(temporary);
    if (path.dirname(resolved) === tempRoot && path.basename(resolved).startsWith('office-build-')) {
      await fs.rm(resolved, { recursive: true, force: true });
    }
  }
}

build().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
