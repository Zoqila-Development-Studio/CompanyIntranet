# Ownership HTTP capture hash clarification

This supplemental note corrects the meaning of the historical HTTP event field without changing any captured artifact, event value, SQL observation, workflow result or parity status. All **75 original canonical manifest files** from commit `067cea94678d62c21320bb252b2018205a7487a9` remain byte-identical.

The original Python capture used `Path.write_text(body, encoding='utf-8')` on Windows and calculated `responseSha256` from `body.encode()` before that write. Windows text-mode writing translated LF to CRLF. Consequently, those historical event hashes describe the **decoded, credential-redacted UTF-8 response text before newline translation**, not the actual saved HTML file bytes and not an original raw HTTP body. The original response text was already decoded by requests and credential-redacted, so neither representation is a wire capture.

[Mapping](mapping.json) records the unchanged event value and the actual saved canonical byte hash for each of45 main and two preliminary responses. Removing one write-added CR before each LF from a saved capture reconstructs the original decoded/redacted text hash in all47 cases. Responses with no LF already have equal text and saved-byte hashes; the mapping records that explicitly. The original manifest already used actual saved bytes and remains authoritative; its hashes require no correction. This changes no HTTP status, submitted field, SQL outcome, ownership, copy, quota or recurrence conclusion.

The historical README, event JSON, common.py and all captures are intentionally frozen. For a future capture, write `body.encode('utf-8')` with `Path.write_bytes` and hash exactly those bytes. The separate MAIL packet follows that corrected method in its final reproducer and preserves its original event metadata as a correction artifact.

Run the supplemental verifier from this worktree with Node22:

```powershell
& ../node-runtime/node-v22.12.0.exe docs/review/phase-2/ownership-handlers-source/capture-hash-clarification/verify.cjs HEAD
```

Use `files` (default), `index` or `HEAD` to verify filesystem, staged or canonical Git bytes. The verifier checks all75 historical files plus the new sidecar manifest and the47 event-to-capture mappings. It uses command-local `core.longpaths=true`, with no Git configuration changes or network requests.
