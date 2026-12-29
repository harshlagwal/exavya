import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  FileCheck2,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  ShieldCheck,
  Trash2,
  UserCircle,
  Webcam,
  X,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ExavyaLogo } from "../../components/brand/ExavyaLogo";
import { MobileBottomNav } from "../../components/mobile/MobileBottomNav";
import { MobileSheet } from "../../components/mobile/MobileSheet";
import { Button } from "../../components/ui/Button";
import { apiRequest } from "../../lib/api/client";
import { useLogout, useMe } from "../../lib/auth/useAuth";
import { isProtectedPwaRoute } from "../../lib/pwa/registerServiceWorker";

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

interface CandidateNotificationItem {
  id: string;
  category: string;
  title: string;
  body: string;
  action_url: string | null;
  is_read: boolean;
  created_at: string;
}

interface CandidateNotificationsResponse {
  unread_count: number;
  items: CandidateNotificationItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: "assessments",
    label: "Assessments",
    items: [
      { to: "/candidate/dashboard", label: "Overview", icon: <LayoutDashboard className="h-4 w-4 shrink-0" /> },
      {
        to: "/candidate/assessments",
        label: "My Assessments",
        icon: <ClipboardList className="h-4 w-4 shrink-0" />,
      },
      {
        to: "/candidate/attempts",
        label: "Attempts & Results",
        icon: <History className="h-4 w-4 shrink-0" />,
      },
      {
        to: "/candidate/reports",
        label: "Examination Reports",
        icon: <FileCheck2 className="h-4 w-4 shrink-0" />,
      },
      {
        to: "/candidate/interview",
        label: "AI Interview",
        icon: <Mic className="h-4 w-4 shrink-0" />,
      },
      {
        to: "/candidate/interview-history",
        label: "Interview History",
        icon: <History className="h-4 w-4 shrink-0" />,
      },
    ],
  },
  {
    id: "integrity",
    label: "Readiness & Integrity",
    items: [
      {
        to: "/candidate/readiness",
        label: "System Readiness",
        icon: <Webcam className="h-4 w-4 shrink-0" />,
      },
      {
        to: "/candidate/appeals",
        label: "Appeals & Reviews",
        icon: <FileCheck2 className="h-4 w-4 shrink-0" />,
      },
    ],
  },
  {
    id: "account",
    label: "Account",
    items: [
      { to: "/candidate/profile", label: "Profile & Institution", icon: <UserCircle className="h-4 w-4 shrink-0" /> },
      { to: "/candidate/proctoring-policy", label: "Proctoring Policy", icon: <ShieldCheck className="h-4 w-4 shrink-0" /> },
    ],
  },
];

