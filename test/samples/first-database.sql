-- A library made by the first version of Typewright (commit e6d3175).
CREATE TABLE books (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  title            TEXT    NOT NULL,
  author           TEXT    NOT NULL DEFAULT 'Unknown',
  source_name      TEXT    NOT NULL,
  format           TEXT    NOT NULL,
  char_count       INTEGER NOT NULL,
  word_count       INTEGER NOT NULL,
  block_count      INTEGER NOT NULL,
  typeable_count   INTEGER NOT NULL,
  code_block_count INTEGER NOT NULL DEFAULT 0,
  image_count      INTEGER NOT NULL DEFAULT 0,
  position_idx     INTEGER NOT NULL DEFAULT 0,
  cover_asset_id   INTEGER,
  added_at         INTEGER NOT NULL,
  last_opened_at   INTEGER
);

CREATE TABLE assets (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id  INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  rel_path TEXT    NOT NULL,
  mime     TEXT    NOT NULL,
  width    INTEGER,
  height   INTEGER,
  bytes    INTEGER NOT NULL
);
CREATE INDEX assets_book_idx ON assets (book_id);

CREATE TABLE blocks (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id  INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  idx      INTEGER NOT NULL,
  kind     TEXT    NOT NULL,
  text     TEXT    NOT NULL,
  section  TEXT,
  label    TEXT,
  lang     TEXT,
  asset_id INTEGER REFERENCES assets(id) ON DELETE SET NULL,
  note     TEXT
);
CREATE INDEX blocks_book_idx ON blocks (book_id, idx);

CREATE TABLE sessions (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  book_id          INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  ended_at         INTEGER NOT NULL,
  duration_ms      INTEGER NOT NULL,
  keystrokes       INTEGER NOT NULL,
  correct_chars    INTEGER NOT NULL,
  errors           INTEGER NOT NULL,
  blocks_completed INTEGER NOT NULL,
  prose_chars      INTEGER NOT NULL DEFAULT 0,
  prose_ms         INTEGER NOT NULL DEFAULT 0,
  code_chars       INTEGER NOT NULL DEFAULT 0,
  code_ms          INTEGER NOT NULL DEFAULT 0,
  wpm              INTEGER NOT NULL,
  accuracy_bp      INTEGER NOT NULL,
  errors_by_key    TEXT    NOT NULL DEFAULT '{}'
);
CREATE INDEX sessions_book_idx ON sessions (book_id);

CREATE TABLE settings (
  id                    INTEGER PRIMARY KEY,
  theme                 TEXT    NOT NULL DEFAULT 'system',
  chunk_size            INTEGER NOT NULL DEFAULT 240,
  strict_mode           INTEGER NOT NULL DEFAULT 1,
  normalize_punctuation INTEGER NOT NULL DEFAULT 1,
  skip_code             INTEGER NOT NULL DEFAULT 0,
  auto_indent           INTEGER NOT NULL DEFAULT 1,
  sound_on_error        INTEGER NOT NULL DEFAULT 0,
  font_size             INTEGER NOT NULL DEFAULT 20,
  typeface              TEXT    NOT NULL DEFAULT 'serif'
);
INSERT OR IGNORE INTO settings (id) VALUES (1);
UPDATE settings SET strict_mode = 0, font_size = 24;
INSERT INTO books VALUES (1, 'Plants', 'OwnerA', 'plants.epub', 'epub', 27, 6, 2, 2, 0, 0, 1, NULL, 1700000000000, NULL);
INSERT INTO blocks VALUES (1, 1, 0, 'heading', 'Watering', 'Watering', NULL, NULL, NULL, NULL);
INSERT INTO blocks VALUES (2, 1, 1, 'prose', 'Water them early.', 'Watering', NULL, NULL, NULL, NULL);
INSERT INTO sessions VALUES (1, 1, 1700000000000, 60000, 310, 300, 3, 2, 300, 60000, 0, 0, 60, 9900, '{}');
