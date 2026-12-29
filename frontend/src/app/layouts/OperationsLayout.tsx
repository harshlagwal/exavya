import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  FileSearch,
  FlaskConical,
  Gavel,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareHeart,
  Mic,
  ShieldAlert,
  UserPlus,
  X,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ExavyaLogo } from "../../components/brand/ExavyaLogo";
import { Button } from "../../components/ui/Button";
import { getGeminiLiveStatus } from "../../features/gemini-live-lab/geminiLiveService";
import { useLogout, useMe } from "../../lib/auth/useAuth";

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

const STAFF_NAV_GROUPS: NavGroup[] = [
  {
    id: "ops",
    label: "Operations",
    items: [
      {
        to: "/operations/overview",
        label: "Students & Papers",
        icon: <LayoutDashboard className="h-4 w-4 shrink-0" />,
      },
      {
        to: "/operations/reviews",
        label: "Proctoring Reviews",
        icon: <ShieldAlert className="h-4 w-4 shrink-0" />,
      },
      {
        to: "/operations/examinations",
        label: "Candidate Reports",
        icon: <FileSearch className="h-4 w-4 shrink-0" />,
      },
      {
        to: "/operations/appeals",
        label: "Appeals",
        icon: <Gavel className="h-4 w-4 shrink-0" />,
      },
      {
        to: "/operations/interviews",
        label: "AI Interviews",
        icon: <Mic className="h-4 w-4 shrink-0" />,
      },
      {
        to: "/operations/assessments",
        label: "Assessments",
        icon: <ClipboardList className="h-4 w-4 shrink-0" />,
      },
      {
        to: "/operations/admin",
        label: "Staff Invites & Audit",
        icon: <UserPlus className="h-4 w-4 shrink-0" />,
      },
      {
        to: "/operations/analytics",
        label: "Visitor Analytics",
        icon: <BarChart3 className="h-4 w-4 shrink-0" />,
      },
      {
        to: "/operations/feedback",
        label: "Feedback",
        icon: <MessageSquareHeart className="h-4 w-4 shrink-0" />,
      },
    ],
  },
];

