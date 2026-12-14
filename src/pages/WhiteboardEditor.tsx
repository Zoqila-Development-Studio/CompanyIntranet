import "@/lib/excalidraw-config";
import {
  Excalidraw,
  MainMenu,
  CaptureUpdateAction,
  convertToExcalidrawElements,
  exportToBlob,
  serializeAsJSON,
} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  ImagePlus,
  Loader2,
  Save,
  Upload,
} from "lucide-react";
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
import { useAuth } from "@/contexts/AuthContext";
import { useWhiteboardDocument } from "@/hooks/useWhiteboardDocument";
import {
  downloadBlob,
  filename,
  sceneSnapshot,
  whiteboardRequest as api,
  type WhiteboardDocument,
  type WhiteboardScene,
} from "@/lib/whiteboards";

export default function WhiteboardEditor() {
  const { id } = useParams();
  const [board, setBoard] = useState<WhiteboardDocument | null>(null),
    [error, setError] = useState("");
  const load = () => {
    setBoard(null);
    setError("");
    api<WhiteboardDocument>("/" + id)
      .then(setBoard)
      .catch((e) => setError(e.message));
  };
  useEffect(() => {
    let live = true;
    setBoard(null);
    setError("");
    api<WhiteboardDocument>("/" + id)
      .then((data) => {
        if (live) setBoard(data);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, [id]);
  if (!board)
    return (
      <WorkspaceShell title="Whiteboard">
        <main className="p-8 text-center">
          {error ? (
            <>
              <p role="alert" className="mb-4 text-destructive">
                {error}
              </p>
              <Button onClick={load}>Retry</Button>
            </>
          ) : (
            <p role="status">Opening whiteboard…</p>
          )}
        </main>
      </WorkspaceShell>
    );
  return <Editor key={board.id} board={board} />;
}
function Editor({ board }: { board: WhiteboardDocument }) {
  const { user } = useAuth(),
    navigate = useNavigate();
  const doc = useWhiteboardDocument(board, user.id),
    editor = useRef<ExcalidrawImperativeAPI | null>(null),
    fileInput = useRef<HTMLInputElement>(),
    imageInput = useRef<HTMLInputElement>();
  const [error, setError] = useState(""),
    [working, setWorking] = useState(false),
    [showReload, setShowReload] = useState(false);
  const onChange = useCallback(
    (elements: readonly any[], state: any, files: any) => {
      doc.change({ scene: sceneSnapshot(elements, state, files) });
    },
    [doc.change],
  );
  const save = useRef(doc.save);
  save.current = doc.save;
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        e.stopImmediatePropagation();
        save.current();
      }
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, []);
  const exportDrawing = () => {
    try {
      const { scene, title } = doc.current.current;
      const contents = serializeAsJSON(
        scene.elements,
        scene.appState,
        scene.files,
        "local",
      );
      downloadBlob(
        new Blob([contents], { type: "application/json" }),
        filename(title) + ".excalidraw",
      );
    } catch (e) {
      setError(e.message);
    }
  };
  const exportPNG = async () => {
    setWorking(true);
    setError("");
    try {
      const { scene, title } = doc.current.current;
      if (!scene.elements.some((e) => !e.isDeleted))
        throw Error("Add something to the board before exporting an image");
      const blob = await exportToBlob({
        elements: scene.elements,
        appState: {
          ...editor.current.getAppState(),
          ...scene.appState,
          exportBackground: true,
          exportEmbedScene: false,
        },
        files: scene.files,
        mimeType: "image/png",
        maxWidthOrHeight: 4096,
      });
      downloadBlob(blob, filename(title) + ".png");
    } catch (e) {
      setError(e.message);
    } finally {
      setWorking(false);
    }
  };
  const importDrawing = async (file?: File) => {
    if (!file) return;
    setWorking(true);
    setError("");
    try {
      if (file.size > 8 * 1024 * 1024)
        throw Error("Drawing exceeds the 8 MB import limit");
      const raw = JSON.parse(await file.text());
      if (raw.type !== "excalidraw" || ![1, 2].includes(raw.version))
        throw Error("Choose a valid .excalidraw file");
      const scene = await api<WhiteboardScene>("/validate", "POST", {
        scene: {
          elements: raw.elements,
          appState: raw.appState || {},
          files: raw.files || {},
        },
      });
      if (
        !window.confirm(
          "Replace the current drawing with this import? Export your current drawing first if you want to keep a separate copy.",
        )
      )
        return;
      editor.current.addFiles(Object.values(scene.files));
      editor.current.updateScene({
        elements: scene.elements,
        appState: { ...editor.current.getAppState(), ...scene.appState },
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      doc.change({ scene });
    } catch (e) {
      setError(e.message || "Drawing import failed");
    } finally {
      setWorking(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };
  const fileId = async (file: File) => {
    if (
      !["image/png", "image/jpeg", "image/gif", "image/webp"].includes(
        file.type,
      ) ||
      file.size > 4 * 1024 * 1024
    ) {
      setError("Choose a PNG, JPEG, GIF or WebP image up to 4 MB");
      throw Error("Unsupported image type or size");
    }
    // File IDs identify scene assets; ownership is enforced by the API.
    // SubtleCrypto is unavailable on the existing HTTP intranet host.
    const bytes = crypto.subtle
      ? new Uint8Array(await crypto.subtle.digest("SHA-1", await file.arrayBuffer()))
      : crypto.getRandomValues(new Uint8Array(20));
    return [...bytes]
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("");
  };
  const addImage = async (file?: File) => {
    if (!file) return;
    setWorking(true);
    setError("");
    try {
      const id = await fileId(file),
        dataURL = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
      const data = { id, mimeType: file.type, dataURL, created: Date.now() };
      await api("/validate", "POST", {
        scene: { elements: [], appState: {}, files: { [id]: data } },
      });
      const bitmap = await createImageBitmap(file);
      const state = editor.current.getAppState(),
        scale = Math.min(1, 220 / Math.max(bitmap.width, bitmap.height));
      const elements = convertToExcalidrawElements([
        {
          type: "image",
          x: -state.scrollX + 100 / state.zoom.value,
          y: -state.scrollY + 120 / state.zoom.value,
          width: bitmap.width * scale,
          height: bitmap.height * scale,
          fileId: id,
          status: "saved",
        },
      ] as any);
      bitmap.close();
      editor.current.addFiles([data as any]);
      editor.current.updateScene({
        elements: [...editor.current.getSceneElements(), ...elements],
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
    } catch (e) {
      setError(e.message || "Image could not be added");
    } finally {
      setWorking(false);
      if (imageInput.current) imageInput.current.value = "";
    }
  };
  const saveCopy = async () => {
    setWorking(true);
    setError("");
    try {
      const id = await doc.saveCopy();
      navigate("/whiteboards/" + id);
    } catch (e) {
      setError(e.message);
    } finally {
      setWorking(false);
    }
  };
  const labels = {
    saved: "Saved",
    saving: "Saving…",
    unsaved: "Unsaved changes",
    failed: "Save failed",
    conflict: "Save conflict",
  };
  return (
    <WorkspaceShell title="Whiteboard" fullHeight canLeave={doc.canLeave}>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-card p-3 sm:px-5">
        <Button
          variant="ghost"
          size="sm"
          className="shrink-0"
          onClick={() => {
            if (doc.canLeave()) navigate("/whiteboards");
          }}
        >
          <ArrowLeft size={16} className="mr-1" />
          <span>My Whiteboards</span>
        </Button>
        <Input
          aria-label="Whiteboard title"
          maxLength={160}
          value={doc.title}
          onChange={(e) => doc.change({ title: e.target.value })}
          className="min-w-32 flex-1 border-transparent bg-transparent font-semibold focus:border-input sm:max-w-sm"
        />
        <div
          role="status"
          aria-live="polite"
          className={`flex items-center gap-1.5 text-xs ${doc.status === "failed" || doc.status === "conflict" ? "text-destructive" : "text-muted-foreground"}`}
          data-save-status={doc.status}
        >
          {doc.status === "saving" ? (
            <Loader2 size={14} className="animate-spin" />
          ) : doc.status === "saved" ? (
            <CheckCircle2 size={14} />
          ) : null}
          {labels[doc.status]}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <Button
            size="sm"
            variant="outline"
            onClick={() => doc.save()}
            disabled={
              working || doc.status === "saving" || doc.status === "conflict"
            }
          >
            <Save size={15} className="mr-1" />
            {doc.status === "failed" ? "Retry save" : "Save"}
          </Button>
          <Button
            aria-label="Add image"
            size="sm"
            variant="ghost"
            disabled={working}
            onClick={() => imageInput.current?.click()}
          >
            <ImagePlus size={15} className="mr-1" />
            <span className="hidden sm:inline">Image</span>
          </Button>
          <Button
            aria-label="Import drawing"
            size="sm"
            variant="ghost"
            disabled={working}
            onClick={() => fileInput.current?.click()}
          >
            <Upload size={15} className="mr-1" />
            <span className="hidden sm:inline">Import</span>
          </Button>
          <Button size="sm" variant="outline" onClick={exportDrawing}>
            .excalidraw
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={working}
            onClick={exportPNG}
          >
            <Download size={15} className="mr-1" />
            PNG
          </Button>
        </div>
      </div>
      {(doc.status === "conflict" || doc.status === "failed") && (
        <div
          role="alert"
          className="flex shrink-0 flex-wrap items-center gap-2 border-b border-destructive/30 bg-card px-4 py-3 text-sm"
        >
          <p className="mr-auto max-w-3xl">{doc.message}</p>
          {doc.status === "failed" && (
            <Button size="sm" variant="outline" onClick={() => doc.save()}>
              Retry save
            </Button>
          )}
          <Button size="sm" disabled={working} onClick={saveCopy}>
            Save as separate board
          </Button>
          {doc.status === "conflict" && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setShowReload(true)}
            >
              Reload latest
            </Button>
          )}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="shrink-0 border-b bg-card px-4 py-2 text-sm text-destructive"
        >
          {error}
          <Button variant="link" size="sm" onClick={() => setError("")}>
            Dismiss
          </Button>
        </div>
      )}
      <input
        ref={fileInput}
        type="file"
        aria-label="Import drawing"
        accept=".excalidraw,application/json"
        className="hidden"
        onChange={(e) => importDrawing(e.target.files?.[0])}
      />
      <input
        ref={imageInput}
        type="file"
        aria-label="Add image"
        accept="image/png,image/jpeg,image/gif,image/webp"
        className="hidden"
        onChange={(e) => addImage(e.target.files?.[0])}
      />
      <div
        className="whiteboard-canvas min-h-0 flex-1"
        aria-label="Whiteboard drawing canvas"
      >
        <Excalidraw
          key={doc.canvasKey}
          excalidrawAPI={(value) => {
            editor.current = value;
          }}
          initialData={{
            ...doc.scene,
            appState: {
              ...doc.scene.appState,
              theme:
                doc.scene.appState.theme ||
                (document.documentElement.classList.contains("dark")
                  ? "dark"
                  : "light"),
            },
          }}
          onChange={onChange}
          generateIdForFile={fileId}
          validateEmbeddable={() => false}
          viewModeEnabled={working || !!doc.recovery}
          name={doc.title}
          aiEnabled={false}
          UIOptions={{
            canvasActions: {
              export: false,
              saveToActiveFile: false,
              loadScene: false,
              saveAsImage: false,
            },
          }}
        >
          <MainMenu>
            <MainMenu.Item onSelect={() => fileInput.current?.click()}>
              Import .excalidraw
            </MainMenu.Item>
            <MainMenu.Item onSelect={exportDrawing}>
              Export .excalidraw
            </MainMenu.Item>
            <MainMenu.Item onSelect={exportPNG}>Export PNG</MainMenu.Item>
            <MainMenu.Separator />
            <MainMenu.DefaultItems.ClearCanvas />
            <MainMenu.DefaultItems.ChangeCanvasBackground />
            <MainMenu.DefaultItems.ToggleTheme />
          </MainMenu>
        </Excalidraw>
      </div>
      <Dialog open={!!doc.recovery} onOpenChange={() => {}}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Unsaved browser draft found</DialogTitle>
            <DialogDescription>
              A previous session left unsaved work for this board. Restore it to
              review and save, or keep the confirmed server version.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={doc.discardRecovery}>
              Keep server version
            </Button>
            <Button onClick={doc.restore}>Restore unsaved draft</Button>
          </div>
          {doc.message && (
            <p role="alert" className="text-sm text-destructive">
              {doc.message}
            </p>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={showReload} onOpenChange={setShowReload}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reload the latest saved board?</DialogTitle>
            <DialogDescription>
              This replaces the drawing currently in this tab. Save it as a
              separate board or export it first to preserve your work.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                exportDrawing();
              }}
            >
              Export unsaved drawing
            </Button>
            <Button
              onClick={() => {
                doc.discardUnsaved();
                window.location.reload();
              }}
            >
              Reload latest
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </WorkspaceShell>
  );
}
