import {
  motion,
  useInView,
  useMotionValue,
  useSpring,
  useTransform,
  type MotionStyle,
} from "framer-motion";
import {
  ReactNode,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { clsx } from "clsx";

export const easeOut = [0.2, 0.75, 0.2, 1] as const;

export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.28, ease: easeOut }}
    >
      {children}
    </motion.div>
  );
}

export function Reveal({
  children,
  delay = 0,
  y = 14,
  className,
  once = true,
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
  once?: boolean;
}) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once, margin: "-48px" }}
      transition={{ duration: 0.42, delay, ease: easeOut }}
    >
      {children}
    </motion.div>
  );
}

export function Stagger({
  children,
  className,
  gap = 0.055,
}: {
  children: ReactNode;
  className?: string;
  gap?: number;
}) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: "-36px" }}
      variants={{
        hidden: {},
        show: { transition: { staggerChildren: gap } },
      }}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      variants={{
        hidden: { opacity: 0, y: 12 },
        show: { opacity: 1, y: 0, transition: { duration: 0.38, ease: easeOut } },
      }}
    >
      {children}
    </motion.div>
  );
}

export function Magnetic({
  children,
  strength = 10,
  className,
}: {
  children: ReactNode;
  strength?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const x = useSpring(useMotionValue(0), { stiffness: 240, damping: 20 });
  const y = useSpring(useMotionValue(0), { stiffness: 240, damping: 20 });
  function move(event: ReactPointerEvent<HTMLDivElement>) {
    const node = ref.current;
    if (!node || event.pointerType !== "mouse") return;
    const rect = node.getBoundingClientRect();
    const dx = (event.clientX - rect.left - rect.width / 2) / (rect.width / 2);
    const dy = (event.clientY - rect.top - rect.height / 2) / (rect.height / 2);
    x.set(dx * strength);
    y.set(dy * strength);
  }
  return (
    <motion.div
      ref={ref}
      className={className}
      style={{ x, y }}
      onPointerMove={move}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
    >
      {children}
    </motion.div>
  );
}

export function TiltCard({
  children,
  className,
  degree = 5,
  glare = true,
}: {
  children: ReactNode;
  className?: string;
  degree?: number;
  glare?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const rx = useSpring(useMotionValue(0), { stiffness: 200, damping: 22 });
  const ry = useSpring(useMotionValue(0), { stiffness: 200, damping: 22 });
  const [glarePos, setGlarePos] = useState({ x: 50, y: 50, o: 0 });
  function move(event: ReactPointerEvent<HTMLDivElement>) {
    const node = ref.current;
    if (!node || event.pointerType !== "mouse") return;
    const rect = node.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    ry.set((px - 0.5) * degree * 2);
    rx.set(-(py - 0.5) * degree * 2);
    setGlarePos({ x: px * 100, y: py * 100, o: 1 });
  }
  const style: MotionStyle = { rotateX: rx, rotateY: ry, transformPerspective: 900 };
  return (
    <motion.div
      ref={ref}
      className={clsx("os-tilt", className)}
      style={style}
      onPointerMove={move}
      onPointerLeave={() => {
        rx.set(0);
        ry.set(0);
        setGlarePos((p) => ({ ...p, o: 0 }));
      }}
    >
      {children}
      {glare && (
        <span
          className="os-tilt__glare"
          aria-hidden
          style={{
            opacity: glarePos.o,
            background: `radial-gradient(circle at ${glarePos.x}% ${glarePos.y}%, rgba(255,255,255,.28), transparent 55%)`,
          }}
        />
      )}
    </motion.div>
  );
}

export function CountUp({
  to,
  suffix = "",
  decimals = 0,
  duration = 1.1,
  className,
}: {
  to: number;
  suffix?: string;
  decimals?: number;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-24px" });
  const count = useMotionValue(0);
  const rounded = useTransform(count, (latest) => latest.toFixed(decimals));
  const [text, setText] = useState(() => (to === 0 ? "0" : "0"));
  useEffect(() => {
    const unsubscribe = rounded.on("change", (value) => setText(value));
    return unsubscribe;
  }, [rounded]);
  useEffect(() => {
    if (!inView) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      count.set(to);
      setText(to.toFixed(decimals));
      return;
    }
    let start: number | null = null;
    let frame = 0;
    const tick = (now: number) => {
      if (start === null) start = now;
      const progress = Math.min(1, (now - start) / (duration * 1000));
      count.set(to * (1 - Math.pow(1 - progress, 3)));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [inView, to, duration, decimals, count]);
  return (
    <span ref={ref} className={clsx("num", className)}>
      {text}
      {suffix}
    </span>
  );
}

export function Marquee({ items }: { items: string[] }) {
  return (
    <div className="os-marquee" aria-hidden>
      <div className="os-marquee__track">
        {[...items, ...items].map((item, index) => (
          <span key={`${item}-${index}`}>{item}</span>
        ))}
      </div>
    </div>
  );
}

export function ScrollProgress() {
  const { scrollYProgress } = useScrollProgress();
  return <motion.div className="os-scroll-progress" style={{ scaleX: scrollYProgress }} />;
}

function useScrollProgress() {
  const scrollYProgress = useSpring(useMotionValue(0), { stiffness: 180, damping: 30 });
  useEffect(() => {
    const onScroll = () => {
      const height = document.documentElement.scrollHeight - window.innerHeight;
      scrollYProgress.set(height > 0 ? window.scrollY / height : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [scrollYProgress]);
  return { scrollYProgress };
}
