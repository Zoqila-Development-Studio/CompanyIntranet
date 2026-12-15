import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, LogOut, Settings, User } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { settingsAPI } from "@/lib/api";
import ToolbarUserMenu from "./ToolbarUserMenu";
import { DropdownMenuItem, DropdownMenuSeparator } from "./ui/dropdown-menu";

export default function WorkspaceShell({
  children,
  title,
  fullHeight = false,
  canLeave = () => true,
}: {
  children: ReactNode;
  title: string;
  fullHeight?: boolean;
  canLeave?: () => boolean;
}) {
  const { user, logout } = useAuth(),
    navigate = useNavigate();
  const [logo, setLogo] = useState("/logo.png");
  useEffect(() => {
    settingsAPI.getAll().then((r) => {
      if (r.data?.logo_url) setLogo(r.data.logo_url);
    });
  }, []);
  return (
    <div
      className={`${fullHeight ? "h-[100dvh] overflow-hidden" : "min-h-[100dvh]"} flex flex-col bg-background text-foreground`}
    >
      <header
        className="flex min-h-16 shrink-0 items-center justify-between gap-3 border-b px-4 sm:px-6"
        style={{
          backgroundColor: "var(--header-bg, hsl(var(--card)))",
          color: "var(--header-text, inherit)",
        }}
      >
        <Link
          to="/dashboard"
          onClick={(e) => {
            if (!canLeave()) e.preventDefault();
          }}
          className="flex items-center gap-3 rounded-md"
        >
          <img
            src={logo}
            alt="Company portal"
            className="h-9 max-w-24 object-contain"
          />
          <span className="hidden text-sm font-semibold sm:block">{title}</span>
        </Link>
        <div className="flex items-center gap-3">
          <Link
            to="/dashboard"
            onClick={(e) => {
              if (!canLeave()) e.preventDefault();
            }}
            className="flex items-center gap-1 text-sm"
          >
            <ArrowLeft size={16} />{" "}
            <span className="hidden sm:inline">Dashboard</span>
          </Link>
          <ToolbarUserMenu
            beforeNavigate={canLeave}
            name={user?.name || "User"}
            avatar={user?.avatar}
            role={user?.role}
          >
            <DropdownMenuItem
              onClick={() => {
                if (canLeave()) navigate("/profile");
              }}
            >
              <User className="mr-2 h-4 w-4" />
              Profile
            </DropdownMenuItem>
            {["admin", "editor"].includes(user?.role) && (
              <DropdownMenuItem
                onClick={() => {
                  if (canLeave()) navigate("/admin");
                }}
              >
                <Settings className="mr-2 h-4 w-4" />
                Admin Panel
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                if (canLeave()) {
                  logout();
                  navigate("/");
                }
              }}
            >
              <LogOut className="mr-2 h-4 w-4" />
              Log out
            </DropdownMenuItem>
          </ToolbarUserMenu>
        </div>
      </header>
      {children}
    </div>
  );
}
