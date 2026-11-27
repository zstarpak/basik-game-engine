# Implementation Plan: Project Storage and Export

- [x] 1. Library with IndexedDB and memory backends; tests and the library property
  - _Requirements: 1.1–1.5_
- [x] 2. Studio persistence: debounced saves to the Library, last-opened project, migration, saved-at status, fallback message
  - _Requirements: 1.1, 1.2, 1.4, 1.5_
- [x] 3. Projects dialog: list, open, new, duplicate, delete, import file
  - _Requirements: 1.3, 2.1, 2.2_
- [x] 4. Data files for game BASIC in the runtime, studio and player
  - _Requirements: 3.1, 3.2_
- [x] 5. Player, Vite plugin and buildStandaloneHtml; Export button; tests and the embedding property
  - _Requirements: 4.1–4.5_
- [x] 6. Checkpoint: full check passes and commit
