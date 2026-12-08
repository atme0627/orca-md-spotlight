# Spotlight (Orca plugin)

English | [日本語](README.ja.md)

![Spotlight dims everything except the line you are reading](images/cover.png)

A Markdown reader for [Orca](https://orca.dev) with a reading spotlight. The line you are reading stays bright, the lines around it fade out, and the rest of the page is dimmed. Your eyes stay at one height while the text moves past, which helps if you lose your place or reread lines in long documents.

It also renders math with KaTeX and shows local images.

## Usage

Open a `.md` file and pick **Spotlight** in the view toggle at the top of the editor. Click inside the view once, then use the keys:

| Key | Action |
| --- | --- |
| `j` / `↓` | Move the next line to the focus position |
| `k` / `↑` | Move back one line |
| `[` / `]` | Width of the bright band (1–9 lines) |
| `,` / `.` | Width of the fade (in 0.5-line steps) |
| `-` / `=` | Dimming strength |
| `;` / `'` | Height of the focus line (percent from the top) |
| `f` | Turn the spotlight on or off |
| `?` | Show the key list |

When you scroll with the mouse or trackpad, the band snaps to the line nearest the focus position. Your settings are saved and kept the next time you open a file. Your reading position is saved per document, so switching tabs brings you back to where you were.

The in-view text follows Orca's UI language (English or Japanese).

## Math and images

- `$...$` (inline) and `$$...$$` (display) are rendered with KaTeX. Amounts such as `$5` are left as text.
- Images are loaded by the plugin's worker (`worker/main.ts`). Orca doesn't tell a custom editor which file it shows, so the worker looks through your Orca projects and workspaces for the Markdown file with the same content, then reads images relative to it. Images don't load for Markdown files outside your Orca projects. The worker reads only Markdown and image files.

## Sample

`sample/sample.md` is a short text about planetary orbits with math and a figure. Open it in Spotlight to try the keys.

## Install

```sh
orca plugin install atme0627/orca-md-spotlight
```

The plugin runs code, so Orca asks you to approve it: run the command again with the `--approve <fingerprint>` it prints. To load images it runs a worker (a Node.js process with your user's access), so check the access listed before you approve.

For development, load the folder directly: `orca plugin dev load <this folder>`

## License

MIT (see `LICENSE`). Bundled libraries keep their own licenses: marked 15.0.12 (MIT) and KaTeX 0.16.22 (MIT, fonts embedded in `katex-css.js`).
