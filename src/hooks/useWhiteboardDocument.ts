import { useCallback, useEffect, useRef, useState } from "react";
import {
  whiteboardRequest as api,
  sceneSnapshot,
  type WhiteboardDocument,
  type WhiteboardScene,
} from "@/lib/whiteboards";

export type SaveStatus = "saved" | "unsaved" | "saving" | "failed" | "conflict";
type Snapshot = { title: string; scene: WhiteboardScene };
export function useWhiteboardDocument(
  board: WhiteboardDocument,
  owner: string,
) {
  const key = `whiteboard-draft:${owner}:${board.id}`;
  // Canonicalise key order just as onChange does. Reopening an unchanged board
  // must not create a revision merely because the server reordered image keys.
  const [initial] = useState(() => ({
    title: board.title,
    scene: sceneSnapshot(
      board.scene.elements,
      board.scene.appState,
      board.scene.files,
    ),
  }));
  const current = useRef<Snapshot>(initial),
    saved = useRef(JSON.stringify(initial)),
    revision = useRef(board.revision);
  const timer = useRef<ReturnType<typeof setTimeout>>(),
    inFlight = useRef<Promise<void> | null>(null),
    conflicted = useRef(false),
    alive = useRef(true),
    draftTimer = useRef<ReturnType<typeof setTimeout>>();
  const saveRef = useRef<() => Promise<void>>();
  const [status, setStatus] = useState<SaveStatus>("saved"),
    [message, setMessage] = useState(""),
    [title, setTitle] = useState(board.title),
    [recovery, setRecovery] = useState<any>(null);
  const [scene, setScene] = useState(board.scene),
    [canvasKey, setCanvasKey] = useState(0);
  const dirty = useCallback(
    () => JSON.stringify(current.current) !== saved.current,
    [],
  );
  const backup = useCallback(() => {
    try {
      if (!dirty()) {
        sessionStorage.removeItem(key);
        return;
      }
      sessionStorage.setItem(
        key,
        JSON.stringify({
          ...current.current,
          baseRevision: revision.current,
          at: Date.now(),
        }),
      );
    } catch {
      /* A full browser store must never block the server save or export. */
    }
  }, [key, dirty]);
  useEffect(() => {
    alive.current = true;
    try {
      const draft = JSON.parse(sessionStorage.getItem(key) || "null");
      if (
        draft?.scene &&
        typeof draft.title === "string" &&
        JSON.stringify({ title: draft.title, scene: draft.scene }) !==
          saved.current
      )
        setRecovery(draft);
    } catch {
      /* ignore corrupt browser backup */
    }
    return () => {
      alive.current = false;
      clearTimeout(timer.current);
      clearTimeout(draftTimer.current);
      if (dirty()) backup();
    };
  }, [key]);
  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (conflicted.current || recovery) return;
    if (inFlight.current) return inFlight.current;
    if (!dirty()) {
      setStatus("saved");
      return;
    }
    const snapshot = current.current,
      serialized = JSON.stringify(snapshot),
      baseRevision = revision.current;
    setStatus("saving");
    setMessage("");
    const request = (async () => {
      try {
        const result = await api<{ revision: number }>("/" + board.id, "PUT", {
          ...snapshot,
          revision: baseRevision,
        });
        revision.current = result.revision;
        saved.current = serialized;
        if (!dirty()) {
          clearTimeout(draftTimer.current);
          try {
            sessionStorage.removeItem(key);
          } catch {}
        }
        if (alive.current) {
          if (dirty()) {
            setStatus("unsaved");
            timer.current = setTimeout(() => saveRef.current?.(), 900);
          } else setStatus("saved");
        }
      } catch (error) {
        backup();
        if (error.status === 409) {
          conflicted.current = true;
          clearTimeout(timer.current);
        }
        if (alive.current) {
          setStatus(error.status === 409 ? "conflict" : "failed");
          setMessage(
            error.message || "The save failed. Your work is still here.",
          );
        }
      } finally {
        inFlight.current = null;
      }
    })();
    inFlight.current = request;
    return request;
  }, [board.id, key, recovery, backup, dirty]);
  saveRef.current = save;
  const change = useCallback(
    (update: Partial<Snapshot>) => {
      if (recovery) return;
      const next = { ...current.current, ...update };
      if (JSON.stringify(next) === JSON.stringify(current.current)) return;
      current.current = next;
      if (update.title !== undefined) setTitle(update.title);
      if (!dirty()) return;
      if (!conflicted.current && !recovery) {
        setStatus(inFlight.current ? "saving" : "unsaved");
        clearTimeout(timer.current);
        timer.current = setTimeout(() => saveRef.current?.(), 900);
      }
      clearTimeout(draftTimer.current);
      draftTimer.current = setTimeout(backup, 200);
    },
    [backup, dirty, recovery],
  );
  const restore = async () => {
    try {
      const validated = await api<WhiteboardScene>("/validate", "POST", {
        scene: recovery.scene,
      });
      current.current = { title: recovery.title, scene: validated };
      setTitle(recovery.title);
      setScene(validated);
      setCanvasKey((k) => k + 1);
      if (recovery.baseRevision !== revision.current) {
        conflicted.current = true;
        setStatus("conflict");
        setMessage(
          "This browser draft is based on an older revision. Save it as a separate board to preserve both versions.",
        );
      } else {
        setStatus("unsaved");
        timer.current = setTimeout(() => saveRef.current?.(), 900);
      }
      setRecovery(null);
    } catch (e) {
      setMessage(e.message);
    }
  };
  const discardRecovery = () => {
    try {
      sessionStorage.removeItem(key);
    } catch {}
    setRecovery(null);
  };
  const discardUnsaved = () => {
    clearTimeout(timer.current);
    clearTimeout(draftTimer.current);
    saved.current = JSON.stringify(current.current);
    try {
      sessionStorage.removeItem(key);
    } catch {}
  };
  const saveCopy = async () => {
    const snapshot = current.current;
    const result = await api<{ id: string }>("", "POST", {
      title:
        (snapshot.title || "Untitled whiteboard").slice(0, 143) +
        " (recovered copy)",
      scene: snapshot.scene,
    });
    saved.current = JSON.stringify(snapshot);
    try {
      sessionStorage.removeItem(key);
    } catch {}
    return result.id;
  };
  const canLeave = () =>
    !dirty() ||
    window.confirm(
      "This whiteboard has unsaved changes. Leave now? A browser draft will be kept when storage is available. You can also export your work before leaving.",
    );
  useEffect(() => {
    const unload = (e: BeforeUnloadEvent) => {
      if (dirty()) {
        backup();
        e.preventDefault();
        e.returnValue = "";
      }
    };
    const online = () => {
      if (dirty() && !conflicted.current) saveRef.current?.();
    };
    const hide = () => {
      if (document.hidden && dirty()) backup();
    };
    window.addEventListener("beforeunload", unload);
    window.addEventListener("online", online);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("online", online);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [backup, dirty]);
  return {
    status,
    message,
    title,
    scene,
    canvasKey,
    recovery,
    change,
    save,
    saveCopy,
    canLeave,
    restore,
    discardRecovery,
    discardUnsaved,
    current,
    dirty,
  };
}
