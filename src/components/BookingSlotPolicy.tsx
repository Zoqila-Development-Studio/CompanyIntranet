export default function BookingSlotPolicy({
  policy,
  onChange,
}: {
  policy: Record<string, any>;
  onChange: (policy: Record<string, any>) => void;
}) {
  return (
    <label className="block space-y-1 text-sm">
      <span>Submitted clock times</span>
      <select
        className="h-10 w-full rounded-md border bg-card px-3 text-sm"
        value={policy.forceSlots ? "strict" : policy.slotAlignment || "free"}
        onChange={(event) =>
          onChange({
            ...policy,
            forceSlots: false,
            slotAlignment: event.target.value,
          })
        }
      >
        <option value="free">Keep exact times</option>
        <option value="round">Round outwards to slots (MRBS)</option>
        <option value="strict">Require exact slot boundaries</option>
      </select>
      <span className="block text-xs text-muted-foreground">
        Rounding moves the start earlier and the end later before checking
        limits and conflicts. Preview shows the reserved times. Existing
        reservations keep their times. Named periods use complete periods.
      </span>
    </label>
  );
}
