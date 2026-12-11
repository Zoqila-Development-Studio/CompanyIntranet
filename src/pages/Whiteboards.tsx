import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Copy, PenLine, Plus, Trash2, Upload, RefreshCw } from "lucide-react";
import WorkspaceShell from "@/components/WorkspaceShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  whiteboardRequest as api,
  type WhiteboardScene,
  type WhiteboardSummary,
} from "@/lib/whiteboards";

export default function Whiteboards() {
  const navigate = useNavigate(),
    fileInput = useRef<HTMLInputElement>();
  const [boards, setBoards] = useState<WhiteboardSummary[]>([]),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [rename, setRename] = useState<WhiteboardSummary | null>(null),
    [title, setTitle] = useState(""),
    [remove, setRemove] = useState<WhiteboardSummary | null>(null);
  const load = async () => {
    setLoading(true);
    setError("");
    try {
      setBoards(await api(""));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    load();
  }, []);
  const create = async () => {
    setBusy(true);
    setError("");
    try {
      const board = await api("", "POST", { title: "Untitled whiteboard" });
      navigate("/whiteboards/" + board.id);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const duplicate = async (board: WhiteboardSummary) => {
    setBusy(true);
    setError("");
    try {
      const copy = await api("/" + board.id + "/duplicate", "POST", {});
      navigate("/whiteboards/" + copy.id);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const importBoard = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      if (file.size > 8 * 1024 * 1024)
        throw Error("Import exceeds the 8 MB whiteboard limit");
      const raw = JSON.parse(await file.text());
      if (raw.type !== "excalidraw" || ![1, 2].includes(raw.version))
        throw Error("Choose a valid .excalidraw drawing");
      const scene = await api<WhiteboardScene>("/validate", "POST", {
        scene: {
          elements: raw.elements,
          appState: raw.appState || {},
          files: raw.files || {},
        },
      });
      const board = await api("", "POST", {
        title:
          file.name.replace(/\.excalidraw$/i, "").slice(0, 160) ||
          "Imported whiteboard",
        scene,
      });
      navigate("/whiteboards/" + board.id);
    } catch (e) {
      setError(e.message || "This drawing could not be imported");
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };
  return (
    <WorkspaceShell title="My Whiteboards">
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-widest text-muted-foreground">
              Your workspace
            </p>
            <h1 className="text-3xl font-semibold">My Whiteboards</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              A private space to sketch ideas and work things out. Only you can
              access your boards.
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              <Upload size={16} className="mr-2" />
              Import
            </Button>
            <Button onClick={create} disabled={busy}>
              <Plus size={16} className="mr-2" />
              New whiteboard
            </Button>
          </div>
        </div>
        <input
          ref={fileInput}
          type="file"
          aria-label="Import Excalidraw drawing"
          accept=".excalidraw,application/json"
          className="hidden"
          onChange={(e) => importBoard(e.target.files?.[0])}
        />
        {error && (
          <div
            role="alert"
            className="mb-6 rounded-lg border border-destructive bg-card p-4 text-sm text-destructive"
          >
            {error}
            <Button variant="link" onClick={load}>
              Retry loading boards
            </Button>
          </div>
        )}
        {loading ? (
          <p role="status" className="py-12 text-center text-muted-foreground">
            Loading your whiteboards…
          </p>
        ) : error && !boards.length ? null : boards.length ? (
          <>
            <p className="mb-4 text-xs text-muted-foreground">
              Most recently edited first · {boards.length}{" "}
              {boards.length === 1 ? "board" : "boards"}
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {boards.map((board) => (
                <article
                  key={board.id}
                  className="group overflow-hidden rounded-xl border bg-card shadow-sm transition-shadow hover:shadow-md"
                >
                  <button
                    className="block w-full p-5 text-left"
                    onClick={() => navigate("/whiteboards/" + board.id)}
                  >
                    <span className="mb-5 flex h-24 items-center justify-center rounded-lg bg-muted/60 text-primary">
                      <PenLine size={32} strokeWidth={1.3} />
                    </span>
                    <h2 className="truncate text-base font-semibold">
                      {board.title}
                    </h2>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Edited{" "}
                      {new Date(board.updated_at).toLocaleString(undefined, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </p>
                  </button>
                  <div className="flex items-center gap-1 border-t px-3 py-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() => {
                        setRename(board);
                        setTitle(board.title);
                      }}
                    >
                      Rename
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={"Duplicate " + board.title}
                      disabled={busy}
                      onClick={() => duplicate(board)}
                    >
                      <Copy size={16} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="ml-auto text-destructive"
                      aria-label={"Delete " + board.title}
                      disabled={busy}
                      onClick={() => setRemove(board)}
                    >
                      <Trash2 size={16} />
                    </Button>
                  </div>
                </article>
              ))}
            </div>
          </>
        ) : (
          <section className="flex min-h-[360px] flex-col items-center justify-center rounded-xl border border-dashed bg-card px-6 text-center">
            <span className="mb-5 rounded-full bg-primary/10 p-5 text-primary">
              <PenLine size={32} />
            </span>
            <h2 className="text-xl font-semibold">Make room for an idea</h2>
            <p className="mb-6 mt-2 max-w-sm text-sm text-muted-foreground">
              Draw, add notes and images, then pick up where you left off on
              another device.
            </p>
            <Button disabled={busy} onClick={create}>
              <Plus size={16} className="mr-2" />
              Create your first whiteboard
            </Button>
          </section>
        )}
        <Dialog
          open={!!rename}
          onOpenChange={(open) => {
            if (!open && !busy) setRename(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Rename whiteboard</DialogTitle>
              <DialogDescription>
                Choose a title you can easily find in your library.
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                try {
                  await api("/" + rename.id, "PATCH", {
                    title,
                    revision: rename.revision,
                  });
                  setRename(null);
                  await load();
                } catch (e) {
                  setError(e.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Input
                aria-label="Whiteboard title"
                required
                maxLength={160}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <Button className="mt-4" disabled={busy}>
                Save title
              </Button>
              {error && (
                <p role="alert" className="mt-3 text-sm text-destructive">
                  {error}
                </p>
              )}
            </form>
          </DialogContent>
        </Dialog>
        <Dialog
          open={!!remove}
          onOpenChange={(open) => {
            if (!open && !busy) setRemove(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Delete this whiteboard?</DialogTitle>
              <DialogDescription>
                “{remove?.title}” and its images will be permanently deleted.
                This cannot be undone.
              </DialogDescription>
            </DialogHeader>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setRemove(null)}
              >
                Keep whiteboard
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await api(
                      "/" + remove.id + "?revision=" + remove.revision,
                      "DELETE",
                    );
                    setRemove(null);
                    await load();
                  } catch (e) {
                    setError(e.message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Delete whiteboard
              </Button>
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </DialogContent>
        </Dialog>
      </main>
    </WorkspaceShell>
  );
}
