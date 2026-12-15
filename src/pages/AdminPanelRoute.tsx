import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarDays, LogOut, Menu, User } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { settingsAPI } from "@/lib/api";
import AdminPanel from "./AdminPanel";
import AdminSideNavigation from "@/components/AdminSideNavigation";
import BoardroomAdministration from "@/components/BoardroomAdministration";
import ToolbarUserMenu from "@/components/ToolbarUserMenu";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";

// Scoped room access does not mount the general administration data hooks.
function ScopedBoardroomPanel() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [logo, setLogo] = useState("/logo.png");
  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  useEffect(() => { settingsAPI.getAll().then((result) => { if (result.data?.logo_url) setLogo(result.data.logo_url); }); }, []);
  const sidebar = {
    logoUrl: logo,
    items: [{ key: "boardroom", label: "Boardroom", icon: CalendarDays, active: true }],
    onNavigate: navigate,
    onSelect: () => navigate("/admin?section=boardroom&view=reports"),
    onSettings: () => navigate("/profile"),
    onHelp: () => navigate("/dashboard"),
  };
  return <div className="flex h-[100dvh] bg-background text-foreground">
    <div className="hidden shrink-0 md:block"><AdminSideNavigation {...sidebar} collapsed={collapsed} onToggleCollapse={() => setCollapsed(!collapsed)} /></div>
    {mobile && <div className="fixed inset-0 z-20 bg-background md:hidden"><AdminSideNavigation {...sidebar} onClose={() => setMobile(false)} /></div>}
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
      <header className="flex min-h-[71px] items-center justify-between gap-3 border-b px-4 md:px-7" style={{ backgroundColor: "var(--header-bg, hsl(var(--card)))", color: "var(--header-text, inherit)" }}>
        <span className="text-sm font-semibold">Admin Panel</span>
        <div className="flex items-center gap-3"><ToolbarUserMenu name={user?.name || "User"} avatar={user?.avatar} role={user?.role}>
          <DropdownMenuItem onClick={() => navigate("/profile")}><User className="mr-2 h-4 w-4" />Profile</DropdownMenuItem>
          <DropdownMenuItem onClick={() => { logout(); navigate("/"); }}><LogOut className="mr-2 h-4 w-4" />Log out</DropdownMenuItem>
        </ToolbarUserMenu><Button variant="ghost" size="icon" className="md:hidden" aria-label="Open admin menu" aria-expanded={mobile} onClick={() => setMobile(true)}><Menu className="h-5 w-5" /></Button></div>
      </header>
      <main className="flex-1 overflow-auto p-4 sm:p-6"><BoardroomAdministration /></main>
    </div>
  </div>;
}

export default function AdminPanelRoute() {
  const { user } = useAuth();
  return ["admin", "editor"].includes(user?.role) ? <AdminPanel /> : <ScopedBoardroomPanel />;
}
