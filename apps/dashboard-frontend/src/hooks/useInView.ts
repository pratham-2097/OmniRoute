import { useRef, useState, useEffect } from "react";

export function useInView(options?: IntersectionObserverInit) {
    const ref = useRef<Element>(null);
    const [inView, setInView] = useState(false);

    useEffect(() => {
        const obs = new IntersectionObserver(
            (entries) => {
                if (entries[0]?.isIntersecting) setInView(true);
            },
            { threshold: 0.12, ...options }
        );
        if (ref.current) obs.observe(ref.current);
        return () => obs.disconnect();
    }, []);

    return { ref, inView };
}
