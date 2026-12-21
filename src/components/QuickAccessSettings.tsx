import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Loader2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { getAuthToken, preferencesAPI, settingsAPI } from "@/lib/api";
import { QUICK_ACCESS_KEY, quickAccessLinks, resourceChoices, shortcutIds } from "@/lib/quick-access";
import { useQuickAccessResources } from "@/hooks/useQuickAccessResources";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

export default function QuickAccessSettings({ company = false }: { company?: boolean }) {
  const { user } = useAuth();
  const data = useQuickAccessResources(company ? "company" : "personal");
  const [ids, setIds] = useState<string[]>([]);
  const [inherited, setInherited] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const retryValue = useRef<string[] | null>(null);
  const mounted = useRef(true);
  const currentOwner = useRef(data.owner);
  currentOwner.current = data.owner;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    if (data.loading || data.error) return;
    const selected = shortcutIds(company ? data.company : data.personal);
    setInherited(selected === undefined);
    setIds(quickAccessLinks(data.categories, data.company, company ? undefined : data.personal).map(link => link.id));
    setMessage(""); setFailed(false);
  }, [data.version, data.owner]);
  const choices = resourceChoices(data.categories);
  const edit = (next: string[]) => { setIds(next); setMessage("Unsaved changes. Save to update your dashboard."); setFailed(false); };
  const save = async (value: string[] | null) => {
    if (saving) return;
    const owner = data.owner, token = getAuthToken();
    retryValue.current = value;
    setSaving(true); setFailed(false); setMessage("Saving shortcuts...");
    try {
      const result = company
        ? await settingsAPI.update(QUICK_ACCESS_KEY, value, "json")
        : await preferencesAPI.set(QUICK_ACCESS_KEY, value);
      if (!mounted.current || currentOwner.current !== owner || getAuthToken() !== token) return;
      if (!result.success) throw Error(result.message || "Save failed. Your selection is still here.");
      setInherited(value === null);
      setIds(value ?? quickAccessLinks(data.categories, company ? undefined : data.company, undefined).map(link => link.id));
      setMessage(value === null ? (company ? "Saved. Automatic resource ordering is active." : "Saved. You are using company defaults.") : "Saved. Your shortcuts will appear on the dashboard.");
    } catch (error) {
      if (mounted.current && currentOwner.current === owner && getAuthToken() === token) {
        setFailed(true); setMessage(error instanceof Error ? error.message : "Save failed. Your selection is still here.");
      }
    } finally {
      if (mounted.current && currentOwner.current === owner) setSaving(false);
    }
  };
  if (company && user?.role !== "admin") return null;
  const prefix = company ? "company-quick-access" : "personal-quick-access";
  return <Card id={prefix}>
    <CardHeader>
      <CardTitle>{company ? "Company Quick Access" : "My Quick Access"}</CardTitle>
      <CardDescription>{company ? "Choose up to three default resource shortcuts for the dashboard. Each employee only sees resources they can access." : "Choose up to three dashboard shortcuts in your preferred order, or use the company defaults. Only resources you can access are listed."}</CardDescription>
    </CardHeader>
    <CardContent className="space-y-4">
      {data.loading ? <p role="status">Loading shortcuts...</p> : data.error ? <div><p role="alert" className="text-sm text-destructive">{data.error}</p><Button variant="outline" className="mt-3" onClick={() => void data.reload()}>Retry loading shortcuts</Button></div> : <>
        <p className="text-sm text-muted-foreground">{inherited ? (company ? "Currently using automatic resource ordering." : "Currently using company defaults.") : "Currently using a saved custom selection."} Leave all choices empty and save to hide Quick Access.</p>
        <fieldset disabled={saving} className="min-w-0 space-y-3">
          <legend className="sr-only">Ordered Quick Access shortcuts</legend>
          {[0, 1, 2].map(index => <div key={index} className="space-y-1.5">
            <Label htmlFor={`${prefix}-${index}`}>Shortcut {index + 1}</Label>
            <div className="flex min-w-0 gap-2">
              <select id={`${prefix}-${index}`} value={ids[index] || ""} onChange={event => { const next = [...ids]; next[index] = event.target.value; edit(next.filter(Boolean)); }} className="h-10 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
                <option value="">No shortcut</option>
                {choices.filter(link => link.id === ids[index] || !ids.includes(link.id)).map(link => <option key={link.id} value={link.id}>{link.title} — {link.categoryName}</option>)}
              </select>
              <Button type="button" variant="outline" size="icon" disabled={!ids[index] || index === 0} aria-label={`Move shortcut ${index + 1} up`} onClick={() => { const next = [...ids]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; edit(next); }}><ArrowUp className="h-4 w-4" /></Button>
              <Button type="button" variant="outline" size="icon" disabled={!ids[index] || index >= ids.length - 1} aria-label={`Move shortcut ${index + 1} down`} onClick={() => { const next = [...ids]; [next[index + 1], next[index]] = [next[index], next[index + 1]]; edit(next); }}><ArrowDown className="h-4 w-4" /></Button>
            </div>
          </div>)}
        </fieldset>
        {!choices.length && <p className="text-sm text-muted-foreground">No resources are currently available.</p>}
        <div className="flex flex-wrap gap-2">
          <Button disabled={saving} onClick={() => void save(ids)}>{saving && <Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />}{company ? "Save company shortcuts" : "Save my shortcuts"}</Button>
          <Button variant="outline" disabled={saving} onClick={() => void save(null)}>{company ? "Use automatic ordering" : "Use company defaults"}</Button>
          <Button variant="ghost" disabled={saving || !ids.length} onClick={() => edit([])}>Clear selection</Button>
        </div>
        <p role={failed ? "alert" : "status"} aria-live="polite" className={`text-sm ${failed ? "text-destructive" : "text-muted-foreground"}`}>{message}</p>
        {failed && <Button variant="outline" onClick={() => void save(retryValue.current)}>Retry saving shortcuts</Button>}
      </>}
    </CardContent>
  </Card>;
}
