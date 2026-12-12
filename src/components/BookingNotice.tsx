import { useEffect, useState } from "react";
import { bookingRequest as api } from "@/lib/booking-api";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
interface Notice {
  text: string;
  html: string | null;
}
interface Settings {
  text: string;
  from: string;
  until: string;
  allowedTags: string[];
  revision: number;
}
function Content({ notice }: { notice: Notice }) {
  // HTML comes only from the server's fixed tag/attribute/scheme allowlist.
  return notice.html !== null ? (
    <div
      className="max-w-none break-words text-foreground [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-2 [&_a]:focus-visible:outline [&_a]:focus-visible:outline-2 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_h2]:text-xl [&_h2]:font-semibold [&_h3]:text-lg [&_h3]:font-semibold [&_h4]:font-semibold [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_p+p]:mt-2 [&_pre]:overflow-auto [&_table]:block [&_table]:overflow-auto [&_td]:border [&_td]:p-2 [&_th]:border [&_th]:p-2 [&_ul]:list-disc [&_ul]:pl-5"
      dangerouslySetInnerHTML={{ __html: notice.html }}
    />
  ) : (
    <p className="whitespace-pre-wrap break-words">{notice.text}</p>
  );
}
export default function BookingNotice({ area }: { area: string }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  useEffect(() => {
    let current = true;
    const refresh = async () => {
      try {
        const value = await api<Notice | null>(
          "/notice" + (area ? "?area=" + encodeURIComponent(area) : ""),
        );
        if (current) setNotice(value);
      } catch {
        if (current) setNotice(null);
      }
    };
    setNotice(null);
    refresh();
    const timer = window.setInterval(refresh, 60000);
    const visible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("booking-notice-changed", refresh);
    return () => {
      current = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("booking-notice-changed", refresh);
    };
  }, [area]);
  return notice ? (
    <aside
      aria-label="Booking notice"
      className="mb-5 rounded-lg border border-primary/25 bg-card p-4 text-sm"
    >
      <Content notice={notice} />
    </aside>
  ) : null;
}
export function BookingNoticeEditor() {
  const [value, setValue] = useState<Settings | null>(null),
    [tags, setTags] = useState(""),
    [error, setError] = useState(""),
    [status, setStatus] = useState(""),
    [preview, setPreview] = useState<Notice | null>(null),
    [busy, setBusy] = useState(false);
  const load = async () => {
    try {
      const saved = await api<Settings>("/notice/settings");
      setValue(saved);
      setTags(saved.allowedTags.join(", "));
      setError("");
      setStatus("Current notice loaded");
      setPreview(null);
    } catch (e) {
      setError(e.message);
    }
  };
  useEffect(() => {
    load();
  }, []);
  const change = (key: string, text: string) => {
    setValue((v) => ({ ...v, [key]: text }));
    setStatus("Unsaved changes");
    setPreview(null);
  };
  const payload = () => ({
    ...value,
    allowedTags: tags
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean),
  });
  const submit = async (previewOnly: boolean) => {
    setBusy(true);
    setError("");
    setStatus(previewOnly ? "Preparing preview…" : "Saving…");
    try {
      if (previewOnly) {
        setPreview(
          await api<Notice | null>("/notice/preview", "POST", payload()),
        );
        setStatus(
          "Preview uses the current text; display dates still apply after saving.",
        );
      } else {
        const saved = await api<Settings>("/notice/settings", "PUT", payload());
        setValue(saved);
        setStatus("Saved");
        window.dispatchEvent(new Event("booking-notice-changed"));
      }
    } catch (e) {
      setStatus("Save not confirmed");
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      aria-label="Calendar notice settings"
      className="rounded-lg border bg-card p-4"
    >
      <h2 className="font-semibold">Calendar notice</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Show an announcement above employee availability. Dates include the
        whole day in each area’s timezone. Leave dates blank for no limit, or
        clear the text to remove the notice.
      </p>
      {value && (
        <fieldset disabled={busy} className="mt-4 space-y-4">
          <label className="block text-sm">
            Notice text
            <Textarea
              aria-label="Notice text"
              className="mt-1"
              rows={4}
              maxLength={20000}
              value={value.text}
              onChange={(e) => change("text", e.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-4">
            <label className="text-sm">
              Display from
              <Input
                type="date"
                value={value.from}
                onChange={(e) => change("from", e.target.value)}
                aria-label="Notice display from"
              />
            </label>
            <label className="text-sm">
              Display until
              <Input
                type="date"
                value={value.until}
                onChange={(e) => change("until", e.target.value)}
                aria-label="Notice display until"
              />
            </label>
          </div>
          <label className="block text-sm">
            Allowed formatting tags
            <Input
              aria-label="Notice allowed tags"
              className="mt-1"
              value={tags}
              onChange={(e) => {
                setTags(e.target.value);
                setStatus("Unsaved changes");
                setPreview(null);
              }}
              placeholder="Plain text by default; for example strong, em, a, p, br"
            />
          </label>
          <p className="text-xs text-muted-foreground">
            Optional safe HTML formatting. Links allow http, https, mailto and
            tel. Scripts, images, styles and event handlers are excluded.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button disabled={busy} onClick={() => submit(false)}>
              Save notice
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => submit(true)}
            >
              Preview notice
            </Button>
            <Button variant="ghost" disabled={busy} onClick={load}>
              Reload current notice
            </Button>
            <span role="status" className="text-sm text-muted-foreground">
              {status}
            </span>
          </div>
          {preview && (
            <aside
              aria-label="Notice preview"
              className="rounded-md border p-4"
            >
              <Content notice={preview} />
            </aside>
          )}
        </fieldset>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
