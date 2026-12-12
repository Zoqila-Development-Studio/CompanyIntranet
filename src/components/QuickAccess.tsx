import { ChevronRight } from "lucide-react";
import { type URLCategory } from "@/lib/api";
import { resourceHref } from "@/lib/resources";
import ResourceIcon from "@/components/ResourceIcon";

export default function QuickAccess({ categories, loading }: { categories: URLCategory[]; loading: boolean }) {
  const links = categories.flatMap(category => (category.links || []).map(link => ({ ...link, categoryName: category.name }))).slice(0, 3);
  if (loading || !links.length) return null;
  return <section aria-labelledby="quick-access-title" className="mb-8">
    <h2 id="quick-access-title" className="mb-3 text-lg font-semibold">Quick Access</h2>
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
      {links.map(link => <a key={link.id} href={resourceHref(link.url)} target="_blank" rel="noopener noreferrer"
        className="flex min-h-20 items-center gap-3 rounded-lg border bg-card p-4 hover:border-primary/50 hover:bg-muted/50">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><ResourceIcon icon={link.icon} iconUrl={link.icon_url} /></span>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{link.title}</span><span className="mt-1 block truncate text-xs text-muted-foreground">{link.description || link.categoryName}</span></span>
        <ChevronRight className="h-4 w-4 shrink-0" />
      </a>)}
    </div>
  </section>;
}
