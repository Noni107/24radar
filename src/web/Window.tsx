import { useState, type CSSProperties, type ReactNode } from "react";
import { toggle, type Win } from "./store.ts";

let top = 10;
export function Window({ id, title, style, children }: { id: Win; title: string; style: CSSProperties; children: ReactNode }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(() => {
    try { return JSON.parse(localStorage.getItem(`win:${id}`) ?? "null"); } catch { return null; }
  });
  const [z, setZ] = useState(() => ++top);
  const drag = (e: React.PointerEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).tagName === "BUTTON") return;
    const win = e.currentTarget.parentElement!, dx = e.clientX - win.offsetLeft, dy = e.clientY - win.offsetTop;
    const move = (m: PointerEvent) => {
      const p = { x: Math.max(0, Math.min(m.clientX - dx, window.innerWidth - 60)), y: Math.max(0, m.clientY - dy) };
      setPos(p);
      try { localStorage.setItem(`win:${id}`, JSON.stringify(p)); } catch { /* nur Komfort */ }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", () => window.removeEventListener("pointermove", move), { once: true });
  };
  return (
    <section className="win" style={{ ...style, ...(pos && { left: pos.x, top: pos.y, right: "auto", bottom: "auto" }), zIndex: z }} onPointerDown={() => setZ(++top)}>
      <header onPointerDown={drag}><span>{title}</span><button onClick={() => toggle(id, false)}>✕</button></header>
      <div>{children}</div>
    </section>
  );
}