export function OperationsLayout({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [opsOpen, setOpsOpen] = useState(true);

  const { data: me } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();

  const isSuperAdmin =
    Boolean(me?.roles?.includes("SUPER_ADMIN")) || Boolean(me?.permissions?.includes("role:assign"));

  const geminiStatusQuery = useQuery({
    queryKey: ["gemini-live-status"],
    queryFn: getGeminiLiveStatus,
    enabled: isSuperAdmin,
    retry: false,
    staleTime: 60_000,
  });

  const navGroups: NavGroup[] =
    isSuperAdmin && geminiStatusQuery.data?.enabled
      ? [
          ...STAFF_NAV_GROUPS,
          {
            id: "dev",
            label: "Developer Tools",
            items: [
              {
                to: "/dev/gemini-live-lab",
                label: "Gemini Live Lab",
                icon: <FlaskConical className="h-4 w-4 shrink-0" />,
              },
            ],
          },
        ]
      : STAFF_NAV_GROUPS;

  const handleLogout = async () => {
    try {
      await logout();
    } finally {
      navigate("/staff/login");
    }
  };

  const getInitials = (fullName?: string | null, email?: string | null) => {
    const source = (fullName || "").trim();
    if (source) {
      const parts = source.split(/\s+/).filter(Boolean);
      if (parts.length >= 2) {
        return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
      }
      return parts[0].slice(0, 2).toUpperCase();
    }
    return (email || "SA").slice(0, 2).toUpperCase();
  };

  const isItemActive = (to: string) =>
    location.pathname === to ||
    (to === "/operations/examinations" &&
      location.pathname.startsWith("/operations/examinations"));

  const handleNavClick = (_to: string, onDone?: () => void) => {
    onDone?.();
  };

  const navLinkClass = (active: boolean) =>
    `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      active
        ? "bg-[#1877F2]/10 text-[#1877F2]"
        : "text-[#14233B] hover:bg-[#F5F7FA] hover:text-[#14233B]"
    }`;

  return (
    <div className="h-dvh min-h-0 overflow-hidden flex bg-[#F5F7FA] text-[#172235]">
      <aside
        className={`relative hidden h-full min-h-0 lg:flex lg:flex-col border-r border-[#E2E7EF] bg-white transition-all duration-200 ${
          sidebarCollapsed ? "lg:w-[76px]" : "lg:w-64"
        }`}
      >
        <button
          type="button"
          aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          onClick={() => setSidebarCollapsed((c) => !c)}
          className="absolute -right-3.5 top-5 z-20 inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#E2E7EF] bg-white text-[#5B6779] shadow-sm hover:bg-[#F5F7FA] hover:text-[#14233B] transition-colors"
        >
          {sidebarCollapsed ? (
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>

        <div
          className={`flex h-16 items-center border-b border-[#E2E8F0] ${
            sidebarCollapsed ? "justify-center px-2" : "px-5"
          }`}
        >
          <Link to="/" aria-label="Exavya Home" className="flex items-center">
            <ExavyaLogo variant={sidebarCollapsed ? "mark" : "full"} size={sidebarCollapsed ? "sm" : "md"} />
          </Link>
        </div>

        <nav aria-label="Operations Navigation" className="flex-1 p-3 overflow-y-auto">
          {navGroups.map((group) => (
            <div key={group.id} className="flex flex-col gap-1">
              {!sidebarCollapsed && (
                <button
                  type="button"
                  onClick={() => setOpsOpen((o) => !o)}
                  aria-expanded={opsOpen}
                  className="flex items-center justify-between px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] hover:text-[#14233B]"
                >
                  <span>{group.label}</span>
                  {opsOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>
              )}
              {(sidebarCollapsed || opsOpen) && (
                <div className="flex flex-col gap-0.5">
                  {group.items.map((item) => (
                    <Link
                      key={item.to}
                      to={item.to}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={`${navLinkClass(isItemActive(item.to))} ${
                        sidebarCollapsed ? "justify-center px-0" : ""
                      }`}
                      onClick={() => handleNavClick(item.to)}
                    >
                      {item.icon}
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          ))}
        </nav>

        <div className="border-t border-[#E2E7EF] p-3">
          <Button
            variant="ghost"
            size="sm"
            className={`w-full ${sidebarCollapsed ? "justify-center px-0" : "justify-start"}`}
            onClick={handleLogout}
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!sidebarCollapsed && <span>Sign out</span>}
          </Button>
        </div>
      </aside>

      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#14233B]/30"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-64 flex-col bg-white border-r border-[#E2E7EF]">
            <div className="flex h-16 items-center justify-between border-b border-[#E2E8F0] px-4">
              <ExavyaLogo variant="full" size="sm" />
              <button
                type="button"
                aria-label="Close sidebar"
                onClick={() => setSidebarOpen(false)}
                className="p-2 rounded-lg text-[#5B6779]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 flex flex-col gap-1">
              {navGroups.flatMap((g) => g.items).map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className={navLinkClass(isItemActive(item.to))}
                  onClick={() => handleNavClick(item.to, () => setSidebarOpen(false))}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </Link>
              ))}
            </nav>
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full overflow-hidden">
        <header className="h-16 shrink-0 border-b border-[#E2E7EF] bg-white px-4 sm:px-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open sidebar"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E7EF]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="text-base font-semibold text-[#14233B]">{title}</h1>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden sm:inline rounded-full bg-[#1877F2]/10 px-2.5 py-1 text-[11px] font-medium text-[#1877F2]">
              {me?.roles?.join(", ") || "STAFF"}
            </span>
            <Link
              to="/operations/profile"
              title={me?.full_name ?? me?.email ?? "Staff Profile"}
              aria-label="Open Staff Profile"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#14233B] text-xs font-semibold text-white hover:bg-[#1E293B] transition-colors"
            >
              {getInitials(me?.full_name, me?.email)}
            </Link>
          </div>
        </header>

        <main className="relative flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
