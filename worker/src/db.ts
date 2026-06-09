let _db: any = null;

export function setDB(db: any) {
  _db = db;
}

export function getDB(): any {
  if (!_db) throw new Error('DB not initialized');
  return _db;
}

export function uid(prefix: string): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  for (let i = 0; i < 12; i++) {
    id += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}_${id}`;
}
