// The original URL keeps the original databases and storage keys.
const id = new URLSearchParams(location.search).get('project') || '';
export const scope = /^[a-f0-9-]{36}$/.test(id) ? ':' + id : '';
