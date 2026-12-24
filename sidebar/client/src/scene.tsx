import { useEffect, useRef, useState } from "react";
import { portraitSrc } from "./portraits";
import type { Client } from "./types";

interface Walker {
  x: number; // percent 4..92
  depth: number; // 0 back .. 1 front
  targetX: number;
  speed: number; // percent per second
  pauseUntil: number;
  facing: 1 | -1;
  moving: boolean;
}

const BUBBLES = ["想找个靠谱的…", "今天天气真好", "红娘靠谱吗", "有点紧张", "希望遇到对的人", "店猫好可爱", "缘分快来吧", "先喝杯茶", "听说这家很灵", "我条件还不错吧"];
const CAT_BUBBLES = ["喵~", "呼噜呼噜", "喵呜", "蹭蹭"];

function CatSvg({ happy }: { happy: boolean }) {
  return (
    <svg viewBox="0 0 64 52" className={`h-full w-full ${happy ? "cat-happy" : ""}`} aria-hidden="true">
      <path d="M48 44 Q62 40 58 26" fill="none" stroke="#b0793f" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="30" cy="40" rx="19" ry="10" fill="#d99a55" />
      <path d="M16 34 q4 4 0 8 M26 32 q4 5 0 10 M36 33 q4 4 0 8" stroke="#b0793f" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <circle cx="15" cy="30" r="11" fill="#e5aa63" />
      <path d="M7 23 L5 12 L14 18 Z" fill="#d99a55" />
      <path d="M23 23 L25 12 L16 18 Z" fill="#d99a55" />
      <path d="M8 21 L7 15 L12 18 Z M22 21 L23 15 L18 18 Z" fill="#f4c6c6" />
      <circle cx="11" cy="30" r="1.7" fill="#3d2c29" />
      <circle cx="19" cy="30" r="1.7" fill="#3d2c29" />
      <path d="M13.5 34 q1.5 1.4 3 0" stroke="#3d2c29" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      <path d="M2 32 h6 M3 36 l6 -1 M28 32 h-6 M27 36 l-6 -1" stroke="#e8d8c8" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="15" cy="41" r="2.6" fill="#d9a441" />
    </svg>
  );
}

