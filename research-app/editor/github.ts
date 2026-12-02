// GitHub-hosted authorization and commit review; no credentials in Pages.
const repo = 'https://github.com/Flighter13/NexGen-Air-Battlespace';
const files = import.meta.glob('../../research-app/data/*/*.json', { eager: true, import: 'default' }) as Record<string, {id?: string}>;
export function githubEditUrl(collection: string, id: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(collection) || !/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('Invalid record identifier');
  const match = Object.entries(files).find(([path, value]) => path.includes('/data/' + collection + '/') && value.id === id);
  const folder = 'research-app/data/' + collection;
  if (match) return repo + '/edit/main/' + folder + '/' + encodeURIComponent(match[0].split('/').pop()!);
  return repo + '/new/main/' + folder + '?filename=' + encodeURIComponent(id + '.json');
}
export const githubHistoryUrl = repo + '/commits/main/research-app/data/';
