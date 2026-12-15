# Supplemental smart search source checks

Six actual read-only administrator report searches against pinned MRBS 1.13.2 commit `87e8b90a77554915cf0386fae1abd343e01969b3`, using the existing 12-record baseline. [Results](results.json), [reproducer](reproduce.mjs).

Reversed terms and straight/curly quoted phrases each match Team Standup once. `!Standup` excludes that record (11 remain). `Team.*Standup` is treated literally (zero matches). The single-letter negative `!A` is ignored (12 remain). Source configuration and records unchanged. No native or production verification is claimed. Static parser contract is in `web/jquery/datatables/datatables.js:83581–83654`; defaults are case-insensitive, smart, regex false, boundary false with diacritic normalization. Negative words are only applied when more than one character remains after `!`.

Run the reproducer from the main root with the pinned source Docker services, Playwright and privately provided synthetic `MRBS_REVIEW_PASSWORD`; it writes temporary files under main-root `tmp/phase-review/report-smart-search-readonly`. No forms are saved and no registration/booking/settings writes are performed. This supplements the frozen 20-check report-client package without changing it.
