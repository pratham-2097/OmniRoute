import { Link, useLocation, useNavigate } from "react-router";
import { cn } from "@/lib/utils";
import {
    LayoutDashboard,
    Key,
    Coins,
    Zap,
    LogOut,
    ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";

const navItems = [
    { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { href: "/api-keys", label: "API Keys", icon: Key },
    { href: "/credits", label: "Credits", icon: Coins },
];

export function DashboardLayout({ children }: { children: React.ReactNode }) {
    const location = useLocation();
    const navigate = useNavigate();

    const handleSignOut = () => {
        // JWT cookie is httpOnly — cleared by the browser on sign-out redirect.
        // A real /auth/sign-out endpoint can be called here once it's added to the backend.
        navigate("/signin");
    };

    return (
        <div className="dark min-h-screen w-full flex bg-background text-foreground overflow-hidden">
            {/* Ambient background gradient — same language as auth pages */}
            <div
                className="fixed w-[700px] h-[700px] rounded-full opacity-[0.04] blur-[140px] pointer-events-none"
                style={{
                    background:
                        "radial-gradient(circle, oklch(0.7 0.15 55) 0%, transparent 70%)",
                    top: "-15%",
                    right: "-10%",
                }}
            />
            <div
                className="fixed w-[500px] h-[500px] rounded-full opacity-[0.03] blur-[120px] pointer-events-none"
                style={{
                    background:
                        "radial-gradient(circle, oklch(0.6 0.2 264) 0%, transparent 70%)",
                    bottom: "-10%",
                    left: "15%",
                }}
            />

            {/* Dot grid */}
            <div
                className="fixed inset-0 opacity-[0.25] pointer-events-none"
                style={{
                    backgroundImage:
                        "radial-gradient(circle at 1px 1px, oklch(1 0 0 / 0.07) 1px, transparent 0)",
                    backgroundSize: "32px 32px",
                }}
            />

            {/* ── Sidebar ── */}
            <aside className="relative z-10 w-60 flex flex-col shrink-0 border-r border-border/50 bg-card/40 backdrop-blur-xl">
                {/* Brand */}
                <div className="h-16 flex items-center gap-2.5 px-5 border-b border-border/50 shrink-0">
                    <div className="flex items-center justify-center size-8 rounded-lg bg-primary/10 border border-primary/20 shrink-0">
                        <Zap className="size-3.5 text-primary" />
                    </div>
                    <span className="text-sm font-semibold tracking-tight">
                        OmniRoute
                    </span>
                </div>

                {/* Navigation */}
                <nav className="flex-1 p-3 space-y-0.5">
                    <p className="text-[10px] font-medium uppercase tracking-widest text-muted-foreground/50 px-3 py-2 mb-1">
                        Navigation
                    </p>
                    {navItems.map((item) => {
                        const isActive = location.pathname === item.href;
                        return (
                            <Link
                                key={item.href}
                                to={item.href}
                                className={cn(
                                    "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-all duration-150",
                                    isActive
                                        ? "bg-primary/10 text-foreground font-medium border border-primary/15 shadow-sm"
                                        : "text-muted-foreground hover:bg-accent/40 hover:text-foreground"
                                )}
                            >
                                <item.icon
                                    className={cn(
                                        "size-4 shrink-0 transition-colors",
                                        isActive
                                            ? "text-primary"
                                            : "text-muted-foreground/70 group-hover:text-foreground"
                                    )}
                                />
                                <span className="flex-1">{item.label}</span>
                                {isActive && (
                                    <ChevronRight className="size-3 text-primary/60 shrink-0" />
                                )}
                            </Link>
                        );
                    })}
                </nav>

                {/* User section */}
                <div className="p-3 border-t border-border/50 space-y-1 shrink-0">
                    <Button
                        variant="ghost"
                        size="sm"
                        className="w-full justify-start gap-2.5 text-muted-foreground hover:text-foreground h-9"
                        onClick={handleSignOut}
                    >
                        <LogOut className="size-3.5 shrink-0" />
                        Sign out
                    </Button>
                </div>
            </aside>

            {/* ── Main content ── */}
            <main className="relative z-10 flex-1 overflow-auto">
                <div className="max-w-5xl mx-auto px-8 py-10">
                    {children}
                </div>
            </main>
        </div>
    );
}
