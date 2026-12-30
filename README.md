# Typewright

A local-first typing trainer for the books you already own. It reads EPUB, PDF, Markdown, HTML, and plain text, and turns each one into a typing session that keeps the book's structure intact:

- **Prose** is normalised and kept as whole paragraphs, exactly as the source lays them out
- **Code listings** are typed verbatim — indentation, braces, and newlines included
- **Figures** are extracted from the file, stored locally, and shown inline as you type past them

![Typing a C# listing from a book. Finished paragraphs show speed and accuracy. In the listing, a wrong key is marked in red with the typed letter above it, and the rest of the code is still gray.](docs/typing.png)

<details>
<summary>More screenshots: library and progress</summary>

![The library with three books. Each card shows how much of the book is typed.](docs/library.png)

![The progress page: average speed, best session, accuracy and time typed, a chart of the last 14 active days, the characters missed most, and a table by book.](docs/stats.png)

</details>

Everything you import and type is stored locally. There is no account, no sync, and no telemetry. The only outbound requests are ones you start: importing a URL fetches that page, its figures, and any video poster frames.

## Quick start

```bash
docker compose up -d --build
```

Then open <http://localhost:5000>.

On Windows there is a launcher that also opens a dedicated app window:

```powershell
.\Start-Typewright.ps1            # start and open
.\Start-Typewright.ps1 -Rebuild   # rebuild the image first
.\Start-Typewright.ps1 -Stop      # shut down
```

App mode (`chrome.exe --app=...`) matters more than it sounds: it removes the tab strip and with it the browser shortcuts that would otherwise fire mid-sentence. `Ctrl+W` cannot be intercepted by a web page, so the launcher removes the tab it would close.

### With the ready-made image

This doesn't need the source code, but **it only works from the first release on, and there is no release yet.** Replace `VERSION` with one from the [releases page](https://github.com/BenCoden/typewright/releases), such as `v1.2.3`:

```bash
docker run -d --name typewright --restart unless-stopped -p 127.0.0.1:5000:5000 -v typewright-data:/data ghcr.io/bencoden/typewright:VERSION
```

Then open <http://localhost:5000>. Keep `127.0.0.1` in the command: without it, other devices can reach the app.

- **Update:** run `docker rm -f typewright`, then the command above with the new version. Your library is in the `typewright-data` volume and stays.
- **Back up:** run `docker stop typewright`, `docker cp typewright:/data typewright-backup` and `docker start typewright`.
- [Pages that need JavaScript](#pages-that-need-javascript) need the source code and `docker compose`.

### Without Docker

This needs [Node.js](https://nodejs.org) 24 or newer.

```bash
npm install
npm run dev     # http://localhost:5000, Express + Vite on one port
```

### On your phone or another device

Typewright only answers on the computer it runs on. It has no accounts, so **anyone who can open it can read your library, and change or delete it.**

To allow other devices on your network, create a file named `.env` next to `docker-compose.yml`, and start Typewright again:

```
TYPEWRIGHT_HOST=0.0.0.0
TYPEWRIGHT_PASSWORD=choose-a-password
```

Then open `http://<address of your computer>:5000` on the other device. The browser asks for a name and a password: leave the name empty. Your own computer is asked too.

- Without a password, Typewright does not start this way.
- The password and everything you read travel over your network without encryption. Only do this on a network you trust, and never open the port to the internet.
- Remove both lines to close it again.

## Importing

Drag files onto the **Import** page (or tap **Choose files** on a phone), or drop them in `./books` and click them in the **Watched folder** panel — that directory is mounted read-only into the container.

| Format | Prose | Code listings | Figures | Notes |
| --- | --- | --- | --- | --- |
| **EPUB** | Yes | Yes, exact | Yes, with captions | The best source. Structure is explicit in the markup. |
| **PDF** | Yes | Approximate | Yes | Text is reconstructed from glyph positions, so listing boundaries and indentation are guesses. |
| **Markdown** | Yes | Yes, from fenced blocks | No | Language tags on fences are used directly. |
| **HTML** | Yes | Yes, from `<pre>` | No | External images are not fetched. |
| **TXT** | Yes | Indent-detected | No | Project Gutenberg boilerplate is stripped automatically. |

Import both formats of the same book if you like — prefer the EPUB. On a Manning MEAP, the EPUB yields exact `<pre>` listings with their `Listing 10.1 …` captions and annotation legends, while the same PDF splits some listings and mixes annotation text into the flow.

Scanned PDFs with no text layer are rejected with an explanation rather than imported as gibberish.

## Documentation sites and wikis

Paste a link on the **Import** page and Typewright types the article — not the site chrome. Navigation bars, cookie banners, "copy" buttons, edit links, and reference markers are dropped before anything reaches the page.

One page is imported at a time, but its table of contents comes with it. Every entry in that TOC is reachable from the keyboard, and an entry you have not read yet is fetched the moment you open it. Pasting one link therefore gives you the whole doc set without downloading it.

**A doc set is one entry in the library, not one per page.** Navigating the contents adds pages inside that entry; progress on the card is the sum across every page held, and opening it resumes on the page you were last reading. A doc set is identified by its host plus the root of its own contents, so the same set stays together no matter which page you paste in first. Removing the entry removes every page of it.

The external-link button — on the library card, in the typing header, and in the contents panel — opens the original page on the site.

### How a page is read

Typewright picks a route per site, best first:

| Route | Used for | What it gets |
| --- | --- | --- |
| **Markdown source** | Microsoft Learn and other docs published from Git | The original `.md` behind the page, so code fences are exact. `:::code` references are followed into the sample repository and the named `#region` is extracted. |
| **Wiki API** | MediaWiki sites, including Wikipedia | The REST content endpoint, which returns clean article HTML. |
| **Article extraction** | Everything else | The main article element, chosen by scoring candidates on text density. |
| **OpenStax textbook** | openstax.org book pages | The chapter from the archive service, so the JavaScript shell is skipped and full-quality XHTML comes through with images |
| **Sacred Texts Archive** | sacred-texts.com | Old but predictable markup, chapters typed as prose with a per-book table of contents |
| **Rendered page** | Sites that build their content in the browser | Optional. See below. |

Figures come across on all of these; the OpenStax adapter follows the archive's content-addressed resource URLs, and the mime type is read from the response header rather than guessed from an extension, so images without one still store correctly.

Microsoft Learn is worth calling out: the page you see in a browser is a JavaScript shell with no code in it at all. Typewright reads the Markdown source instead, which is why C# listings come through with their indentation intact.

### Import safety

URL import runs on the server, so every fetch is treated as untrusted. The host is resolved before the request goes out and rejected if it points at loopback, a private or link-local range (including cloud metadata addresses), or carrier-grade NAT. Redirects are followed one hop at a time and each hop is re-checked. The optional browser for pages that need JavaScript follows the same rule, for the page and for everything it loads. Embedded media is kept only when its source is `http` or `https`.

### Media and links

Figures, screenshots, and embedded video come across with the page. All of it is shown, never typed, the same as a figure.

A video embed is click-to-play. Its poster frame and real title are fetched at import time through the provider's oEmbed endpoint and stored with the page, so the block looks like a video with nothing loaded from the video host until you click it — and it still looks right offline. Clicking mounts the player with autoplay.

Some videos are restricted by their owner, and some networks are challenged by the provider, in which case the player shows its own message instead of starting. The caption keeps a direct **Watch on …** link for that case.

Links are kept rather than flattened. The words that carried a link are underlined with a dotted rule where they appear in the text, and `Ctrl+L` opens a side panel listing every destination with the block it came from — click a row to jump back to that paragraph. Links that lead to another page in the same table of contents get a **Type this page** button, so following a reference is the same gesture as opening any other page.

### Navigating a doc set

| Keys | Action |
| --- | --- |
| `Ctrl` `;` | Jump palette over the whole table of contents. Type to filter, arrows to move, `Enter` to open. |
| `Ctrl` `.` | Next page |
| `Ctrl` `,` | Previous page |
| `Ctrl` `O` | Contents panel — the doc set on one tab, this page's headings on the other |
| `Ctrl` `L` | Links on this page, and which block each came from |

A tick marks pages already in your library. The rest are one keystroke and one fetch away.

### Checking for updates

Documentation changes. The refresh button on a page's card in the library re-fetches it and compares content; if nothing changed it says so and leaves your progress alone. If it did change the page is rebuilt, which resets progress on that page.

The comparison is against the text Typewright extracted, not the raw HTML, so an improvement to the importer also counts as a change. That means a page imported by an older version can be brought up to date without deleting it.

### Two pages

**Library** shows what you have imported — one card per doc set, one per book. **Import** holds everything to do with adding new material: the URL box, the pinned book stores, the file dropzone, the paste-a-passage form, and the report. Both live on the top nav.

### Where to get books

The **Import** page has a small **Where to get books** panel with a set of well-known DRM-free stores and free-text archives pre-pinned: Project Gutenberg, Standard Ebooks, eBooks.com, Smashwords, Leanpub, Humble Bundle, StoryBundle, Manning, Open Library, Unglue.it, DigiLibraries, OpenStax, Internet Sacred Text Archive, plus links out to Entertrained's own list and the Guide to DRM-Free Living. Pins are pins — clicking opens the site in a new tab — and any pin can be removed. Adding a new one takes a name and a URL, with an optional note.

### Wrong keys are shown

A wrong keystroke leaves a small chip above the expected character, spelling out the key that was actually pressed. Spaces come through as `␣`, tabs as `⇥`, and Enter as `⏎`, so an errant modifier is not invisible. The expected character stays in place beneath the chip, so the intended word is still readable at a glance.

### Skip untypeable blocks

A transliterated scripture chapter, a Wikipedia article about a Danish town, and a Learn code sample with a smart quote all share one problem: they include characters a US keyboard cannot type. The **Keyboard layout** setting tells Typewright which characters your keyboard reaches — **US / QWERTY**, **US International**, or **Every character** — and the **Skip untypeable blocks** switch auto-advances past prose or listings that go outside the layout.

The characters that pushed a block off the layout are marked inline in the reader with a soft warning tint and a dotted underline, so it is obvious why the reader jumped past it. When a page has nothing typeable at all, the finished screen names the setting so you know which knob to turn.

### Pages that need JavaScript

Some sites ship an empty shell and assemble the article in the browser. When Typewright recognises the site — OpenStax, MediaWiki — it fetches the underlying content directly and no browser is needed. For any other JavaScript-only site, headless Chromium runs as a second container that is **off by default**:

```bash
docker compose --profile render up -d
```

Without it, such a page fails with a message saying so rather than importing something empty. Everything above the "Rendered page" row works without it.

## Typing

| Key | Behaviour |
| --- | --- |
| Printable keys | Compared against the expected character |
| `Enter` | A real character inside a listing — a faint `⏎` marks where it is due |
| `Tab` | Fills in expected indentation, up to 8 spaces |
| `Backspace` | Steps back, clearing auto-filled indentation in one move |

### Shortcuts

Typing consumes every printable key, so commands sit on modifiers. `Ctrl+/` shows this list in-session, and the **Shortcuts** page in the nav has the same list with a search box.

Ligatures are switched off everywhere text is typed. A monospace font that draws `=>` as a single arrow hides the fact that two keystrokes are expected.

| Shortcut | Does |
| --- | --- |
| `Ctrl+M` | Switch in and out of reading mode |
| `Ctrl+/` | Show the shortcut list |
| `Esc` | Pause and resume |
| `Ctrl+↓` | Skip the rest of the current line |
| `Ctrl+→` | Skip this paragraph, listing, or figure |
| `Ctrl+←` | Back to the previous paragraph |
| `Ctrl+Shift+→` / `Ctrl+Shift+←` | Jump between section headings |
| `Ctrl+Backspace` | Start this block over |
| `Ctrl+O` | Contents panel |
| `Ctrl+L` | Links on this page |
| `Ctrl+;` | Jump to any page in the table of contents |
| `Ctrl+.` / `Ctrl+,` | Next or previous page in a documentation set |

**Reading mode** is a read-only pass over the same page at its own text size and leading — nothing is scored, and the HUD gets out of the way. Because no keystrokes are being graded there, the bare keys are free for navigation:

| Key | Does |
| --- | --- |
| `↓` / `J`, `↑` / `K` | Move a block forward or back |
| `Shift+→` / `Shift+←` | Next or previous section heading |
| `Space` | Scroll normally |
| `Enter` | Start typing from here |

### How accuracy is scored

Accuracy is per character, not per keystroke:

- Each character can earn **one** bad mark. Missing the same letter four times before landing it costs one error, not four.
- Fixing a mistake, or backspacing over it, keeps the mark. Restarting the whole block (`Ctrl+Backspace`) is the only reset.
- The denominator is characters resolved, so retries do not inflate it.

A block counts as finished when the cursor reaches the end, even with a mistake left standing. **Block** mistake mode still holds the cursor on a wrong key if you want zero-error runs.

### Per-block results

Finishing a block shows a small `wpm` / `accuracy` chip under it, and a block you jump past is struck through with a **Skipped** chip. Both are saved per block, so they are still there after leaving the book, reloading, or switching pages. The **Progress** page rolls everything up by book: average and best speed, accuracy, minutes, and session count.

### Typing settings

| Setting | Options | Notes |
| --- | --- | --- |
| **On a mistake** | Block / Mark / Fix | Block holds the cursor until you type the right character. Mark leaves it visible and moves on. Fix repairs the character so the page stays readable — the error still counts and the repair earns no credit. |
| **After finishing a block** | Move on / Wait for Enter | Whether the cursor advances by itself or you set the pace. |
| **Ignore capitalisation in prose** | On / Off | Prose only. Listings always compare exactly, because case matters in code. |
| **Auto-indent code** | On / Off | Fills the next line's leading whitespace after `Enter`. Those characters are not counted as keystrokes, so they neither help nor hurt your speed. |
| **Skip code listings** | On / Off | Read listings instead of typing them. |
| **Caret style** | Line / Block / Underline | Plus a separate blink toggle. |
| **Show newline markers** | On / Off | The `⏎` at each line end inside a listing. |
| **Keep active line in position** | On / Off | Pins the line you are typing instead of scrolling the page under you. |
| **Mark incorrect words** | On / Off | Underlines the whole mistyped word, not just the missed character. |
| **Auto-pause** | 2s / 5s / 10s / Never | Idle longer than this and the session parks itself. The same threshold stops the clock, so the timer and the screen always agree about whether you are working. |
| **Tone on a mistake** | On / Off | Synthesised, not a downloaded asset. |

Reading mode has its own text size and line height, separate from the typing prompt.

## Where your data lives

```
data/
  typewright.db        SQLite: books, blocks, sessions, per-block progress, settings
  typewright.db-wal    write-ahead log
  assets/<bookId>/     figures extracted from that book
  backups/             copies of the database, made before an update changes it
```

Back up `./data` and you have backed up everything. Delete it and the app starts empty. Sessions shorter than a second or five keystrokes are discarded rather than polluting your averages.

### Updating

```bash
git pull
docker compose up -d --build
```

Without Docker, stop the app and run `git pull`, `npm ci`, `npm run build` and `npm start`.

Your library stays in `data/`. When a new version changes the database, it first saves a copy in `data/backups/`. If the copy can't be made, the app stops and changes nothing. An older version of Typewright won't open a database that a newer one has changed.

### Restoring a backup

1. Stop the app: `docker compose down`, or Ctrl+C without Docker.
2. Move `typewright.db`, `typewright.db-wal` and `typewright.db-shm` out of `data/`. The last two may not be there. Don't leave them next to a restored database: they belong to the old one and can damage it.
3. Copy the backup you want from `data/backups/` to `data/typewright.db`.
4. Start the version you used before the update. A newer one updates the restored database again.

The copies hold the text of your books, your progress and your settings, but not the figures, which updates don't touch. To be safe against a lost disk, copy the whole `data/` folder while the app is stopped. Old copies are never deleted for you.

## How it is put together

```
shared/schema.ts     Data model shared by client and server
server/import.ts     File -> ordered blocks. Format parsers and normalisation
server/web-import.ts URL -> ordered blocks. Site adapters and the guarded fetcher
server/storage.ts    SQLite access, schema creation, statistics
server/routes.ts     JSON API
client/src/lib/typing.ts        Typing engine — pure functions, no React
client/src/components/shortcuts.tsx  One shortcut list, shared by the overlay and settings
client/src/components/reader.tsx  Renders prose, listings, and figures
client/src/pages/typing.tsx     Cursor, keyboard, metrics, windowed loading
```

Two decisions are worth knowing about if you extend it:

**Blocks, not a character stream.** A book is an ordered list of `prose | heading | code | image` blocks. That single choice is what lets code be typed verbatim while prose gets normalised, and lets figures sit in the flow without being typed.

**Normalise once, at import.** Curly quotes, em dashes, ellipses, non-breaking spaces, ligatures, and soft hyphens are folded to characters a keyboard can produce, and the result is what gets stored. The typing engine then compares keystrokes to exactly what is on screen. Inside listings, curly quotes are always straightened — no real source file contains them — while everything else stays byte-exact.

Long books stay responsive because the typing view only ever holds a 60-block window in memory, refetching as the cursor moves.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Whether the app is running |
| `GET` | `/api/books` | Library |
| `GET` | `/api/books/:id/blocks?from&count` | A window of blocks |
| `GET` | `/api/books/:id/outline` | Chapter and section headings |
| `POST` | `/api/import` | Multipart upload |
| `POST` | `/api/import/text` | Paste a passage or snippet |
| `POST` | `/api/import/url` | Import a documentation or wiki page, or return the copy already held |
| `POST` | `/api/books/:id/refresh` | Re-fetch a web page and report whether it changed |
| `GET` | `/api/books/:id/context` | Table of contents, position in it, previous and next pages |
| `GET` | `/api/books/:id/links` | Links on a page, with the block each appeared in |
| `GET` | `/api/collections` | Doc sets and how much of each is imported |
| `GET` | `/api/renderer` | Whether the optional Chromium sidecar is configured and answering |
| `GET` | `/api/library` | Files in the watched folder |
| `POST` | `/api/library/import` | Import from the watched folder |
| `GET` | `/api/assets/:id` | An extracted figure |
| `GET`/`POST` | `/api/books/:id/progress` | Per-block typed and skipped results |
| `GET`/`POST`/`DELETE` | `/api/book-sources` | Pinned book stores on the Import page |
| `POST` | `/api/sessions` | Record a session |
| `GET` | `/api/stats` | Aggregates, daily series, worst keys, per-book rollup |
| `GET`/`PATCH` | `/api/settings` | Preferences |

## Roadmap

See [ROADMAP.md](ROADMAP.md) for what is planned before version 1.0.

## Contributing

Pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup, the checks a PR must pass, and what makes a change easy to review. Report security issues privately — see [SECURITY.md](SECURITY.md).

## Support

Typewright is free and open source. If it helps you, you can [buy me a coffee](https://buymeacoffee.com/bencoden) or [sponsor me on GitHub](https://github.com/sponsors/BenCoden).

## License

Typewright is licensed under the [Apache License 2.0](LICENSE). Contributions are accepted under the same license.

The books you import are not part of this project and stay yours.
