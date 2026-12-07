# TakeNote

A Firefox extension for saving references while browsing.

| What | How | Saved to |
|---|---|---|
| Current video or page | `Alt+Shift+S` or the toolbar button | `youtube.md` / `pages.md` |
| A link, without opening it | Right-click the link, **Save link to TakeNote** | `youtube.md` / `pages.md` |
| Image | Right-click the image, **Save image to TakeNote** | `images/` |

Files go to `Documents\TakeNote` unless you change it. A notification and a badge on the button show
the result: `✓` saved, `=` already saved, `✗` failed.

Select some text before saving a page to use it as the entry's summary.

## Changing the save folder

Right-click the toolbar button and choose **Change save folder…**. Type a full
path or press **Browse…**, then **Save**. Files already saved stay where they
are; move them yourself if you want one continuous `youtube.md`.

## Duplicates

Nothing is saved twice; the badge shows `=` instead.

- **Videos and pages** are compared by address. `http`/`https`, `www.`, a
  trailing slash, `#section` and tracking parameters are ignored.
- **Images** are compared by content, whatever their name or source. A resized
  or re-compressed copy counts as a different image.

`hashes.txt` in the save folder lists everything saved so far, one SHA-256 and a
readable label per line. So moving, renaming or deleting something does not make
it new again. **To save a deleted item again**, also delete its line in
`hashes.txt`. Each save folder has its own list.

## Example entry

```markdown
## [Video title](https://www.youtube.com/watch?v=XXXXXXXXXXX)

- **Channel:** Channel name
- **Duration:** 12:34
- **Published:** 2026-03-01
- **Saved:** 2026-12-07 20:15

> First 300 characters of the description…
```

## Install (Windows)

Requires Python 3 and Firefox 140 or newer.

1. Register the helper once, in PowerShell from this folder:

       powershell -ExecutionPolicy Bypass -File native\install.ps1

   To save somewhere else, add `-Folder "D:\Notes\TakeNote"`.
2. In Firefox open `about:debugging#/runtime/this-firefox`, choose
   **Load Temporary Add-on**, and pick `extension\manifest.json`.

A temporary add-on is removed when Firefox closes. Your files stay. To keep the
extension installed, zip the *contents* of `extension\`, upload the zip to
[addons.mozilla.org](https://addons.mozilla.org/developers/) as an **unlisted**
add-on, and install the signed `.xpi` it returns.

If you move this folder, run `install.ps1` again. To change the shortcut, open
`about:addons`, the gear menu, **Manage Extension Shortcuts**.

## Design

    Firefox extension  --native messaging-->  native/host.py  -->  files on disk

An extension cannot append to a file by itself, so a small Python script does
the writing. It runs only while saving. You can edit, reorder or delete
entries in the markdown files by hand (see **Duplicates** about re-saving).

- `extension/background.js` – triggers, metadata collection, feedback
- `extension/lib.js` – URL parsing and markdown formatting
- `extension/extract.js` – reads a page's metadata
- `native/host.py` – appends notes, writes images, skips duplicates

### Adding a new kind of reference

Add an entry to `SAVERS` in `extension/background.js`, above `pages`:

```js
{
  file: "github",                                   // -> github.md
  label: "Repository",
  match: (url) => new URL(url).hostname === "github.com",
  collect: collectPage,                             // or your own function
},
```

A collector returns `{ url, title, fields: [[label, value]], description }`.

## Tests

    node --test tests/test_lib.js
    python tests/test_host.py

## Privacy

Nothing is sent to any server of ours. To collect metadata the extension asks
the saved site (and YouTube for videos) for the page, as your browser would.
