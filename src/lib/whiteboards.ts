export interface WhiteboardScene {
  elements: any[];
  appState: Record<string, any>;
  files: Record<string, any>;
}
export interface WhiteboardSummary {
  id: string;
  title: string;
  revision: number;
  updated_at: string;
  created_at?: string;
}
export interface WhiteboardDocument extends WhiteboardSummary {
  scene: WhiteboardScene;
}
export class WhiteboardApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export async function whiteboardRequest<T = any>(
  path = "",
  method = "GET",
  data?: unknown,
): Promise<T> {
  const controller = new AbortController(),
    timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(
      (import.meta.env.VITE_API_URL || "").replace(/\/$/, "") +
        "/whiteboards" +
        path,
      {
        method,
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${localStorage.getItem("auth_token") || ""}`,
          "Content-Type": "application/json",
        },
        ...(data === undefined ? {} : { body: JSON.stringify(data) }),
      },
    );
    const result = await response
      .json()
      .catch(() => ({
        message: "The server could not save this whiteboard. Please retry.",
      }));
    if (!response.ok || !result.success)
      throw new WhiteboardApiError(
        response.status,
        result.code || "",
        response.status === 401
          ? "Your session expired. Sign in in another tab, then retry to keep your work."
          : result.message || "Whiteboard request failed",
      );
    return result.data;
  } catch (e) {
    if (e instanceof WhiteboardApiError) throw e;
    throw new Error(
      controller.signal.aborted
        ? "The request timed out. Your work is still here; please retry."
        : "Connection interrupted. Your work is still here; retry when connected.",
    );
  } finally {
    clearTimeout(timeout);
  }
}
const settings = [
  "viewBackgroundColor",
  "gridSize",
  "gridStep",
  "gridModeEnabled",
  "scrollX",
  "scrollY",
  "zoom",
  "theme",
  "currentItemStrokeColor",
  "currentItemBackgroundColor",
  "currentItemFillStyle",
  "currentItemStrokeWidth",
  "currentItemStrokeStyle",
  "currentItemRoughness",
  "currentItemOpacity",
  "currentItemFontFamily",
  "currentItemFontSize",
  "currentItemTextAlign",
  "currentItemStartArrowhead",
  "currentItemEndArrowhead",
  "currentItemRoundness",
  "exportBackground",
  "exportWithDarkMode",
  "exportScale",
  "exportEmbedScene",
];
// Exclude transient editor state (selection, collaborators, cursors and menus).
export function sceneSnapshot(
  elements: readonly any[],
  state: Record<string, any>,
  files: Record<string, any>,
): WhiteboardScene {
  const appState = Object.fromEntries(
    settings
      .filter((key) => state[key] !== undefined)
      .map((key) => [key, state[key]]),
  );
  const referenced = new Set(
    elements.filter((e) => e.type === "image").map((e) => e.fileId),
  );
  return {
    // Excalidraw restores an empty binding list as [], even when a freshly
    // drawn element used null. Store both forms identically so reopening a
    // saved shape cannot dirty the document or create a spurious conflict.
    elements: JSON.parse(
      JSON.stringify(
        elements.map((element) => ({
          ...element,
          boundElements: element.boundElements || [],
        })),
      ),
    ),
    appState: JSON.parse(JSON.stringify(appState)),
    files: Object.fromEntries(
      Object.entries(files)
        .filter(([id]) => referenced.has(id))
        .map(([id, file]) => [
          id,
          {
            id: file.id,
            dataURL: file.dataURL,
            mimeType: file.mimeType,
            created: file.created,
          },
        ]),
    ),
  };
}
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const filename = (title: string) =>
  title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-").slice(0, 100) ||
  "whiteboard";
