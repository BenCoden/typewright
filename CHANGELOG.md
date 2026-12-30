# Changelog

The changes that matter when you use Typewright, newest first.

## Unreleased

Nothing has been released yet. These are the changes since the code became public.

### Before you update

- Typewright now only answers on the computer it runs on. To use it from a phone or another device, [set a password](README.md#on-your-phone-or-another-device).
- Running without Docker needs Node.js 24 or newer.
- Markdown files imported earlier may be missing text. Import them again to get all of it.

### Added

- The app backs up your library before an update changes the database, and an older version won't open a database from a newer one.
- The README explains how to update and how to restore a backup.

### Changed

- The fonts are part of the app. Opening it no longer contacts Google.
- Packages with known security problems are updated.
- Text you haven't typed yet is darker, so it is easier to read.

### Fixed

- Importing a web address can no longer reach pages on your own computer or network, including through redirects and pages that need JavaScript.
- Contents, links, shortcuts and the pause screen work without a mouse. While paused or reading, Tab moves between buttons.
- Importing Markdown no longer loses text.
- Typing a character again after a mistake no longer counts it twice.
- Typewright starts without Docker on Windows and macOS.
- "Strict mode: off" from an early version is kept when you update.
