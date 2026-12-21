# Typed room metadata implementation checkpoint

Native structured storage replaces MRBS deployment-specific custom room columns. Administrators configure ordered typed definitions, labels, nullability, exact integer/decimal constraints, defaults, source column mappings and retirement. Room managers edit values through their current area/room grants; being an editor grants no management access. Employee metadata remains escaped React text. Retired values remain stored and visible to managers.

Definition changes lock the common booking policy and affected room rows, validate all existing values, and use a configuration revision. An incompatible change writes nothing. Room saves with stale definitions fail explicitly. Exact SQL decimals and integers beyond JSON's safe range are converted to strings; unmapped custom source columns are reported before import. Source-ID replay retains native room edits. No production import ran.

Six real Express/MariaDB test groups and two data-only Python converter tests pass. The full booking suite passed 118 tests before the final extra ambiguous source-map validation; all six field groups passed again after it. Separate TypeScript and Vite checks pass. **ADMIN-15 remains in progress**: native browser form/display checks, visual review and remaining complete source/native comparisons have not been recorded yet.