export function ShopScene({
  clients,
  selectedIds,
  coupleCount,
  onSelect,
  onCat,
  catHappy,
  tall,
}: {
  clients: Client[];
  selectedIds: string[];
  coupleCount: number;
  onSelect: (id: string) => void;
  onCat: () => void;
  catHappy: boolean;
  tall: boolean;
}) {
  const walkersRef = useRef<Map<string, Walker>>(new Map());
  const [, setFrame] = useState(0);
  const [bubble, setBubble] = useState<{ id: string; text: string; key: number } | null>(null);
  const [catBubble, setCatBubble] = useState<string | null>(null);
  const [catX, setCatX] = useState(78);
  const catTarget = useRef(78);
  const clientsRef = useRef(clients);
  clientsRef.current = clients;
  const selectedRef = useRef(selectedIds);
  selectedRef.current = selectedIds;

  // seed / prune walkers
  useEffect(() => {
    const map = walkersRef.current;
    const ids = new Set(clients.map((c) => c.id));
    for (const key of [...map.keys()]) if (!ids.has(key)) map.delete(key);
    clients.forEach((c, i) => {
      if (!map.has(c.id)) {
        const slot = clients.length > 1 ? i / (clients.length - 1) : 0.5;
        const x = 9 + slot * 80 + ((i * 13) % 5) - 2;
        map.set(c.id, {
          x, depth: i % 2 ? 0.72 : 0.3,
          targetX: x, speed: 1.8 + (i % 5) * 0.45,
          pauseUntil: performance.now() + 900 + i * 500,
          facing: i % 2 ? -1 : 1, moving: false,
        });
      }
    });
  }, [clients]);

  // wander loop
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const selected = selectedRef.current;
      walkersRef.current.forEach((w, id) => {
        const selIndex = selected.indexOf(id);
        if (selIndex >= 0) {
          // selected pair walks to the date table
          const tx = selIndex === 0 ? 41 : 59;
          const dx = tx - w.x;
          w.moving = Math.abs(dx) > 0.6;
          if (w.moving) {
            w.facing = dx > 0 ? 1 : -1;
            w.x += Math.sign(dx) * Math.min(Math.abs(dx), 9 * dt);
          } else {
            w.facing = selIndex === 0 ? 1 : -1;
          }
          w.depth += (0.78 - w.depth) * Math.min(1, dt * 2);
          return;
        }
        if (now < w.pauseUntil) { w.moving = false; return; }
        const dx = w.targetX - w.x;
        if (Math.abs(dx) < 0.8) {
          w.moving = false;
          w.pauseUntil = now + 1800 + Math.random() * 3600;
          w.targetX = 7 + Math.random() * 84;
          if (Math.random() < 0.4) w.depth = Math.random() < 0.5 ? 0.24 + Math.random() * 0.2 : 0.62 + Math.random() * 0.28;
        } else {
          w.moving = true;
          w.facing = dx > 0 ? 1 : -1;
          w.x += Math.sign(dx) * Math.min(Math.abs(dx), w.speed * dt);
        }
      });
      // gentle separation so faces and name tags stay readable
      const entries = [...walkersRef.current.entries()];
      for (let i = 0; i < entries.length; i++) {
        for (let j = i + 1; j < entries.length; j++) {
          const a = entries[i]?.[1];
          const b = entries[j]?.[1];
          if (!a || !b) continue;
          if (Math.abs(a.depth - b.depth) > 0.34) continue;
          const dx = b.x - a.x;
          if (Math.abs(dx) < 11 && Math.abs(dx) > 0.01) {
            const push = (11 - Math.abs(dx)) * 0.5 * dt * 2.2;
            a.x -= Math.sign(dx) * push;
            b.x += Math.sign(dx) * push;
          }
        }
      }
      walkersRef.current.forEach((w) => { w.x = Math.max(5, Math.min(95, w.x)); });
      setCatX((prev) => {
        const dx = catTarget.current - prev;
        if (Math.abs(dx) < 0.4) {
          if (Math.random() < 0.004) catTarget.current = 8 + Math.random() * 84;
          return prev;
        }
        return prev + Math.sign(dx) * Math.min(Math.abs(dx), 3.2 * dt);
      });
      setFrame((f) => f + 1);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  // speech bubbles
  useEffect(() => {
    const timer = setInterval(() => {
      const list = clientsRef.current;
      if (!list.length) return;
      const c = list[Math.floor(Math.random() * list.length)];
      if (!c) return;
      const text = c.patience <= 2 ? "再等不到就走啦…" : (BUBBLES[Math.floor(Math.random() * BUBBLES.length)] ?? "…");
      setBubble({ id: c.id, text, key: Date.now() });
    }, 4200);
    return () => clearInterval(timer);
  }, []);

  const handleCat = () => {
    setCatBubble(CAT_BUBBLES[Math.floor(Math.random() * CAT_BUBBLES.length)] ?? "喵~");
    setTimeout(() => setCatBubble(null), 1800);
    onCat();
  };

  const walkers = walkersRef.current;
  const selA = selectedIds[0] ? walkers.get(selectedIds[0]) : undefined;
  const selB = selectedIds[1] ? walkers.get(selectedIds[1]) : undefined;
  const sorted = [...clients].sort((a, b) => (walkers.get(a.id)?.depth ?? 0) - (walkers.get(b.id)?.depth ?? 0));

  return (
    <div
      className={`scene-wall relative w-full overflow-hidden rounded-2xl border border-[var(--border)] ${tall ? "h-[300px] sm:h-[340px]" : "h-[218px]"}`}
      role="img"
      aria-label="迷你店面：客户在店里走动，点一位客户可以选中"
    >
      {/* arched window */}
      <div className="scene-window absolute left-[4%] top-[7%] h-[52%] w-[26%] overflow-hidden rounded-t-full border-4 border-[#a9744f]/70">
        <div className="cloud-drift absolute left-[12%] top-[16%] h-3 w-10 rounded-full bg-white/80" />
        <div className="cloud-drift absolute left-[45%] top-[34%] h-2.5 w-8 rounded-full bg-white/70" style={{ animationDelay: "-4s" }} />
        <div className="absolute bottom-0 left-0 right-0 h-[26%] bg-[#8fb573]/70" style={{ borderRadius: "50% 50% 0 0" }} />
        <div className="absolute inset-y-0 left-1/2 w-[3px] bg-[#a9744f]/60" />
        <div className="absolute inset-x-0 top-[46%] h-[3px] bg-[#a9744f]/60" />
      </div>
      {/* banner wall */}
      <div className="absolute right-[4%] top-[8%] w-[30%] rounded-lg border border-[#d8b48c] bg-[#fff6e6]/90 px-2 py-1.5 shadow-sm">
        <p className="font-sign text-center text-[11px] font-bold text-[#a34a3a]">姻 缘 墙</p>
        <p className="text-center text-[10px] leading-tight text-[#b0793f]">
          {coupleCount > 0 ? "❤".repeat(Math.min(12, coupleCount)) : "等第一对喜讯"}
        </p>
      </div>
      {/* lanterns */}
      {["31%", "93%"].map((left, i) => (
        <div key={left} className="lantern absolute top-0 flex flex-col items-center" style={{ left, animationDelay: `${i * -2}s` }}>
          <div className="h-4 w-px bg-[#a34a3a]" />
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-b from-[#e0687a] to-[#c94f5e] text-sm font-bold text-[#ffe9b8] shadow-md">喜</div>
          <div className="h-3 w-1 rounded bg-[#d9a441]" />
        </div>
      ))}
      {/* sign */}
      <div className="absolute left-1/2 top-[5%] -translate-x-1/2 rounded-md border border-[#8a5a3b]/50 bg-[#fffaf1]/90 px-3 py-0.5 shadow-sm">
        <span className="font-sign text-[13px] font-bold text-[#8a5a3b]">有 缘 来</span>
      </div>
      {/* sofa */}
      <div className="absolute bottom-[13%] left-[3%] h-[13%] w-[24%]">
        <div className="absolute inset-x-0 top-0 h-[62%] rounded-t-xl bg-[#b7c9a8]" />
        <div className="absolute inset-x-[-4%] bottom-0 h-[48%] rounded-lg bg-[#9dbb95]" />
        <div className="absolute left-[8%] top-[16%] h-[34%] w-[22%] rounded-md bg-[#f3d9c8]" />
      </div>
      {/* rug + date table */}
      <div className="absolute bottom-[4%] left-1/2 h-[16%] w-[46%] -translate-x-1/2 rounded-[50%] bg-[#e8b4b8]/60" />
      <div className="absolute bottom-[9%] left-1/2 -translate-x-1/2">
        <div className="relative mx-auto h-3 w-16 rounded-[50%] bg-[#a9744f] shadow" />
        <div className="mx-auto h-5 w-2 bg-[#8a5a3b]" />
        <div className="absolute -top-4 left-1/2 -translate-x-1/2 text-[13px]" aria-hidden="true">🌹</div>
      </div>

      {/* red thread */}
      {selA && selB && (
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path
            d={`M ${selA.x} ${58 + selA.depth * 26} Q 50 ${44 + Math.min(selA.depth, selB.depth) * 20} ${selB.x} ${58 + selB.depth * 26}`}
            fill="none"
            stroke="var(--thread)"
            strokeWidth="0.7"
            className="thread-line"
            vectorEffect="non-scaling-stroke"
            style={{ strokeWidth: 2 }}
          />
          <circle cx={selA.x} cy={58 + selA.depth * 26} r="1.1" fill="var(--thread)" />
          <circle cx={selB.x} cy={58 + selB.depth * 26} r="1.1" fill="var(--thread)" />
        </svg>
      )}

      {/* clients */}
      {sorted.map((c) => {
        const w = walkers.get(c.id);
        if (!w) return null;
        const size = (tall ? 60 : 43) + w.depth * (tall ? 38 : 26);
        const bottom = 1 + (1 - w.depth) * 42;
        const selected = selectedIds.includes(c.id);
        return (
          <button
            key={c.id}
            type="button"
            aria-label={`选中客户 ${c.name}`}
            aria-pressed={selected}
            onClick={() => onSelect(c.id)}
            className="standee absolute flex flex-col items-center"
            style={{
              left: `${w.x}%`,
              bottom: `${bottom}%`,
              transform: "translateX(-50%)",
              zIndex: 10 + Math.round(w.depth * 20),
              minHeight: 0,
            }}
          >
            {bubble?.id === c.id && (
              <span key={bubble.key} className="bubble pointer-events-none absolute -top-6 left-1/2 z-30 whitespace-nowrap rounded-full bg-white/95 px-2 py-0.5 text-[10px] text-[#6b4a3a] shadow">
                {bubble.text}
              </span>
            )}
            <span className={w.moving ? "bobbing block" : "block"} style={{ width: size, height: size }}>
              <img
                src={portraitSrc(c.portrait)}
                alt={c.name}
                draggable={false}
                className="h-full w-full object-contain"
                style={{ transform: w.facing === -1 ? "scaleX(-1)" : undefined }}
              />
            </span>
            <span
              className={`relative z-30 -mt-1.5 whitespace-nowrap rounded-full px-1.5 py-px text-[10px] leading-tight shadow-sm ${
                selected ? "bg-[var(--accent)] font-bold text-white" : "bg-white/90 text-[#6b4a3a]"
              }`}
            >
              {c.vip ? "👑" : ""}{c.name}{c.patience <= 2 ? " ⏳" : ""}
            </span>
            {selected && <span className="pointer-events-none absolute -top-3 text-sm" aria-hidden="true">❤️</span>}
          </button>
        );
      })}

      {/* shop cat */}
      <button
        type="button"
        aria-label="摸摸店猫"
        onClick={handleCat}
        className="absolute"
        style={{ left: `${catX}%`, bottom: "2.5%", transform: "translateX(-50%)", width: 52, height: 42, minHeight: 0, zIndex: 26 }}
      >
        {catBubble && (
          <span className="bubble pointer-events-none absolute -top-5 left-1/2 whitespace-nowrap rounded-full bg-white/95 px-2 py-0.5 text-[10px] text-[#6b4a3a] shadow">
            {catBubble}
          </span>
        )}
        <CatSvg happy={catHappy} />
      </button>
    </div>
  );
}
