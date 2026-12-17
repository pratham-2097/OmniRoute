import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from "react-router";
import { Activity, ChevronDown, Coins, Command, KeyRound, Menu, Moon, Network, PanelLeftClose, Search, Sun, Waypoints } from "lucide-react";
import { PRODUCT_NAME } from "shared/brand";
import { formatUsd } from "shared/money";
import { useElysiaClient } from "../providers/Eden";

const pages = [
  { href: "/dashboard", label: "Activity", icon: Activity },
  { href: "/providers", label: "Providers", icon: Network },
  { href: "/api-keys", label: "Keys", icon: KeyRound },
  { href: "/credits", label: "Credits", icon: Coins },
];

export function DashboardLayout({ children }: { children: React.ReactNode }) {
  const client = useElysiaClient();
  const cache = useQueryClient();
  const profile = useQuery({
    queryKey: ["auth", "me"],
    queryFn: async () => {
      const result = await client.auth.me.get();
      if (result.error) throw new Error("Unable to load account");
      return result.data;
    },
  }).data;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [params, setParams] = useSearchParams();
  const [compact, collapse] = useState(() => localStorage.getItem("sidebar") === "compact");
  const [dark, setDark] = useState(document.documentElement.classList.contains("dark"));
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const palette = useRef<HTMLDialogElement>(null);
  const mobile = useRef<HTMLDialogElement>(null);
  const showPalette = () => { setSearch(""); palette.current?.showModal(); };
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      const typing = event.target instanceof HTMLElement && event.target.matches("input,textarea,select,[contenteditable=true]");
      if (((event.metaKey || event.ctrlKey) && event.key === "k") || (event.key === "/" && !typing)) {
        event.preventDefault();
        showPalette();
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const links = (small: boolean) => pages.map(({ href, label, icon: Icon }) => <NavLink key={href} to={href} onClick={() => mobile.current?.close()} title={label} aria-label={label} className={({isActive}) => "nav-link " + (isActive ? "active" : "")}><Icon size={17}/>{!small && label}</NavLink>);
  return <div className="flex min-h-screen">
    <aside className={'rail hidden md:flex ' + (compact ? 'w-16' : 'w-56')}>
      <Link to="/dashboard" aria-label={PRODUCT_NAME} className="brand"><Waypoints/>{!compact && PRODUCT_NAME}</Link>
      <nav aria-label="Workspace" className="grid gap-1 p-2">{links(compact)}</nav>
      <div className="mt-auto border-t p-2">
        {profile && <Link to="/credits" className="nav-link" title="Credit balance"><Coins size={16}/>{!compact && formatUsd(BigInt(profile.credits))}</Link>}
        <button className="nav-link" title="Toggle sidebar" aria-label="Toggle sidebar" onClick={() => {localStorage.setItem("sidebar", compact ? "wide" : "compact"); collapse(!compact);}}><PanelLeftClose size={16}/>{!compact && "Collapse"}</button>
      </div>
    </aside>
    <section className="min-w-0 flex-1">
      <header className="flex h-16 items-center gap-3 border-b px-4 md:px-7">
        <button aria-label="Open navigation" className="md:hidden" onClick={() => mobile.current?.showModal()}><Menu size={19}/></button>
        <span className="mr-auto text-sm font-medium">{pages.find(p => p.href === pathname)?.label ?? "Usage"}</span>
        {["/dashboard", "/usage","/logs"].includes(pathname) && <select aria-label="Date range" value={params.get("range") ?? "7d"} onChange={e => setParams(old => { old.set("range", e.target.value); return old; })}><option value="1d">24 hours</option><option value="7d">7 days</option><option value="30d">30 days</option><option value="custom">Custom</option></select>}
        <button className="utility" aria-label="Search workspace" onClick={showPalette}><Search size={15}/><kbd className="hidden md:inline">⌘ K</kbd></button>
        <button className="utility" aria-label="Toggle theme" onClick={() => { document.documentElement.classList.toggle("dark", !dark); localStorage.setItem("theme", dark ? "light" : "dark"); setDark(!dark); }}>{dark ? <Sun size={16}/> : <Moon size={16}/>}</button>
        <details className="relative"><summary className="utility cursor-pointer" aria-label="Account menu">{profile?.email.charAt(0).toUpperCase()}<ChevronDown size={12}/></summary><div className="absolute right-0 z-20 grid gap-3 rounded-md border bg-popover p-4 text-sm">{profile?.email}<button onClick={async () => {const result = await client.auth["sign-out"].post(); if(result.error) {setNotice("Sign out failed. Try again."); return;} cache.clear(); navigate("/signin");}}>Sign out</button></div></details>
      </header>
      <main className="mx-auto max-w-[1500px] px-4 py-6 md:px-8">{children}</main>
      {notice && <div role="alert" className="fixed bottom-5 right-5 rounded border bg-card p-3">{notice}</div>}
    </section>
    <dialog ref={mobile} aria-label="Navigation" className="h-dvh max-h-dvh w-64 border-r bg-sidebar p-3 text-foreground"><button className="utility" onClick={() => mobile.current?.close()}>Close menu</button><nav className="mt-4">{links(false)}</nav></dialog>
    <dialog ref={palette} className="palette" aria-label="Command palette"><div className="flex items-center gap-2 border-b pb-3"><Command size={16}/><input autoFocus aria-label="Search pages" placeholder="Search pages…" value={search} onChange={e => setSearch(e.target.value)}/><button className="ml-auto" onClick={() => palette.current?.close()}>Esc</button></div>
    {pages.filter(p => p.label.toLowerCase().includes(search.toLowerCase())).map(p => <Link key={p.href} className="nav-link" to={p.href} onClick={() => palette.current?.close()}>{p.label}</Link>)}{!pages.some(p => p.label.toLowerCase().includes(search.toLowerCase())) && <p>No matching pages.</p>}</dialog>
  </div>;
}
