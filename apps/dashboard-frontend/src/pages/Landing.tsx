import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { useElysiaClient } from "@/providers/Eden";
import { Button } from "@/components/ui/button";
import { useInView } from "@/hooks/useInView";
import { useEffect, useRef, useState } from "react";
import {
    ArrowRight,
    Zap,
    Globe,
    Shield,
    BarChart3,
    Code2,
    Layers,
    Key,
    Cpu,
    Send,
} from "lucide-react";

const features = [
    {
        icon: Globe,
        title: "200+ Models",
        description: "Access GPT-4, Claude, Llama, Gemini, and hundreds more through a single endpoint.",
    },
    {
        icon: Layers,
        title: "Unified API",
        description: "One integration, every model. Switch providers without changing your code.",
    },
    {
        icon: BarChart3,
        title: "Usage Analytics",
        description: "Track spending, monitor usage, and optimize costs across all your API keys.",
    },
    {
        icon: Shield,
        title: "Enterprise Ready",
        description: "SOC 2 compliant infrastructure with 99.9% uptime and global edge routing.",
    },
    {
        icon: Code2,
        title: "Developer First",
        description: "OpenAI-compatible API. Drop-in replacement — just change the base URL.",
    },
    {
        icon: Zap,
        title: "Instant Routing",
        description: "Automatic failover and smart routing finds the fastest, cheapest provider.",
    },
];

const steps = [
    {
        icon: Key,
        step: "01",
        title: "Get API Key",
        description: "Sign up and generate your API key from the dashboard in under 60 seconds.",
    },
    {
        icon: Cpu,
        step: "02",
        title: "Choose a Model",
        description: "Pick from 200+ models — GPT-4, Claude, Llama, Gemini, and more.",
    },
    {
        icon: Send,
        step: "03",
        title: "Make a Request",
        description: "Call our OpenAI-compatible endpoint. Drop-in replacement, zero friction.",
    },
];

