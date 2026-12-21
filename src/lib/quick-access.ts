import type { URLCategory, URLLink } from "./api";

export const QUICK_ACCESS_KEY = "quick_access_resource_ids";
export type QuickAccessLink = URLLink & { categoryName: string };

// Missing/malformed configuration inherits; an explicit empty array hides the row.
export function shortcutIds(value: unknown): string[] | undefined {
  if (typeof value === "string") {
    try { value = JSON.parse(value); } catch { return undefined; }
  }
  if (!Array.isArray(value) || value.length > 3 || value.some(id => typeof id !== "string" || !id.trim())) return undefined;
  return [...new Set(value)];
}

export function resourceChoices(categories: URLCategory[]): QuickAccessLink[] {
  const seen = new Set<string>();
  return categories.flatMap(category => (category.links || []).flatMap(link => {
    if (seen.has(link.id)) return [];
    seen.add(link.id);
    return [{ ...link, categoryName: category.name }];
  }));
}

export function quickAccessLinks(categories: URLCategory[], company: unknown, personal: unknown): QuickAccessLink[] {
  const choices = resourceChoices(categories);
  const selected = shortcutIds(personal) ?? shortcutIds(company);
  if (selected === undefined) return choices.slice(0, 3);
  const permitted = new Map(choices.map(link => [link.id, link]));
  return selected.flatMap(id => permitted.has(id) ? [permitted.get(id)!] : []).slice(0, 3);
}
