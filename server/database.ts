import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Raise this with every change to the tables in storage.ts. It is what makes the
 * app back up a library before changing it.
 */
export const SCHEMA_VERSION = 1;

/** The backup made by this start, until the update it was made for is saved. */
let unusedBackup: string | null = null;

/**
 * A failed update is undone, so its backup is only a second copy of the same library.
 * Docker keeps restarting an app that stops, and would fill the disk with them.
 */
function removeUnusedBackup(): void {
  if (unusedBackup) fs.rmSync(unusedBackup, { force: true });
}

/**
 * Opens the database and starts the transaction that brings its tables up to date.
 * Everything up to `finishUpdate` is saved together or not at all.
 */
export function openDatabase(file: string): Database.Database {
  const sqlite = new Database(file);
  const version = sqlite.pragma('user_version', { simple: true }) as number;

  if (version > SCHEMA_VERSION) {
    sqlite.close();
    throw new Error(
      `${file} was last used by a newer version of Typewright, so this version leaves it alone. ` +
        'Update Typewright, or restore a backup made by this version.',
    );
  }

  const hasTables = sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table'").get();
  if (hasTables && version < SCHEMA_VERSION) backUp(sqlite, file, version);

  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec('BEGIN IMMEDIATE');
  return sqlite;
}

export function finishUpdate(sqlite: Database.Database): void {
  sqlite.pragma(`user_version = ${SCHEMA_VERSION}`);
  sqlite.exec('COMMIT');
  unusedBackup = null;
}

/** If this fails, for example on a full disk, the app stops before it changes anything. */
function backUp(sqlite: Database.Database, file: string, version: number): void {
  const folder = path.join(path.dirname(file), 'backups');
  fs.mkdirSync(folder, { recursive: true });
  const time = new Date().toISOString().replace(/[:.]/g, '-');
  const target = path.join(folder, `typewright-v${version}-${time}.db`);

  // Unlike a file copy, this includes what is still in the write-ahead log.
  // The final name appears only once the backup is complete.
  try {
    sqlite.prepare('VACUUM INTO ?').run(`${target}.part`);
    fs.renameSync(`${target}.part`, target);
  } catch (error) {
    fs.rmSync(`${target}.part`, { force: true });
    throw error;
  }
  unusedBackup = target;
  process.once('exit', removeUnusedBackup);
  console.log(`Backed up your library to ${target} before updating it.`);
}
