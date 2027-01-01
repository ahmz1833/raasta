# Changelog

## Unreleased

## [0.2.1](https://github.com/ahmz1833/raasta/compare/notes-v0.2.0...notes-v0.2.1) (2027-01-01)


### Features

* **editor:** add Mermaid styles, fix bidirectional labels and unify code highlighting ([#93](https://github.com/ahmz1833/raasta/issues/93)) ([17f4577](https://github.com/ahmz1833/raasta/commit/17f457748bd1ad0f38e6907750199c621a0d8323))
* **editor:** share interactive outlines across visual mode and VS Code previews ([#90](https://github.com/ahmz1833/raasta/issues/90)) ([2e0894b](https://github.com/ahmz1833/raasta/commit/2e0894b4f8dbd20a1578d8e910132e009f6f31ec))

## [0.2.0](https://github.com/ahmz1833/raasta/compare/notes-v0.1.0...notes-v0.2.0) (2026-12-31)

### Fixes

- In mixed Persian and English text, the left and right arrow keys now follow wrapped lines in order, even when a word spans two lines. Hold Shift to select text along the same path.
- In split view, clicking a link such as `#install` in the preview now scrolls to the heading in the same note.

### Updates

- Notes now uses [Raasta 1.0.0](https://github.com/ahmz1833/raasta/releases/tag/v1.0.0).
- Updated the packages for nine built-in fonts, including Vazirmatn, Estedad, Parastoo and Roboto.

## [notes-v0.1.0](https://github.com/ahmz1833/raasta/releases/tag/notes-v0.1.0) — 2026-12-25

### Features

- import Raasta Notes into apps/notes ([d58ffe7](https://github.com/ahmz1833/raasta/commit/d58ffe77ff49fdc983612f72d24bd4b762e1663d))
- polish rename, fonts, workspaces, settings animations and themed mark ([f37c837](https://github.com/ahmz1833/raasta/commit/f37c837d472201f942933932d3e338b230cc5c96))
- use app dialogs, preserve navigation after rename and support standalone builds ([a805986](https://github.com/ahmz1833/raasta/commit/a805986b8eea450318221bea6438da8733f0d251))
- add English and Persian user guides and document standalone builds ([360751c](https://github.com/ahmz1833/raasta/commit/360751c851b88ab1de67e5494f1a28302a542b74))
- support ordered text and code fonts with offline storage ([547c502](https://github.com/ahmz1833/raasta/commit/547c50291e77228301f59871de7f734d5fc3bea7))
- version Notes independently and publish tested releases to GHCR ([72c57ef](https://github.com/ahmz1833/raasta/commit/72c57ef33c152bb14f1e3048d598d140730c5001))
- import Raasta Notes from raasta-notes main at 939f4ee ([5b25737](https://github.com/ahmz1833/raasta/commit/5b25737aa89a9483e5fc57a9db91a5e3115141e3))

### Fixes

- regenerate PWA icons without top-right dot ([8502dfe](https://github.com/ahmz1833/raasta/commit/8502dfeabf85ef638fe07fcb0c32441f9af3d95b))
- preserve mixed line endings and protect case-only file renames ([ba8eff7](https://github.com/ahmz1833/raasta/commit/ba8eff7a10893b802c97d4dfbb14fb9490f906fd))
- check standalone builds and retain tested images for two weeks ([4abe9c1](https://github.com/ahmz1833/raasta/commit/4abe9c1e808b01a7f7d065ce7d802e706686aa06))
- apply repository formatting to the remaining app files ([ff6a3c3](https://github.com/ahmz1833/raasta/commit/ff6a3c39c4f53ca474d8e3fafc8c7109abb9ca39))
- protect drafts and file imports and separate editor shortcuts ([0849d29](https://github.com/ahmz1833/raasta/commit/0849d29e6745641eac316d48427b3e1a9409a33b))
- centralize English and Persian copy and check translation parity ([7ec0a5d](https://github.com/ahmz1833/raasta/commit/7ec0a5d70a526e7bd75aa6c23df3ba1ad88ed760))
- document workspaces, shortcuts and root build commands ([9cf38d7](https://github.com/ahmz1833/raasta/commit/9cf38d797ace69825ffc2cd77fe7826c3b3fad3e))
- use the shared workspace, compiler and CI test suite ([3653d6d](https://github.com/ahmz1833/raasta/commit/3653d6d3f6e81d8a58b1800c829624e5e5b2857f))

### Other changes

- retry connection resets during Nginx startup ([7640141](https://github.com/ahmz1833/raasta/commit/76401417672686e11b1fc257539e569a0a27baab))
- test the Docker image in shared CI and publish through a manual release ([bb6db95](https://github.com/ahmz1833/raasta/commit/bb6db95bfb6484673798696be76d7354147f92f6))