function useCountUp(target: number, inView: boolean, duration = 1500) {
    const [value, setValue] = useState(0);
    const raf = useRef<number | null>(null);

    useEffect(() => {
        if (!inView) return;
        const start = performance.now();
        const tick = (now: number) => {
            const progress = Math.min((now - start) / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            setValue(Math.round(eased * target));
            if (progress < 1) raf.current = requestAnimationFrame(tick);
        };
        raf.current = requestAnimationFrame(tick);
        return () => { if (raf.current) cancelAnimationFrame(raf.current); };
    }, [inView, target, duration]);

    return value;
}

function StatCard({ value, suffix, label, inView }: { value: number; suffix: string; label: string; inView: boolean }) {
    const count = useCountUp(value, inView);
    return (
        <div className="text-center">
            <div className="text-4xl sm:text-5xl font-bold tracking-tight tabular-nums">
                {count}{suffix}
            </div>
            <div className="mt-2 text-sm text-muted-foreground">{label}</div>
        </div>
    );
}

export function Landing() {
    const elysiaClient = useElysiaClient();
    const [scrolled, setScrolled] = useState(false);

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 20);
        window.addEventListener("scroll", onScroll, { passive: true });
        return () => window.removeEventListener("scroll", onScroll);
    }, []);

    const modelsQuery = useQuery({
        queryKey: ["models"],
        queryFn: async () => {
            const response = await elysiaClient.models.get();
            if (response.error) return null;
            return response.data;
        },
    });

    const modelCount = modelsQuery.data?.models?.length ?? 200;

    const statsSection = useInView();
    const featuresSection = useInView();
    const howItWorksSection = useInView();
    const modelsSection = useInView();
    const ctaSection = useInView();

    return (
        <div className="dark min-h-screen bg-background text-foreground">
            {/* Navigation */}
            <header
                className={`fixed top-0 inset-x-0 z-50 border-b transition-all duration-300 ${
                    scrolled
                        ? "border-border/70 bg-background/95 backdrop-blur-2xl shadow-lg shadow-black/20"
                        : "border-border/50 bg-background/80 backdrop-blur-xl"
                }`}
            >
                <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                        <div className="flex items-center justify-center size-8 rounded-lg bg-primary/10 border border-primary/20">
                            <Zap className="size-3.5 text-primary" />
                        </div>
                        <span className="text-sm font-semibold tracking-tight">OmniRoute</span>
                    </div>
                    <div className="flex items-center gap-3">
                        <Button variant="ghost" size="sm" asChild>
                            <Link to="/signin">Sign in</Link>
                        </Button>
                        <Button size="sm" asChild>
                            <Link to="/signup">
                                Get started
                                <ArrowRight className="size-3.5" />
                            </Link>
                        </Button>
                    </div>
                </div>
            </header>

            {/* Hero */}
            <section className="relative min-h-screen flex flex-col items-center justify-center pt-16 pb-24 overflow-hidden">
                {/* Background effects */}
                <div
                    className="absolute w-[900px] h-[900px] rounded-full opacity-[0.06] blur-[160px] pointer-events-none"
                    style={{
                        background: "radial-gradient(circle, oklch(0.7 0.15 55) 0%, transparent 70%)",
                        top: "-20%",
                        left: "50%",
                        transform: "translateX(-50%)",
                    }}
                />
                <div
                    className="absolute w-[500px] h-[500px] rounded-full opacity-[0.04] blur-[120px] pointer-events-none"
                    style={{
                        background: "radial-gradient(circle, oklch(0.6 0.2 264) 0%, transparent 70%)",
                        bottom: "10%",
                        right: "5%",
                    }}
                />
                <div
                    className="absolute inset-0 opacity-[0.3] pointer-events-none"
                    style={{
                        backgroundImage: "radial-gradient(circle at 1px 1px, oklch(1 0 0 / 0.06) 1px, transparent 0)",
                        backgroundSize: "32px 32px",
                    }}
                />

                <div className="relative max-w-6xl mx-auto px-6 text-center w-full">
                    <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border border-border/60 bg-card/50 backdrop-blur-sm text-xs font-medium text-muted-foreground mb-8">
                        <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        {modelCount}+ models available
                    </div>

                    <h1 className="text-5xl sm:text-6xl lg:text-8xl font-bold tracking-tight leading-[1.08] max-w-5xl mx-auto">
                        One API for{" "}
                        <span
                            className="bg-clip-text text-transparent"
                            style={{
                                backgroundImage: "linear-gradient(135deg, oklch(0.88 0.16 55) 0%, oklch(0.75 0.22 330) 50%, oklch(0.65 0.28 264) 100%)",
                            }}
                        >
                            every AI model
                        </span>
                    </h1>

                    <p className="mt-6 text-lg sm:text-xl text-muted-foreground max-w-2xl mx-auto leading-relaxed">
                        Route to the best models from OpenAI, Anthropic, Google, Meta, and more.
                        One integration, infinite possibilities.
                    </p>

                    <div className="flex items-center justify-center gap-4 mt-10 flex-wrap">
                        <Button size="lg" asChild className="h-12 px-8 text-base relative overflow-hidden group">
                            <Link to="/signup">
                                <span className="relative z-10">Start building</span>
                                <ArrowRight className="size-4 relative z-10" />
                                <span
                                    className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                                    style={{
                                        background: "linear-gradient(135deg, oklch(0.7 0.18 55), oklch(0.6 0.22 330))",
                                    }}
                                />
                            </Link>
                        </Button>
                        <Button variant="outline" size="lg" asChild className="h-12 px-8 text-base">
                            <Link to="/dashboard">View dashboard</Link>
                        </Button>
                    </div>

                    {/* Live stats strip */}
                    <div className="flex items-center justify-center gap-8 mt-12 text-sm text-muted-foreground flex-wrap">
                        <span className="flex items-center gap-2">
                            <span className="size-1.5 rounded-full bg-emerald-400" />
                            {modelCount}+ Models
                        </span>
                        <span className="text-border/60">·</span>
                        <span>10k+ Developers</span>
                        <span className="text-border/60">·</span>
                        <span>99.9% Uptime</span>
                    </div>

                    {/* Floating code card */}
                    <div
                        className="mt-16 max-w-2xl mx-auto"
                        style={{ animation: "float 6s ease-in-out infinite" }}
                    >
                        <div className="rounded-xl border border-border/50 bg-card/60 backdrop-blur-sm overflow-hidden shadow-2xl text-left">
                            <div className="flex items-center gap-2 px-4 py-3 border-b border-border/50">
                                <span className="size-3 rounded-full bg-red-500/60" />
                                <span className="size-3 rounded-full bg-yellow-500/60" />
                                <span className="size-3 rounded-full bg-green-500/60" />
                                <span className="ml-2 text-xs text-muted-foreground font-mono">request.ts</span>
                            </div>
                            <pre className="p-5 text-sm font-mono leading-relaxed overflow-x-auto">
                                <code>
                                    <span className="text-muted-foreground">{"// Just change the base URL — that's it\n"}</span>
                                    <span className="text-blue-400">{"const "}</span>
                                    <span className="text-foreground">{"response "}</span>
                                    <span className="text-muted-foreground">{"= "}</span>
                                    <span className="text-blue-400">{"await "}</span>
                                    <span className="text-yellow-300">{"fetch"}</span>
                                    <span className="text-foreground">{"(\n"}</span>
                                    <span className="text-emerald-400">{'  "https://omniroute.ai/api/v1/chat"'}</span>
                                    <span className="text-foreground">{",\n  { "}</span>
                                    <span className="text-foreground">{"method: "}</span>
                                    <span className="text-emerald-400">{'"POST"'}</span>
                                    <span className="text-foreground">{",\n    body: JSON."}</span>
                                    <span className="text-yellow-300">{"stringify"}</span>
                                    <span className="text-foreground">{"({\n"}</span>
                                    <span className="text-foreground">{"      model: "}</span>
                                    <span className="text-emerald-400">{'"anthropic/claude-sonnet-4-6"'}</span>
                                    <span className="text-foreground">{",\n      messages: [{ role: "}</span>
                                    <span className="text-emerald-400">{'"user"'}</span>
                                    <span className="text-foreground">{", content: "}</span>
                                    <span className="text-emerald-400">{'"Hello!"'}</span>
                                    <span className="text-foreground">{" }]\n    })\n  }\n)"}</span>
                                </code>
                            </pre>
                        </div>
                    </div>
                </div>
            </section>

            {/* Stats bar */}
            <section
                ref={statsSection.ref as React.RefObject<HTMLElement>}
                className={`py-20 border-t border-b border-border/30 transition-all duration-700 ${
                    statsSection.inView ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
                }`}
            >
                <div className="max-w-4xl mx-auto px-6 grid grid-cols-1 sm:grid-cols-3 gap-12">
                    <StatCard value={modelCount} suffix="+" label="AI Models Available" inView={statsSection.inView} />
                    <StatCard value={10000} suffix="+" label="Developers Building" inView={statsSection.inView} />
                    <StatCard value={99} suffix=".9%" label="Uptime SLA" inView={statsSection.inView} />
                </div>
            </section>

            {/* Features */}
            <section
                ref={featuresSection.ref as React.RefObject<HTMLElement>}
                className="py-24 border-b border-border/30"
            >
                <div className="max-w-6xl mx-auto px-6">
                    <div
                        className={`text-center mb-16 transition-all duration-700 ${
                            featuresSection.inView ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
                        }`}
                    >
                        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight">
                            Everything you need to ship AI
                        </h2>
                        <p className="mt-4 text-muted-foreground text-lg max-w-xl mx-auto">
                            Built for developers who want to move fast without being locked into a single provider.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {features.map((feature, i) => (
                            <div
                                key={feature.title}
                                className={`group rounded-xl border border-border/40 bg-card/30 p-6 hover:border-border/80 hover:bg-card/60 transition-all duration-500 ${
                                    featuresSection.inView ? "opacity-100 translate-y-0" : "opacity-0 translate-y-10"
                                }`}
                                style={{ transitionDelay: featuresSection.inView ? `${i * 80}ms` : "0ms" }}
                            >
                                <div className="flex items-center justify-center size-10 rounded-lg bg-primary/5 border border-border/50 mb-4 group-hover:bg-primary/10 group-hover:scale-110 transition-all duration-300">
                                    <feature.icon className="size-5 text-muted-foreground group-hover:text-primary transition-colors" />
                                </div>
                                <h3 className="font-semibold text-sm mb-2">{feature.title}</h3>
                                <p className="text-sm text-muted-foreground leading-relaxed">
                                    {feature.description}
                                </p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* How it works */}
            <section
                ref={howItWorksSection.ref as React.RefObject<HTMLElement>}
                className="py-24 border-b border-border/30"
            >
                <div className="max-w-6xl mx-auto px-6">
                    <div
                        className={`text-center mb-16 transition-all duration-700 ${
                            howItWorksSection.inView ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
                        }`}
                    >
                        <h2 className="text-3xl sm:text-4xl font-bold tracking-tight">
                            Up and running in minutes
                        </h2>
                        <p className="mt-4 text-muted-foreground text-lg max-w-xl mx-auto">
                            Three steps is all it takes to access every AI model on the planet.
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative">
                        {/* Connector line (desktop) */}
                        <div className="hidden md:block absolute top-10 left-[calc(33.33%+1rem)] right-[calc(33.33%+1rem)] h-px bg-border/40" />

                        {steps.map((step, i) => (
                            <div
                                key={step.step}
                                className={`relative flex flex-col items-center text-center transition-all duration-700 ${
                                    howItWorksSection.inView ? "opacity-100 translate-y-0" : "opacity-0 translate-y-12"
                                }`}
                                style={{ transitionDelay: howItWorksSection.inView ? `${i * 150}ms` : "0ms" }}
                            >
                                <div className="relative flex items-center justify-center size-20 rounded-2xl border border-border/50 bg-card/40 backdrop-blur-sm mb-6 group-hover:border-primary/30 transition-colors">
                                    <step.icon className="size-8 text-muted-foreground" />
                                    <span className="absolute -top-2.5 -right-2.5 size-6 rounded-full bg-primary/20 border border-primary/30 flex items-center justify-center text-[10px] font-bold text-primary">
                                        {i + 1}
                                    </span>
                                </div>
                                <h3 className="font-semibold text-base mb-2">{step.title}</h3>
                                <p className="text-sm text-muted-foreground leading-relaxed max-w-56">
                                    {step.description}
                                </p>
                            </div>
                        ))}
                    </div>
                </div>
            </section>

            {/* Models preview */}
            {modelsQuery.data?.models && modelsQuery.data.models.length > 0 && (
                <section
                    ref={modelsSection.ref as React.RefObject<HTMLElement>}
                    className="py-24 border-b border-border/30"
                >
                    <div className="max-w-6xl mx-auto px-6">
                        <div
                            className={`text-center mb-12 transition-all duration-700 ${
                                modelsSection.inView ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
                            }`}
                        >
                            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight">
                                Popular models
                            </h2>
                            <p className="mt-4 text-muted-foreground text-lg">
                                Access the latest and greatest from every major provider.
                            </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {modelsQuery.data.models.slice(0, 9).map((model, i) => (
                                <div
                                    key={model.id}
                                    className={`flex items-center gap-3 rounded-lg border border-border/40 bg-card/20 px-4 py-3 hover:border-border/80 transition-all duration-500 ${
                                        modelsSection.inView ? "opacity-100 translate-y-0" : "opacity-0 translate-y-6"
                                    }`}
                                    style={{ transitionDelay: modelsSection.inView ? `${i * 60}ms` : "0ms" }}
                                >
                                    <div className="size-8 rounded-md bg-primary/5 border border-border/50 flex items-center justify-center text-xs font-bold text-muted-foreground shrink-0">
                                        {model.company.name.charAt(0)}
                                    </div>
                                    <div className="min-w-0">
                                        <p className="text-sm font-medium truncate">{model.name}</p>
                                        <p className="text-xs text-muted-foreground">{model.company.name}</p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>
            )}

            {/* CTA */}
            <section
                ref={ctaSection.ref as React.RefObject<HTMLElement>}
                className="py-32"
            >
                <div
                    className={`max-w-4xl mx-auto px-6 text-center transition-all duration-700 ${
                        ctaSection.inView ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
                    }`}
                >
                    <div
                        className="rounded-2xl border border-border/40 p-12 relative overflow-hidden"
                        style={{
                            background: "linear-gradient(135deg, oklch(0.15 0.03 264 / 0.6) 0%, oklch(0.12 0.04 330 / 0.4) 100%)",
                        }}
                    >
                        {/* Glow */}
                        <div
                            className="absolute inset-0 rounded-2xl pointer-events-none"
                            style={{
                                background: "radial-gradient(ellipse at 50% 0%, oklch(0.7 0.15 55 / 0.08) 0%, transparent 70%)",
                            }}
                        />
                        <h2 className="text-3xl sm:text-5xl font-bold tracking-tight relative">
                            Ready to start building?
                        </h2>
                        <p className="mt-4 text-muted-foreground text-lg max-w-xl mx-auto relative">
                            Create a free account and start making API calls in minutes.
                        </p>
                        <Button
                            size="lg"
                            asChild
                            className="mt-8 h-12 px-8 text-base relative group"
                            style={{
                                boxShadow: "0 0 0 0 oklch(0.7 0.15 55 / 0)",
                                transition: "box-shadow 0.3s ease",
                            }}
                            onMouseEnter={(e) => {
                                (e.currentTarget as HTMLElement).style.boxShadow = "0 0 30px 4px oklch(0.7 0.15 55 / 0.35)";
                            }}
                            onMouseLeave={(e) => {
                                (e.currentTarget as HTMLElement).style.boxShadow = "0 0 0 0 oklch(0.7 0.15 55 / 0)";
                            }}
                        >
                            <Link to="/signup">
                                Create free account
                                <ArrowRight className="size-4" />
                            </Link>
                        </Button>
                    </div>
                </div>
            </section>

            {/* Footer */}
            <footer className="border-t border-border/30 py-8">
                <div className="max-w-6xl mx-auto px-6 flex items-center justify-between flex-wrap gap-4">
                    <div className="flex items-center gap-2">
                        <Zap className="size-3.5 text-muted-foreground" />
                        <span className="text-xs text-muted-foreground">OmniRoute</span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                        &copy; 2026 OmniRoute. All rights reserved.
                    </p>
                </div>
            </footer>

            {/* Keyframe animations */}
            <style>{`
                @keyframes float {
                    0%, 100% { transform: translateY(0px); }
                    50% { transform: translateY(-12px); }
                }
            `}</style>
        </div>
    );
}