export function PortalLayout({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    assessments: true,
    integrity: true,
    account: true,
  });
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const { data: me } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!me) return;
    const roles = me.roles ?? [];
    if (!roles.includes("CANDIDATE") && roles.length > 0) {
      navigate("/operations/overview", { replace: true });
    }
  }, [me, navigate]);

  useEffect(() => {
    if (location.hash) {
      const target = document.getElementById(location.hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }, [location.pathname, location.hash]);

  const notificationsQuery = useQuery({
    queryKey: ["candidate-notifications"],
    queryFn: () => apiRequest<CandidateNotificationsResponse>("/candidate/notifications"),
    retry: false,
    refetchInterval: 30000,
    refetchIntervalInBackground: false,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<CandidateNotificationItem>(`/candidate/notifications/${id}/read`, {
        method: "PATCH",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["candidate-notifications"] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () =>
      apiRequest<void>("/candidate/notifications/read-all", {
        method: "POST",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["candidate-notifications"] });
    },
  });

  const deleteNotificationMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ deleted: boolean }>(`/candidate/notifications/${id}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["candidate-notifications"] });
    },
  });

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setNotifOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleLogout = async () => {
    try {
      await logout();
    } finally {
      navigate("/login");
    }
  };

  const isItemActive = (to: string) => location.pathname === to;

  const navLinkClass = (active: boolean) =>
    `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      active
        ? "bg-[#1877F2]/10 text-[#1877F2]"
        : "text-[#14233B] hover:bg-[#F5F7FA] hover:text-[#14233B]"
    }`;

  const getInitials = (fullName?: string | null, email?: string | null) => {
    const source = (fullName || "").trim();
    if (source) {
      const parts = source.split(/\s+/).filter(Boolean);
      if (parts.length >= 2) {
        return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
      }
      return parts[0].slice(0, 2).toUpperCase();
    }
    return (email || "C").slice(0, 2).toUpperCase();
  };

  const unreadCount = notificationsQuery.data?.unread_count ?? 0;
  const notifications = notificationsQuery.data?.items ?? [];

  const handleNotificationClick = async (item: CandidateNotificationItem) => {
    if (!item.is_read) {
      try {
        await markReadMutation.mutateAsync(item.id);
      } catch {
        // Ignore transient read error on navigation
      }
    }
    setNotifOpen(false);
    if (item.action_url) {
      navigate(item.action_url);
    }
  };

  const renderNavGroups = (collapsed: boolean, onNavigate?: () => void) => (
    <div className="flex flex-col gap-3">
      {NAV_GROUPS.map((group) => {
        const isExpanded = openGroups[group.id] ?? true;
        return (
          <div key={group.id} className="flex flex-col gap-1">
            {!collapsed && (
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={isExpanded}
                className="flex items-center justify-between px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#64748B] hover:text-[#14233B] transition-colors"
              >
                <span>{group.label}</span>
                {isExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            )}
            {(collapsed || isExpanded) && (
              <div className="flex flex-col gap-0.5 transition-all duration-200">
                {group.items.map((item) => (
                  <Link
                    key={item.to}
                    to={item.to}
                    title={collapsed ? item.label : undefined}
                    className={`${navLinkClass(isItemActive(item.to))} ${
                      collapsed ? "justify-center px-0" : ""
                    }`}
                    onClick={onNavigate}
                  >
                    {item.icon}
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="h-dvh min-h-0 overflow-hidden flex bg-[#F5F7FA] text-[#172235]">
      {/* Desktop Collapsible Sidebar */}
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
        <nav aria-label="Portal Navigation" className="flex-1 p-3 overflow-y-auto">
          {renderNavGroups(sidebarCollapsed)}
        </nav>
        <div className="border-t border-[#E2E7EF] p-3">
          <Button
            variant="ghost"
            size="sm"
            className={`w-full ${sidebarCollapsed ? "justify-center px-0" : "justify-start"}`}
            onClick={handleLogout}
            title={sidebarCollapsed ? "Sign out" : undefined}
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!sidebarCollapsed && <span>Sign out</span>}
          </Button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#14233B]/30"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-64 flex-col bg-white border-r border-[#E2E7EF]">
            <div className="flex h-16 items-center justify-between border-b border-[#E2E8F0] px-4">
              <Link to="/" aria-label="Exavya Home">
                <ExavyaLogo variant="full" size="sm" />
              </Link>
              <button
                type="button"
                aria-label="Close sidebar"
                onClick={() => setSidebarOpen(false)}
                className="p-2 rounded-lg text-[#5B6779]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 overflow-y-auto">
              {renderNavGroups(false, () => setSidebarOpen(false))}
            </nav>
            <div className="border-t border-[#E2E7EF] p-4">
              <Button variant="ghost" size="sm" className="w-full justify-start" onClick={handleLogout}>
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </Button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 h-full overflow-hidden">
        {/* Mobile Compact Top Navigation Bar (<768px only) */}
        <header className="exavya-mobile-topbar md:hidden shrink-0 border-b border-[#E2E7EF] bg-white/95 backdrop-blur-md">
          <div className="flex h-14 items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              {location.pathname !== "/candidate/dashboard" && (
                <button
                  type="button"
                  aria-label="Go back"
                  onClick={() => navigate(-1)}
                  className="inline-flex h-11 w-11 -ml-1.5 shrink-0 items-center justify-center rounded-full text-[#14233B] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>
              )}
              <h1 className="truncate text-[17px] font-semibold tracking-[-0.01em] text-[#14233B]">
                {title}
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                aria-label="Notifications"
                aria-expanded={notifOpen}
                onClick={() => setNotifOpen((o) => !o)}
                className="relative inline-flex h-11 w-11 items-center justify-center rounded-full text-[#14233B] hover:bg-[#F1F5F9] transition-colors cursor-pointer"
              >
                <Bell className="h-5 w-5" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#1877F2] px-1 text-[10px] font-semibold text-white">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              <Link
                to="/candidate/profile"
                title={me?.full_name ?? me?.email ?? "Candidate Profile"}
                aria-label="Open Candidate Profile"
                className="inline-flex h-11 w-11 items-center justify-center rounded-full"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#1877F2] text-[11px] font-semibold tracking-wide text-white shadow-sm">
                  {getInitials(me?.full_name, me?.email)}
                </span>
              </Link>
            </div>
          </div>
        </header>

        {/* Desktop & Tablet Header (>=768px — pixel-identical to pre-M2) */}
        <header className="hidden md:flex h-16 shrink-0 border-b border-[#E2E7EF] bg-white px-4 sm:px-6 items-center justify-between">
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

          <div className="flex items-center gap-3 text-sm text-[#5B6779]">
            {/* Right-side Notification Bell */}
            <div className="relative" ref={notifRef}>
              <button
                type="button"
                aria-label="Notifications"
                aria-expanded={notifOpen}
                onClick={() => setNotifOpen((o) => !o)}
                className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E7EF] bg-white text-[#14233B] hover:bg-[#F5F7FA] transition-colors"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#1877F2] px-1 text-[10px] font-semibold text-white">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div
                  role="dialog"
                  aria-label="Notifications panel"
                  className="hidden md:block absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-[#E2E7EF] bg-white shadow-xl z-50 overflow-hidden"
                >
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#14233B]">Notifications</span>
                      {unreadCount > 0 && (
                        <span className="rounded-full bg-[#1877F2]/10 px-2 py-0.5 text-[11px] font-medium text-[#1877F2]">
                          {unreadCount} new
                        </span>
                      )}
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => markAllReadMutation.mutate()}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1877F2] hover:underline"
                      >
                        <CheckCheck className="h-3.5 w-3.5" />
                        Mark all read
                      </button>
                    )}
                  </div>

                  <div className="max-h-80 overflow-y-auto divide-y divide-[#F1F5F9]">
                    {notificationsQuery.isLoading ? (
                      <p className="p-4 text-xs text-[#5B6779]">Loading notifications...</p>
                    ) : notifications.length === 0 ? (
                      <p className="p-6 text-center text-xs text-[#5B6779]">
                        You are all caught up. No notifications yet.
                      </p>
                    ) : (
                      notifications.map((item) => (
                        <div
                          key={item.id}
                          className={`w-full px-4 py-3 hover:bg-[#F8FAFC] transition-colors flex items-start gap-2.5 ${
                            item.is_read ? "opacity-75" : "bg-[#1877F2]/[0.03]"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleNotificationClick(item)}
                            className="flex-1 min-w-0 text-left flex items-start gap-3 cursor-pointer"
                          >
                            <span
                              className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${
                                item.is_read ? "bg-transparent" : "bg-[#1877F2]"
                              }`}
                              aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <p className="text-xs font-semibold text-[#14233B] truncate">
                                  {item.title}
                                </p>
                                <span className="text-[10px] uppercase tracking-wider text-[#64748B] shrink-0">
                                  {item.category}
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-[#5B6779] line-clamp-2">{item.body}</p>
                              <p className="mt-1 text-[11px] text-[#94A3B8]">
                                {new Date(item.created_at).toLocaleString()}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete notification ${item.title}`}
                            title="Delete notification"
                            disabled={deleteNotificationMutation.isPending}
                            onClick={(e) => {
                              e.stopPropagation();
                              deleteNotificationMutation.mutate(item.id);
                            }}
                            className="mt-0.5 p-1.5 rounded-md text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEE2E2]/60 transition-colors shrink-0 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <Link
              to="/candidate/profile"
              title={me?.full_name ?? me?.email ?? "Candidate Profile"}
              aria-label="Open Candidate Profile"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#1877F2] text-xs font-semibold tracking-wide text-white shadow-sm hover:bg-[#1565D8] transition-colors"
            >
              {getInitials(me?.full_name, me?.email)}
            </Link>
          </div>
        </header>

        <main
          className={`relative flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 lg:p-8 ${
            isProtectedPwaRoute(location.pathname)
              ? "pb-[max(1rem,env(safe-area-inset-bottom))] md:pb-6 lg:pb-8"
              : "pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-6 lg:pb-8"
          }`}
        >
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>

      {/* Mobile Notifications Bottom Sheet (<768px only) */}
      <MobileSheet
        open={notifOpen}
        title={unreadCount > 0 ? `Notifications (${unreadCount})` : "Notifications"}
        onClose={() => setNotifOpen(false)}
        testId="mobile-notifications-sheet"
      >
        <div className="divide-y divide-[#F1F5F9]">
          {unreadCount > 0 && (
            <div className="flex justify-end px-4 py-2 bg-[#F8FAFC]">
              <button
                type="button"
                onClick={() => markAllReadMutation.mutate()}
                className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[#1877F2] cursor-pointer"
              >
                <CheckCheck className="h-4 w-4" aria-hidden="true" />
                <span>Mark all read</span>
              </button>
            </div>
          )}

          {notificationsQuery.isLoading ? (
            <p className="p-6 text-center text-sm text-[#5B6779]">Loading notifications...</p>
          ) : notifications.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#5B6779]">
              You are all caught up. No notifications yet.
            </p>
          ) : (
            notifications.map((item) => (
              <div
                key={item.id}
                className={`flex items-start gap-2.5 px-4 py-3.5 ${
                  item.is_read ? "opacity-75" : "bg-[#1877F2]/[0.03]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleNotificationClick(item)}
                  className="flex flex-1 min-w-0 items-start gap-3 text-left cursor-pointer"
                >
                  <span
                    className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${
                      item.is_read ? "bg-transparent" : "bg-[#1877F2]"
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-[#14233B] truncate">{item.title}</p>
                      <span className="text-[10px] uppercase tracking-wider text-[#64748B] shrink-0">
                        {item.category}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#5B6779] line-clamp-2">{item.body}</p>
                    <p className="mt-1 text-[11px] text-[#94A3B8]">
                      {new Date(item.created_at).toLocaleString()}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  aria-label={`Delete notification ${item.title}`}
                  disabled={deleteNotificationMutation.isPending}
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteNotificationMutation.mutate(item.id);
                  }}
                  className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEE2E2]/60 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))
          )}
        </div>
      </MobileSheet>

      {/* Dedicated Mobile Bottom Tab Bar (<768px only) */}
      <MobileBottomNav onSignOut={handleLogout} />
    </div>
  );
}
