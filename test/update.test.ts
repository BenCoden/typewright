import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import Database from 'better-sqlite3';
import { SCHEMA_VERSION } from '../server/database';

const firstDatabase = fs.readFileSync(path.join(import.meta.dirname, 'samples/first-database.sql'), 'utf8');

/** Opens the app's storage in a process of its own, because the database opens on import. */
function start(folder: string) {
  const script =
    "import('./server/storage').then(({ storage: s }) => console.log('RESULT' + JSON.stringify(" +
    '[s.listBooks(), s.getBlocks(1, 0, 10), s.getStats(), s.getSettings()])))';
  const run = spawnSync(process.execPath, ['--import', 'tsx', '-e', script], {
    cwd: path.join(import.meta.dirname, '..'),
    env: { ...process.env, TYPEWRIGHT_DATA: folder, TYPEWRIGHT_DB: '' },
    encoding: 'utf8',
  });
  return { ...run, result: JSON.parse(run.stdout.split('RESULT')[1] ?? 'null') };
}

function library(sql: string) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'typewright-update-'));
  const database = new Database(path.join(folder, 'typewright.db'));
  database.exec(sql);
  return { folder, database };
}

function read(file: string, query: string) {
  const database = new Database(file, { readonly: true });
  const row = database.prepare(query).get();
  database.close();
  return row;
}

const backups = (folder: string) =>
  fs.existsSync(path.join(folder, 'backups')) ? fs.readdirSync(path.join(folder, 'backups')) : [];

describe('updating a library', () => {
  it('keeps books, history and settings from the first version, and backs them up once', () => {
    const { folder, database } = library('PRAGMA journal_mode = WAL;' + firstDatabase);
    // Left open, so the data is still in the write-ahead log, as after a crash.
    const { result, stderr } = start(folder);
    assert.ok(result, stderr);
    const [books, , stats, settings] = result;
    assert.equal(books[0].title, 'Plants');
    assert.equal(books[0].positionIdx, 1);
    assert.match(JSON.stringify(result[1]), /Water them early\./);
    assert.equal(stats.totals.sessions, 1);
    assert.equal(settings.fontSize, 24);
    assert.equal(settings.mistakeMode, 'mark', 'strict mode was off');
    database.close();

    const [backup, ...others] = backups(folder);
    assert.deepEqual(others, []);
    const copy = path.join(folder, 'backups', backup);
    assert.deepEqual(read(copy, 'SELECT title FROM books'), { title: 'Plants' });
    assert.deepEqual(read(copy, 'PRAGMA user_version'), { user_version: 0 });

    assert.ok(start(folder).result);
    assert.equal(backups(folder).length, 1, 'nothing to back up the second time');

    // The steps in the README.
    for (const end of ['', '-wal', '-shm']) fs.rmSync(path.join(folder, `typewright.db${end}`), { force: true });
    fs.copyFileSync(copy, path.join(folder, 'typewright.db'));
    assert.equal(start(folder).result[0][0].title, 'Plants');
  });

  it('starts a new library without a backup', () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'typewright-update-'));
    assert.deepEqual(start(folder).result[0], []);
    assert.deepEqual(backups(folder), []);
    assert.deepEqual(read(path.join(folder, 'typewright.db'), 'PRAGMA user_version'), { user_version: SCHEMA_VERSION });
  });

  it('leaves a library from a newer version alone', () => {
    const { folder, database } = library(`${firstDatabase} PRAGMA user_version = ${SCHEMA_VERSION + 1};`);
    database.close();
    const file = path.join(folder, 'typewright.db');
    const before = fs.readFileSync(file);
    const { status, stderr } = start(folder);
    assert.equal(status, 1);
    assert.match(stderr, /did not start: .*newer version of Typewright/);
    assert.ok(before.equals(fs.readFileSync(file)));
  });

  it('changes nothing when the backup fails', () => {
    const { folder, database } = library(firstDatabase);
    database.close();
    fs.writeFileSync(path.join(folder, 'backups'), 'a file where the folder should be');
    const file = path.join(folder, 'typewright.db');
    const before = fs.readFileSync(file);
    assert.equal(start(folder).status, 1);
    assert.ok(before.equals(fs.readFileSync(file)));
  });

  it('leaves no half-made backup behind when the library is damaged', () => {
    const { folder, database } = library(
      `${firstDatabase} CREATE TABLE filler (text TEXT);
       WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 2000)
       INSERT INTO filler SELECT printf('%0500d', i) FROM n;`,
    );
    database.close();
    const file = path.join(folder, 'typewright.db');
    const damaged = fs.readFileSync(file);
    damaged.fill(0xff, damaged.length / 2, damaged.length / 2 + 8192);
    fs.writeFileSync(file, damaged);
    assert.equal(start(folder).status, 1);
    assert.deepEqual(backups(folder), []);
    assert.ok(damaged.equals(fs.readFileSync(file)));
  });

  it('changes nothing when the update itself fails, and leaves no backup behind however often it starts', () => {
    // Stops the update after most new columns are added.
    const { folder, database } = library(`${firstDatabase}
      CREATE TRIGGER stop BEFORE UPDATE ON settings BEGIN SELECT RAISE(ABORT, 'stop'); END;`);
    database.close();
    for (let time = 0; time < 2; time += 1) {
      const { status, stdout, stderr } = start(folder);
      assert.notEqual(status, 0);
      assert.match(stdout, /Backed up your library/);
      assert.match(stderr, /stop/);
      assert.deepEqual(backups(folder), []);
    }
    const file = path.join(folder, 'typewright.db');
    assert.equal(read(file, "SELECT 1 FROM pragma_table_info('books') WHERE name = 'source_url'"), undefined);
    assert.deepEqual(read(file, 'PRAGMA user_version'), { user_version: 0 });
  });
});
