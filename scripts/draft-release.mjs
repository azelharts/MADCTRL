import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const { GITHUB_REPOSITORY: repo, GITHUB_SHA: sha } = process.env;
if (process.env.GITHUB_REF !== 'refs/heads/main' || process.env.GITHUB_EVENT_NAME !== 'push'
    || repo !== 'azelharts/MADCTRL' || !/^[0-9a-f]{40}$/.test(sha)) {
  throw new Error('Expected a push to MADCTRL main.');
}

function api(path, method = 'GET', body) {
  const args = ['api', '--method', method, 'repos/' + repo + '/' + path];
  if (body) args.push('--input', '-');
  return JSON.parse(execFileSync('gh', args, { input: JSON.stringify(body), encoding: 'utf8' }));
}

// A slow verification run must never roll the pending draft back to an older revision.
if (api('git/ref/heads/main').object.sha !== sha) {
  console.log('A newer revision is already on main.');
  process.exit(0);
}

const stable = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const releases = api('releases?per_page=100');
const last = releases.find(r => !r.draft && !r.prerelease && stable.test(r.tag_name));
const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
let tag = 'v' + version;
if (!stable.test(tag)) throw new Error('Use a stable semantic version in package.json.');
if (last) {
  const previous = last.tag_name.slice(1).split('.').map(Number);
  const next = version.split('.').map(Number);
  const change = next.findIndex((n, i) => n !== previous[i]);
  if (change < 0 || next[change] < previous[change]) {
    previous[2]++;
    tag = 'v' + previous.join('.');
  }
}

const draft = releases.find(r => r.draft && r.tag_name === tag);
const marker = '<!-- madctrl:generated -->';
if (draft && !draft.body?.includes(marker)) {
  throw new Error('A manually edited draft uses ' + tag + '. Keep the generation marker or move that draft.');
}
const params = { tag_name: tag, target_commitish: sha };
const generated = api('releases/generate-notes', 'POST', {
  ...params, previous_tag_name: last?.tag_name,
});
function highlights(text) {
  return text.replaceAll('\r\n', '\n').split('## ' + tag + '\n')[1]?.split('\n## ')[0].trim();
}

const handWritten = highlights(readFileSync('CHANGELOG.md', 'utf8'));
function introduction() {
  if (!draft) return handWritten;
  const current = draft.body.split(marker)[0].trim().replaceAll('\r\n', '\n');
  // Refresh untouched changelog notes while preserving edits made on GitHub.
  if (handWritten && /^[0-9a-f]{40}$/.test(draft.target_commitish)) {
    const previous = spawnSync('git', ['show', draft.target_commitish + ':CHANGELOG.md'], { encoding: 'utf8' });
    if (previous.status === 0 && current === highlights(previous.stdout)) return handWritten;
  }
  return current;
}

// GitHub lists merged pull requests. Include direct owner changes even when there were no PRs.
const range = last ? last.tag_name + '..' + sha : sha;
const commits = execFileSync('git', ['log', '--no-merges', '-30', '--format=- %s (%h)', range],
  { encoding: 'utf8' }).trim();
const body = [introduction(), marker, generated.body, commits && '### Commits\n\n' + commits]
  .filter(Boolean).join('\n\n');
const release = api(draft ? 'releases/' + draft.id : 'releases', draft ? 'PATCH' : 'POST', {
  ...params, draft: true, name: draft?.name || 'MADCTRL ' + tag, body,
});
if (!release.draft || release.target_commitish !== sha || release.tag_name !== tag) {
  throw new Error('Unexpected release target. Skipping tray upload.');
}
execFileSync('gh', ['release', 'upload', tag, '--repo', repo, '--clobber',
  'artifacts/windows/MADCTRL-Tray.exe', 'artifacts/windows/MADCTRL-Tray.exe.sha256']);
console.log('Prepared draft ' + release.tag_name + ' at ' + sha);
