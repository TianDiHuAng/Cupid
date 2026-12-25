import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { api } from "./api";
import { portraitSrc } from "./portraits";
import { ShopScene } from "./scene";
import {
  BRANDS, FOLLOWUP_DAYS, FOLLOWUP_DILEMMAS, FOLLOWUP_LABELS, LEVELS, NEIGHBOR_DEFS,
  REBRAND_COST, STORY_CHAPTERS, VENUES, growthBadge, neighborLevel, slotsPerDay,
  type ActionResult, type BrandKind, type Client, type Envelope, type GameState,
  type NeighborId, type PairInfo, type ViewMode,
} from "./types";

const MODES: { id: ViewMode; label: string; icon: string }[] = [
  { id: "mini", label: "迷你条", icon: "▬" },
  { id: "side", label: "侧边栏", icon: "▥" },
  { id: "wide", label: "展开", icon: "▦" },
];

function beep(kind: "good" | "bad" | "click") {
  try {
    if (localStorage.getItem("sidebar-sound") === "off") return;
    const ctx = new AudioContext();
    const notes = kind === "good" ? [660, 880, 1100] : kind === "bad" ? [320, 240] : [520];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.type = "sine";
      gain.gain.setValueAtTime(0.06, ctx.currentTime + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.09 + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.09);
      osc.stop(ctx.currentTime + i * 0.09 + 0.2);
    });
  } catch { /* audio unavailable */ }
}

function Bar({ value, color }: { value: number; color: string }) {
  return (
    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
    </div>
  );
}

function dimColor(score: number): string {
  return score >= 75 ? "var(--sage)" : score >= 55 ? "var(--gold)" : "var(--accent)";
}

export function App() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["game"],
    queryFn: async () => (await api.getState({})) as unknown as Envelope,
  });
  const [mode, setMode] = useState<ViewMode>(() => {
    const saved = typeof localStorage !== "undefined" ? localStorage.getItem("sidebar-mode") : null;
    return saved === "mini" || saved === "wide" ? saved : "side";
  });
  const modeInit = useRef(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [venue, setVenue] = useState("cafe");
  const [tab, setTab] = useState<"shop" | "couples" | "manage">("shop");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [resultModal, setResultModal] = useState<ActionResult | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [catHappy, setCatHappy] = useState(false);
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem("sidebar-sound") !== "off");
  const [confirmReset, setConfirmReset] = useState(false);
  const [sortBy, setSortBy] = useState<"arrive" | "patience" | "trust">("arrive");
  const [seenReports, setSeenReports] = useState(() => Number(localStorage.getItem("sidebar-seen-reports") ?? 0));

  const data = query.data;
  const state: GameState | undefined = data?.state;

  useEffect(() => {
    if (state && !modeInit.current) {
      modeInit.current = true;
      if (!localStorage.getItem("sidebar-mode")) setMode(state.viewMode);
    }
  }, [state]);

  // prune selection when clients leave / match away
  useEffect(() => {
    if (!state) return;
    setSelected((prev) => prev.filter((id) => state.clients.some((c) => c.id === id)));
  }, [state]);

  const applyResult = (env: Envelope) => {
    queryClient.setQueryData(["game"], env);
    const r = env.result;
    if (!r || !r.title) return;
    if (["match", "match-fail", "buddy", "buddy-fail", "followup", "followup-bad", "buddy-followup", "buddy-followup-bad", "upgrade", "story", "story-event", "brand", "neighbor"].includes(r.kind)) {
      setResultModal(r);
      beep(r.tone === "good" ? "good" : r.tone === "bad" ? "bad" : "click");
      if (r.kind === "match" || r.kind === "buddy") setSelected([]);
    } else {
      setToast(`${r.title}${r.body ? `：${r.body}` : ""}`);
      beep(r.tone === "good" ? "good" : r.tone === "bad" ? "bad" : "click");
      setTimeout(() => setToast(null), 4200);
    }
  };

  const mutation = useMutation({
    mutationFn: async (call: () => Promise<unknown>) => (await call()) as Envelope,
    onSuccess: applyResult,
    onError: () => {
      setToast("操作没成功，再试一次吧");
      setTimeout(() => setToast(null), 3000);
    },
  });
  const busy = mutation.isPending;
  const act = (call: () => Promise<unknown>) => { if (!busy) mutation.mutate(call); };

  const switchMode = (next: ViewMode) => {
    setMode(next);
    localStorage.setItem("sidebar-mode", next);
    beep("click");
    void api.setViewMode({ mode: next }).catch(() => undefined);
  };

  const toggleSelect = (id: string) => {
    beep("click");
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1] as string, id];
      return [...prev, id];
    });
  };

  const pair: PairInfo | undefined = useMemo(() => {
    if (!data || selected.length !== 2) return undefined;
    return data.pairs.find(
      (p) => (p.aId === selected[0] && p.bId === selected[1]) || (p.aId === selected[1] && p.bId === selected[0]),
    );
  }, [data, selected]);

  const bestPair: PairInfo | undefined = useMemo(() => {
    if (!data) return undefined;
    return [...data.pairs].filter((p) => !p.sameSex).sort((x, y) => y.compat - x.compat)[0];
  }, [data]);

  if (query.isPending || !state || !data) {
    return (
      <div className="flex min-h-[240px] items-center justify-center text-sm text-[var(--dim)]">
        正在开店门…
      </div>
    );
  }
  if (query.error) {
    return (
      <div className="p-6 text-center text-sm">
        <p>小店没开起来。</p>
        <button type="button" className="mt-3 rounded-full bg-[var(--accent)] px-4 py-2 text-white" onClick={() => query.refetch()}>
          再试一次
        </button>
      </div>
    );
  }

  const level = LEVELS[state.level] ?? LEVELS[0]!;
  const nextLevel = LEVELS[state.level + 1];
  const dueCouples = state.couples.filter(
    (c) => c.status !== "broken" && FOLLOWUP_DAYS[c.stage] !== undefined && state.day - c.startDay >= (FOLLOWUP_DAYS[c.stage] ?? 0),
  );
  const dueBuddies = state.buddies.filter(
    (b) => b.status !== "drifted" && FOLLOWUP_DAYS[b.stage] !== undefined && state.day - b.startDay >= (FOLLOWUP_DAYS[b.stage] ?? 0),
  );
  const detail = detailId ? state.clients.find((c) => c.id === detailId) : undefined;
  const sortedClients = [...state.clients].sort((a, b) =>
    sortBy === "patience" ? a.patience - b.patience : sortBy === "trust" ? b.trust - a.trust : a.arrivedDay - b.arrivedDay,
  );
  const venueInfo = VENUES.find((v) => v.id === venue) ?? VENUES[0]!;
  const brandInfo = BRANDS.find((b) => b.id === state.brand);
  const reportCount = state.monthlyReports.length + state.annualReports.length;
  const unseenReports = Math.max(0, reportCount - seenReports);
  const returningTomorrow = state.alumni.filter((a) => a.returnDay === state.day + 1);

  const petCat = () => {
    setCatHappy(true);
    setTimeout(() => setCatHappy(false), 1200);
    act(() => api.petCat({}));
  };

  const header = (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <p className="font-sign text-[15px] font-bold leading-tight">❤ {level.name}</p>
        <p className="shrink-0 text-xs text-[var(--dim)]">第 {state.day} 天 · 时段 {"●".repeat(state.slots)}{"○".repeat(Math.max(0, slotsPerDay(state) - state.slots))}</p>
      </div>
      <p className="mt-0.5 text-xs text-[var(--dim)]">
        🪙 {state.coins} 金币 · 口碑 {state.reputation} · 情侣 {state.stats.matched} 对
        {brandInfo && <span> · {brandInfo.icon}{brandInfo.name}</span>}
        {state.streak > 0 && <span className="font-bold text-[var(--accent)]"> · 🔥连营 {state.streak} 天</span>}
        {state.combo >= 2 && <span className="font-bold text-[var(--accent)]"> · ⚡连击 ×{state.combo}</span>}
        {state.fortune && <span> · {state.fortune.label}</span>}
      </p>
      <div className="mt-2 flex rounded-full border border-[var(--border)] bg-[var(--surface-2)] p-0.5" role="group" aria-label="形态切换">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-label={`切换到${m.label}`}
            aria-pressed={mode === m.id}
            onClick={() => switchMode(m.id)}
            className={`flex-1 rounded-full px-2 py-1.5 text-xs transition-all ${
              mode === m.id ? "bg-[var(--accent)] font-bold text-white shadow" : "text-[var(--dim)]"
            }`}
          >
            {m.icon} {m.label}
          </button>
        ))}
      </div>
    </div>
  );

  const brandOptions = (compact: boolean) => (
    <div className={`mt-2 grid gap-1.5 ${compact ? "grid-cols-3" : "grid-cols-1"}`}>
      {BRANDS.map((b) => {
        const active = state.brand === b.id;
        const cost = state.brand && !active ? REBRAND_COST : 0;
        return (
          <button
            key={b.id}
            type="button"
            disabled={busy || active || state.coins < cost}
            aria-label={`选择品牌定位：${b.name}。${b.pros}。代价：${b.cons}${cost ? `。换定位花 ${cost} 金币` : ""}`}
            aria-pressed={active}
            onClick={() => act(() => api.chooseBrand({ kind: b.id as BrandKind }))}
            className={`rounded-xl px-2.5 py-2 text-left transition disabled:opacity-60 ${
              active ? "bg-[var(--accent)] text-white shadow" : "bg-[var(--surface-2)] hover:ring-2 hover:ring-[var(--accent)]"
            }`}
          >
            <span className="block text-sm font-bold">{b.icon} {b.name}{active ? " · 当前" : cost ? ` · 🪙${cost}` : ""}</span>
            <span className={`mt-0.5 block text-[11px] leading-snug ${active ? "text-white/85" : "text-[var(--dim)]"}`}>
              {b.pros}；代价：{b.cons}
            </span>
          </button>
        );
      })}
    </div>
  );

  const brandCard = !state.brand ? (
    <section aria-label="品牌定位" className="rounded-2xl border border-[var(--accent)]/50 bg-[var(--surface)] p-3 shadow-sm">
      <p className="text-sm font-bold">🏷️ 给小店选个品牌定位 <span className="text-xs font-normal text-[var(--dim)]">三选一，各有取舍，首次免费</span></p>
      {brandOptions(false)}
    </section>
  ) : null;

  const goalCard = (
    <section aria-label="每日目标" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
      {state.goalChoices ? (
        <>
          <p className="text-sm font-bold">☀️ 今日目标三选一</p>
          <div className="mt-2 flex flex-col gap-1.5">
            {state.goalChoices.map((g, i) => (
              <button
                key={g.kind}
                type="button"
                disabled={busy}
                onClick={() => act(() => api.chooseGoal({ index: i }))}
                className="flex items-center justify-between rounded-xl bg-[var(--surface-2)] px-3 py-2 text-left text-sm transition hover:ring-2 hover:ring-[var(--accent)]"
              >
                <span>{g.label}</span>
                <span className="shrink-0 text-xs text-[var(--dim)]">奖 🪙{g.rewardCoins} 口碑+{g.rewardRep}</span>
              </button>
            ))}
          </div>
        </>
      ) : state.goal ? (
        <>
          <div className="flex items-center justify-between text-sm">
            <span className="font-bold">🎯 {state.goal.label}</span>
            <span className="text-xs text-[var(--dim)]">
              {state.goal.claimed ? "已达成 ✓" : `${Math.min(state.goal.progress, state.goal.target)}/${state.goal.target}`}
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Bar value={(state.goal.progress / state.goal.target) * 100} color="var(--accent)" />
            <span className="text-xs text-[var(--dim)]">奖 🪙{state.goal.rewardCoins}</span>
          </div>
        </>
      ) : null}
    </section>
  );

  const dueTomorrow =
    state.couples.filter((c) => c.status !== "broken" && FOLLOWUP_DAYS[c.stage] !== undefined && state.day + 1 - c.startDay === FOLLOWUP_DAYS[c.stage]).length +
    state.buddies.filter((b) => b.status !== "drifted" && FOLLOWUP_DAYS[b.stage] !== undefined && state.day + 1 - b.startDay === FOLLOWUP_DAYS[b.stage]).length;
  const urgentCount = state.clients.filter((c) => c.patience <= 2).length;

  const fortuneCard = (
    <section aria-label="每日运势" className="rounded-2xl border border-[var(--gold)]/60 bg-[var(--surface)] p-3 shadow-sm">
      {state.fortuneChoices ? (
        <>
          <p className="text-sm font-bold">🎋 今日运势抽签 <span className="text-xs font-normal text-[var(--dim)]">三选一，互斥，明天重抽</span></p>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {state.fortuneChoices.map((f, i) => (
              <button
                key={f.kind}
                type="button"
                disabled={busy}
                aria-label={`抽${f.label}：${f.desc}`}
                onClick={() => act(() => api.chooseFortune({ index: i }))}
                className="rounded-xl bg-[var(--surface-2)] px-1.5 py-2 text-center transition hover:ring-2 hover:ring-[var(--gold)]"
              >
                <span className="block text-sm font-bold">{f.label}</span>
                <span className="mt-0.5 block text-[11px] leading-tight text-[var(--dim)]">{f.desc}</span>
              </button>
            ))}
          </div>
        </>
      ) : state.fortune ? (
        <p className="text-sm">
          <span className="font-bold">{state.fortune.label}</span>
          <span className="text-[var(--dim)]"> · {state.fortune.desc}（今日生效）</span>
          {state.streak > 0 && <span className="float-right text-xs font-bold text-[var(--accent)]">🔥连营 {state.streak} 天</span>}
        </p>
      ) : null}
    </section>
  );

  const tomorrowCard = (
    <section aria-label="明日预告" className="rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[13px] shadow-sm">
      <span className="font-bold">🔮 明日预告</span>
      <span className="text-[var(--dim)]">
        {" "}· 来客约 {state.tomorrow?.arrivals ?? 1} 位{state.tomorrow?.vip ? "，其中有 👑VIP 登门" : ""}
        {state.pendingReferrals.length > 0 ? ` · 🏘️ 邻居推荐 ${state.pendingReferrals.length} 位在路上` : ""}
        {returningTomorrow.length > 0 ? ` · 🔁 老客 ${returningTomorrow.map((a) => a.client.name).join("、")} 明天回流` : ""}
        {dueTomorrow > 0 ? ` · 🧧 ${dueTomorrow} 个回访明天到期` : ""}
        {urgentCount > 0 ? ` · ⏳ ${urgentCount} 位客户耐心告急` : ""}
        {state.combo >= 1 ? ` · ⚡连击 ×${state.combo} 别断` : ""}
      </span>
      {(dueTomorrow > 0 || urgentCount > 0) && <span className="pulse-dot ml-1.5 inline-block h-2 w-2 rounded-full bg-[var(--accent)] align-middle" aria-label="有待办" />}
    </section>
  );

  const pairPanel = (
    <section aria-label="配对面板" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
      {selected.length < 2 || !pair ? (
        <div className="text-center">
          <p className="text-sm font-bold">🧵 点两位客户，牵起红线</p>
          <p className="mt-1 text-xs text-[var(--dim)]">
            {selected.length === 1
              ? `已选 ${state.clients.find((c) => c.id === selected[0])?.name ?? ""}，再选一位`
              : "在场景或卡片里点选，介绍花 1 个时段"}
          </p>
          {bestPair && (
            <button
              type="button"
              className="mt-2.5 rounded-full bg-[var(--accent-soft)] px-3.5 py-1.5 text-sm font-bold text-[var(--accent)]"
              onClick={() => setSelected([bestPair.aId, bestPair.bId])}
            >
              🔮 月老提示：最合拍的一对（{bestPair.compat} 分）
            </button>
          )}
        </div>
      ) : (
        <PairDetail
          state={state}
          pair={pair}
          venue={venue}
          setVenue={setVenue}
          busy={busy}
          onIntroduce={() => act(() => api.introduce({ aId: pair.aId, bId: pair.bId, venueId: venue }))}
          onClear={() => setSelected([])}
        />
      )}
      <div className="mt-3 flex gap-2 border-t border-dashed border-[var(--border)] pt-3">
        <button
          type="button"
          disabled={busy}
          onClick={() => act(() => api.advanceDay({ days: 1 }))}
          className="flex-1 rounded-full bg-[var(--wood)] py-2 text-sm font-bold text-white shadow-sm transition active:scale-[0.98]"
        >
          🌙 推进一天
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => act(() => api.advanceDay({ days: 7 }))}
          className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2 text-sm"
          aria-label="推进七天"
        >
          +7天
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => act(() => api.advanceDay({ days: 30 }))}
          className="rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-3.5 py-2 text-sm"
          aria-label="推进三十天"
        >
          +30天
        </button>
      </div>
      {state.slots === 0 && <p className="mt-1.5 text-center text-xs text-[var(--accent)]">今天时段用完啦，推进一天继续接待</p>}
    </section>
  );

  const clientGrid = (
    <section aria-label="客户列表">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-bold">
          店里客户 {state.clients.length}/{level.capacity}
          <span className="ml-1.5 font-normal text-[var(--dim)]">
            ♀{state.clients.filter((c) => c.gender === "f").length} ♂{state.clients.filter((c) => c.gender === "m").length}
          </span>
        </h2>
        <div className="flex gap-1 text-xs" role="group" aria-label="客户排序">
          {([["arrive", "到店"], ["patience", "耐心"], ["trust", "信任"]] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={sortBy === key}
              onClick={() => setSortBy(key)}
              className={`rounded-full px-2 py-0.5 ${sortBy === key ? "bg-[var(--accent)] font-bold text-white" : "bg-[var(--surface)] text-[var(--dim)]"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className={`grid gap-2 ${mode === "wide" ? "grid-cols-3 xl:grid-cols-4" : "grid-cols-2"}`}>
        {sortedClients.map((c) => (
          <ClientCard
            key={c.id}
            client={c}
            selected={selected.includes(c.id)}
            busy={busy}
            slots={state.slots}
            onSelect={() => toggleSelect(c.id)}
            onDetail={() => setDetailId(c.id)}
            onTalk={() => act(() => api.talkClient({ clientId: c.id }))}
          />
        ))}
      </div>
      {state.clients.length === 0 && (
        <p className="rounded-2xl border border-dashed border-[var(--border)] p-4 text-center text-sm text-[var(--dim)]">
          店里没人啦，推进一天等新客进门。
        </p>
      )}
    </section>
  );

  const couplesTab = (
    <div className="flex flex-col gap-3">
      <section aria-label="故事收集册" className="rounded-2xl border border-[var(--gold)]/60 bg-[var(--surface)] p-3 shadow-sm">
        <h2 className="text-sm font-bold">📖 故事收集册 <span className="font-normal text-[var(--dim)]">（{state.storyBook.length} 篇 · 挖小传、牵线、回访都会续写）</span></h2>
        {state.storyBook.length === 0 ? (
          <p className="mt-1.5 text-[13px] leading-snug text-[var(--dim)]">
            每位客户背后都有三章小传：来历、心结、愿望。去客户档案里花时段深挖，心结能解释雷区，愿望能让约会事半功倍。
          </p>
        ) : (
          <ul className="mt-2 flex max-h-72 flex-col gap-2 overflow-y-auto">
            {state.storyBook.map((e) => (
              <li key={e.id} className="flex gap-2 rounded-xl bg-[var(--surface-2)] px-2.5 py-2 text-[13px] leading-snug">
                <img src={portraitSrc(e.portrait)} alt="" className="h-9 w-9 shrink-0 rounded-full object-cover object-top" />
                <span>
                  <span className="block text-[11px] text-[var(--dim)]">第{e.day}天 · {e.name} · {e.chapter}</span>
                  <span className="font-bold">{e.title}</span>
                  <span className="block">{e.text}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {state.couples.length > 0 && (
        <section aria-label="情侣相册" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
          <h2 className="text-sm font-bold">📸 情侣相册 <span className="font-normal text-[var(--dim)]">（{state.couples.length} 对 · 感谢信 {state.letters.length} 封）</span></h2>
          <div className={`mt-2 grid gap-2 ${mode === "wide" ? "grid-cols-4" : "grid-cols-3"}`}>
            {state.couples.slice(0, mode === "wide" ? 12 : 9).map((c) => (
              <figure key={c.id} className="overflow-hidden rounded-xl bg-[var(--surface-2)] text-center">
                <span className="flex">
                  <img src={portraitSrc(c.aPortrait)} alt={c.aName} className="h-14 w-1/2 object-cover object-top" />
                  <img src={portraitSrc(c.bPortrait)} alt={c.bName} className="h-14 w-1/2 object-cover object-top" />
                </span>
                <figcaption className="truncate px-1 py-1 text-[11px]">
                  {c.status === "married" ? "💍" : c.status === "broken" ? "💔" : "❤️"} {c.aName}×{c.bName}
                  <span className="block text-[var(--dim)]">第{c.startDay}天 · 契合{c.compat}</span>
                </figcaption>
              </figure>
            ))}
          </div>
          {state.letters.length > 0 && (
            <details className="mt-2">
              <summary className="cursor-pointer text-sm font-bold text-[var(--accent)]">💌 感谢信收藏（{state.letters.length}）</summary>
              <ul className="mt-2 flex max-h-64 flex-col gap-2 overflow-y-auto">
                {state.letters.map((l) => (
                  <li key={l.id} className="flex gap-2 rounded-xl bg-[var(--surface-2)] px-2.5 py-2 text-[13px] leading-snug">
                    <span className="flex shrink-0 -space-x-2">
                      <img src={portraitSrc(l.aPortrait)} alt="" className="h-8 w-8 rounded-full object-cover object-top" />
                      <img src={portraitSrc(l.bPortrait)} alt="" className="h-8 w-8 rounded-full object-cover object-top" />
                    </span>
                    <span>
                      <span className="block text-[11px] text-[var(--dim)]">第{l.day}天 · {l.from}</span>
                      {l.text}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}
      {(dueCouples.length > 0 || dueBuddies.length > 0) && (
        <p className="rounded-2xl bg-[var(--accent-soft)] px-3 py-2 text-sm font-bold text-[var(--accent)]">
          🔔 {dueCouples.length + dueBuddies.length} 个回访到期，点下面领取
        </p>
      )}
      <section aria-label="情侣档案">
        <h2 className="mb-2 text-sm font-bold">💑 情侣档案（{state.couples.length}）</h2>
        {state.couples.length === 0 && <p className="text-sm text-[var(--dim)]">还没有牵成的情侣，去店面牵第一对吧。</p>}
        <div className={`grid gap-2 ${mode === "wide" ? "grid-cols-2" : "grid-cols-1"}`}>
          {state.couples.map((c) => {
            const due = c.status !== "broken" && FOLLOWUP_DAYS[c.stage] !== undefined && state.day - c.startDay >= (FOLLOWUP_DAYS[c.stage] ?? 0);
            const nextIn = FOLLOWUP_DAYS[c.stage] !== undefined ? (FOLLOWUP_DAYS[c.stage] ?? 0) - (state.day - c.startDay) : null;
            return (
              <article key={c.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
                <div className="flex items-center gap-2">
                  <img src={portraitSrc(c.aPortrait)} alt={c.aName} className="h-12 w-12 rounded-full bg-[var(--surface-2)] object-cover object-top" />
                  <span aria-hidden="true">{c.status === "broken" ? "💔" : c.status === "married" ? "💍" : "❤️"}</span>
                  <img src={portraitSrc(c.bPortrait)} alt={c.bName} className="h-12 w-12 rounded-full bg-[var(--surface-2)] object-cover object-top" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold">{c.aName} × {c.bName}</p>
                    <p className="text-xs text-[var(--dim)]">
                      契合 {c.compat} · 在一起 {state.day - c.startDay} 天
                      {c.status === "married" ? " · 已领证" : c.status === "broken" ? " · 已分手" : ""}
                    </p>
                    <p className="mt-0.5 text-xs leading-snug text-[var(--dim)]">📖 {c.storyLine}</p>
                  </div>
                </div>
                <div className="mt-2 flex items-center gap-1.5 text-xs">
                  {FOLLOWUP_LABELS.map((label, i) => (
                    <span
                      key={label}
                      className={`rounded-full px-2 py-0.5 ${i < c.stage ? "bg-[var(--sage)] font-bold text-white" : "bg-[var(--surface-2)] text-[var(--dim)]"}`}
                    >
                      {label}{i < c.stage ? " ✓" : ""}
                    </span>
                  ))}
                  {c.status === "together" && !due && nextIn !== null && (
                    <span className="ml-auto text-[var(--dim)]">{FOLLOWUP_LABELS[c.stage]}回访还有 {nextIn} 天</span>
                  )}
                </div>
                {due && (
                  <div className="mt-2 rounded-2xl bg-[var(--accent-soft)] px-3 py-2.5">
                    <p className="text-[13px] font-bold">🧧 {FOLLOWUP_LABELS[c.stage]}回访 · 故事的岔路</p>
                    <p className="mt-0.5 text-[13px] leading-snug">{FOLLOWUP_DILEMMAS[c.stage]}</p>
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        disabled={busy || state.coins < 50}
                        onClick={() => act(() => api.claimFollowup({ coupleId: c.id, choiceIndex: 0 }))}
                        className="flex-1 rounded-full bg-[var(--accent)] py-2 text-[13px] font-bold text-white shadow-sm disabled:opacity-45"
                      >
                        用心帮忙 🪙50
                        <span className="block text-[11px] font-normal opacity-85">分手风险大降，红包更厚</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => act(() => api.claimFollowup({ coupleId: c.id, choiceIndex: 1 }))}
                        className="flex-1 rounded-full bg-[var(--surface)] py-2 text-[13px] font-bold shadow-sm"
                      >
                        送祝福不干预
                        <span className="block text-[11px] font-normal text-[var(--dim)]">尊重边界，口碑 +1</span>
                      </button>
                    </div>
                    {state.coins < 50 && <p className="mt-1 text-center text-[11px] text-[var(--accent)]">金币不够用心帮忙（需 50），可以送祝福</p>}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {state.buddies.length > 0 && (
        <section aria-label="铁子档案">
          <h2 className="mb-2 text-sm font-bold">🍻 铁子档案（{state.buddies.length}）</h2>
          <div className={`grid gap-2 ${mode === "wide" ? "grid-cols-2" : "grid-cols-1"}`}>
            {state.buddies.map((b) => {
              const due = b.status !== "drifted" && FOLLOWUP_DAYS[b.stage] !== undefined && state.day - b.startDay >= (FOLLOWUP_DAYS[b.stage] ?? 0);
              return (
                <article key={b.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
                  <div className="flex items-center gap-2">
                    <img src={portraitSrc(b.aPortrait)} alt={b.aName} className="h-12 w-12 rounded-full bg-[var(--surface-2)] object-cover object-top" />
                    <span aria-hidden="true">{b.gender === "m" ? "🍺" : "🧋"}</span>
                    <img src={portraitSrc(b.bPortrait)} alt={b.bName} className="h-12 w-12 rounded-full bg-[var(--surface-2)] object-cover object-top" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">
                        {b.aName} × {b.bName}
                        <span className="ml-1 text-xs font-normal text-[var(--dim)]">{b.gender === "m" ? "铁哥们" : "铁姐们"}</span>
                      </p>
                      <p className="text-xs text-[var(--dim)]">义气 {b.chemistry} · 结拜 {state.day - b.startDay} 天{b.status === "drifted" ? " · 已疏远" : ""}</p>
                    </div>
                  </div>
                  {due && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => act(() => api.claimBuddyFollowup({ buddyId: b.id }))}
                      className="mt-2 w-full rounded-full bg-[var(--sage)] py-2 text-sm font-bold text-white shadow-sm"
                    >
                      🍻 领取{FOLLOWUP_LABELS[b.stage]}回访
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );

  const manageTab = (
    <div className="flex flex-col gap-3">
      <section aria-label="店面升级" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
        <p className="text-sm font-bold">🏠 {level.name}（{state.level + 1}/5 级）</p>
        <p className="mt-1 text-xs text-[var(--dim)]">容量 {level.capacity} 人 · 介绍费 ×{level.feeMul} · 每周租金 {40 + state.level * 60} 金币</p>
        <div className="mt-2 flex gap-1">
          {LEVELS.map((l, i) => (
            <span key={l.name} className={`flex-1 rounded-full py-1 text-center text-[11px] ${i <= state.level ? "bg-[var(--accent)] font-bold text-white" : "bg-[var(--surface-2)] text-[var(--dim)]"}`}>
              {l.name}
            </span>
          ))}
        </div>
        {nextLevel ? (
          <button
            type="button"
            disabled={busy || state.coins < nextLevel.upgradeCost}
            onClick={() => act(() => api.upgrade({}))}
            className="mt-3 w-full rounded-full bg-[var(--accent)] py-2.5 text-sm font-bold text-white shadow-sm disabled:opacity-45"
          >
            升级为「{nextLevel.name}」· 🪙{nextLevel.upgradeCost}
            {state.coins < nextLevel.upgradeCost ? `（还差 ${nextLevel.upgradeCost - state.coins}）` : ""}
          </button>
        ) : (
          <p className="mt-3 text-center text-sm font-bold text-[var(--gold)]">✨ 已是月老殿，红线牵遍天下</p>
        )}
      </section>

      <section aria-label="品牌定位" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
        <p className="text-sm font-bold">
          🏷️ 品牌定位
          <span className="ml-1.5 text-xs font-normal text-[var(--dim)]">
            {brandInfo ? `当前「${brandInfo.name}」（第 ${state.brandSinceDay} 天定下）· 换定位 🪙${REBRAND_COST}` : "还没选，首次免费"}
          </span>
        </p>
        {brandOptions(mode === "wide")}
        {state.brand && state.coins < REBRAND_COST && (
          <p className="mt-1.5 text-center text-[11px] text-[var(--dim)]">金币攒到 {REBRAND_COST} 才能换定位重新装修</p>
        )}
      </section>

      <section aria-label="街区邻居合作" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
        <p className="text-sm font-bold">🏘️ 街区邻居合作 <span className="text-xs font-normal text-[var(--dim)]">联名加成 + 推荐客人，最高 Lv3</span></p>
        <div className="mt-2 flex flex-col gap-2">
          {NEIGHBOR_DEFS.map((def) => {
            const nb = state.neighbors.find((n) => n.id === def.id);
            const lv = nb?.level ?? 0;
            const cost = lv < 3 ? (def.costs[lv] ?? 480) : null;
            return (
              <article key={def.id} className="rounded-2xl bg-[var(--surface-2)] px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-bold">
                    {def.icon} {def.shop}
                    <span className="ml-1 text-xs font-normal text-[var(--dim)]">{def.owner}</span>
                  </p>
                  <span className="shrink-0 text-xs font-bold" aria-label={`合作等级 ${lv}`}>
                    {"●".repeat(lv)}{"○".repeat(3 - lv)} Lv{lv}
                  </span>
                </div>
                <p className="mt-0.5 text-[12px] leading-snug text-[var(--dim)]">{def.effect}</p>
                <p className="mt-0.5 text-[11px] text-[var(--dim)]">
                  已推荐 {nb?.referrals ?? 0} 位客人{(nb?.earned ?? 0) > 0 ? ` · 联名分成累计 🪙${nb?.earned}` : ""}
                  {state.pendingReferrals.includes(def.id) ? " · 🏘️ 有一位推荐客人在路上" : ""}
                </p>
                {cost !== null ? (
                  <button
                    type="button"
                    disabled={busy || state.coins < cost || state.slots <= 0}
                    aria-label={`与${def.shop}合作升到 Lv${lv + 1}，花 ${cost} 金币和 1 个时段`}
                    onClick={() => act(() => api.cooperateNeighbor({ neighborId: def.id as NeighborId }))}
                    className="mt-2 w-full rounded-full bg-[var(--sage)] py-2 text-[13px] font-bold text-white shadow-sm disabled:opacity-45"
                  >
                    🤝 深化合作 Lv{lv} → Lv{lv + 1}（🪙{cost} · 1 时段）
                  </button>
                ) : (
                  <p className="mt-2 text-center text-[12px] font-bold text-[var(--sage)]">✨ 铁合作，联名加成全开</p>
                )}
                {cost !== null && state.coins < cost && (
                  <p className="mt-1 text-center text-[11px] text-[var(--accent)]">还差 {cost - state.coins} 金币</p>
                )}
                {cost !== null && state.slots <= 0 && (
                  <p className="mt-1 text-center text-[11px] text-[var(--accent)]">时段用完啦，推进一天再串门</p>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section aria-label="月度小报表" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
        <p className="text-sm font-bold">
          📊 月度小报表
          <span className="ml-1.5 text-xs font-normal text-[var(--dim)]">
            本月已过 {Math.min(30, state.day - state.monthBase.day + 1)}/30 天 · 牵成 {state.stats.matched - state.monthBase.matched} 对
          </span>
        </p>
        {state.monthlyReports.length === 0 ? (
          <p className="mt-1.5 text-[13px] leading-snug text-[var(--dim)]">
            每满 30 天自动出一份小报表：牵成、进账、口碑涨跌、评级和下月建议，评级好还有街区口碑奖金。第一份在第 31 天清晨送到。
          </p>
        ) : (
          <div className="mt-2 flex flex-col gap-2">
            {state.monthlyReports.slice(0, 3).map((r) => (
              <article key={r.id} className="rounded-2xl bg-[var(--surface-2)] px-3 py-2.5 text-[13px] leading-snug">
                <p className="font-bold">
                  <span className={`mr-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-black text-white ${r.rating === "S" ? "bg-[var(--gold)]" : r.rating === "A" ? "bg-[var(--sage)]" : r.rating === "B" ? "bg-[var(--wood)]" : "bg-[var(--dim)]"}`}>
                    {r.rating}
                  </span>
                  {r.label} · {r.title}
                </p>
                <p className="mt-1 text-[var(--dim)]">
                  牵成 {r.matched} 对 · 翻车 {r.failed} 次 · 铁子 {r.buddies} 对 · 小传 {r.stories} 章
                  <br />
                  介绍费 🪙{r.feeIncome} · 净收益 {r.coinsDelta >= 0 ? "+" : ""}{r.coinsDelta} · 口碑 {r.repDelta >= 0 ? "+" : ""}{r.repDelta}
                  <br />
                  来客 {r.arrivals} 位 · 离开 {r.left} 位 · 老客回流 {r.returned} 位
                  {r.bonus > 0 ? ` · 奖金 +🪙${r.bonus}` : ""}
                </p>
                <p className="mt-1">💡 {r.suggestion}</p>
              </article>
            ))}
            {state.monthlyReports.length > 3 && (
              <details>
                <summary className="cursor-pointer text-[13px] font-bold text-[var(--accent)]">
                  往期报表（共 {state.monthlyReports.length} 份）
                </summary>
                <ul className="mt-1.5 flex flex-col gap-1 text-[12px] text-[var(--dim)]">
                  {state.monthlyReports.slice(3).map((r) => (
                    <li key={r.id}>{r.label} · 评级 {r.rating}「{r.title}」· 牵成 {r.matched} 对 · 净收益 {r.coinsDelta >= 0 ? "+" : ""}{r.coinsDelta}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
      </section>

      <section aria-label="年度报告" className="rounded-2xl border border-[var(--gold)]/60 bg-[var(--surface)] p-3 shadow-sm">
        <p className="text-sm font-bold">🏆 年度报告 <span className="text-xs font-normal text-[var(--dim)]">一年 360 天，12 份月报汇总</span></p>
        <div className="mt-2 flex items-center gap-2 text-xs">
          <Bar value={Math.min(100, ((state.day - state.yearBase.day + 1) / 360) * 100)} color="var(--gold)" />
          <span className="shrink-0 text-[var(--dim)]">
            {Math.min(360, state.day - state.yearBase.day + 1)}/360 天
          </span>
        </div>
        {state.annualReports.length === 0 ? (
          <p className="mt-1.5 text-[13px] leading-snug text-[var(--dim)]">
            满一年自动生成：年度称号、全年牵成与领证数、最甜的一对，还有街区年度红包。当前已牵成 {state.stats.matched - state.yearBase.matched} 对，继续牵线攒称号吧。
          </p>
        ) : (
          <div className="mt-2 flex flex-col gap-2">
            {state.annualReports.map((y) => (
              <article key={y.id} className="rounded-2xl bg-[var(--surface-2)] px-3 py-2.5 text-[13px] leading-snug">
                <p className="font-bold">🏆 {y.label} · 称号「{y.title}」</p>
                <p className="mt-1">{y.summary}</p>
                <p className="mt-1 text-[var(--dim)]">
                  介绍费 🪙{y.feeIncome} · 净收益 {y.coinsDelta >= 0 ? "+" : ""}{y.coinsDelta} · 口碑 {y.repDelta >= 0 ? "+" : ""}{y.repDelta}
                  {y.bestCouple ? ` · 最甜一对 ${y.bestCouple}` : ""}
                </p>
              </article>
            ))}
          </div>
        )}
      </section>

      <section aria-label="经营数据" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
        <p className="text-sm font-bold">📊 经营账本</p>
        <div className="mt-2 grid grid-cols-3 gap-2 text-center">
          {[
            [`${state.stats.matched}`, "牵成情侣"],
            [`${state.stats.failed}`, "没看对眼"],
            [`${state.stats.buddies}`, "结拜铁子"],
            [`🪙${state.stats.earned}`, "累计介绍费"],
            [`${state.stats.chats}`, "聊天打听"],
            [`${state.day}`, "开店天数"],
            [`🔥${state.streak}`, "连续经营"],
            [`⚡${state.bestCombo}`, "最高连击"],
            [`💌${state.letters.length}`, "感谢信"],
            [`📖${state.stats.stories}`, "挖到小传章节"],
            [`🏘️${state.neighbors.reduce((s, n) => s + n.referrals, 0)}`, "邻居推荐客人"],
            [`🔁${state.alumni.length}`, "待回流老客"],
            [`📊${state.monthlyReports.length}`, "月度报表"],
          ].map(([value, label]) => (
            <div key={label} className="rounded-xl bg-[var(--surface-2)] px-1 py-2">
              <p className="text-base font-bold">{value}</p>
              <p className="text-[11px] text-[var(--dim)]">{label}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between text-sm">
          <span>🔊 音效</span>
          <button
            type="button"
            aria-pressed={soundOn}
            onClick={() => {
              const next = !soundOn;
              setSoundOn(next);
              localStorage.setItem("sidebar-sound", next ? "on" : "off");
            }}
            className={`rounded-full px-3 py-1 text-xs font-bold ${soundOn ? "bg-[var(--sage)] text-white" : "bg-[var(--surface-2)] text-[var(--dim)]"}`}
          >
            {soundOn ? "开" : "关"}
          </button>
        </div>
      </section>

      <section aria-label="小店日志" className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
        <p className="text-sm font-bold">📖 小店日志</p>
        <ul className="mt-2 flex max-h-56 flex-col gap-1.5 overflow-y-auto text-[13px] leading-snug">
          {state.log.map((entry, i) => (
            <li key={`${entry.day}-${i}`} className={entry.tone === "good" ? "text-[var(--sage)]" : entry.tone === "bad" ? "text-[var(--accent)]" : "text-[var(--dim)]"}>
              <span className="mr-1 text-[11px] opacity-70">第{entry.day}天</span>
              {entry.text}
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="重新开店" className="rounded-2xl border border-dashed border-[var(--border)] p-3">
        {confirmReset ? (
          <div className="flex items-center gap-2 text-sm">
            <span className="flex-1">侧边栏版存档清零重开？完整版不受影响。</span>
            <button
              type="button"
              disabled={busy}
              className="rounded-full bg-[var(--accent)] px-3 py-1.5 font-bold text-white"
              onClick={() => { setConfirmReset(false); setSelected([]); act(() => api.resetGame({})); }}
            >
              确认重开
            </button>
            <button type="button" className="rounded-full bg-[var(--surface)] px-3 py-1.5" onClick={() => setConfirmReset(false)}>
              取消
            </button>
          </div>
        ) : (
          <button type="button" className="w-full py-1 text-sm text-[var(--dim)]" onClick={() => setConfirmReset(true)}>
            重新开一家小店
          </button>
        )}
      </section>
    </div>
  );

  const tabs = (
    <nav className="flex gap-1.5" aria-label="页面切换">
      {([
        ["shop", "🏠 店面"],
        ["couples", `📖 情侣故事${dueCouples.length + dueBuddies.length ? ` ·${dueCouples.length + dueBuddies.length}` : ""}`],
        ["manage", `🧮 经营${unseenReports > 0 ? ` ·📊${unseenReports}` : ""}`],
      ] as const).map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={tab === key}
          onClick={() => {
            setTab(key);
            if (key === "manage") {
              setSeenReports(reportCount);
              localStorage.setItem("sidebar-seen-reports", String(reportCount));
            }
          }}
          className={`flex-1 rounded-full py-2 text-sm transition ${
            tab === key ? "bg-[var(--accent)] font-bold text-white shadow" : "bg-[var(--surface)] text-[var(--dim)]"
          }`}
        >
          {label}
        </button>
      ))}
    </nav>
  );

  const shopContent = mode === "wide" ? (
    <div className="grid items-start gap-3 lg:grid-cols-[1fr_340px]">
      <div className="flex min-w-0 flex-col gap-3">
        <ShopScene clients={state.clients} selectedIds={selected} coupleCount={state.couples.length} onSelect={toggleSelect} onCat={petCat} catHappy={catHappy} tall />
        {clientGrid}
      </div>
      <div className="flex flex-col gap-3">
        {brandCard}
        {fortuneCard}
        {goalCard}
        {pairPanel}
        {tomorrowCard}
      </div>
    </div>
  ) : (
    <div className="flex flex-col gap-3">
      <ShopScene clients={state.clients} selectedIds={selected} coupleCount={state.couples.length} onSelect={toggleSelect} onCat={petCat} catHappy={catHappy} tall={false} />
      {brandCard}
      {fortuneCard}
      {goalCard}
      {pairPanel}
      {tomorrowCard}
      {clientGrid}
    </div>
  );

  return (
    <div className="min-h-screen">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main
        className="mode-shell mx-auto px-2.5 pb-8 pt-2.5"
        style={{ maxWidth: mode === "mini" ? 440 : mode === "side" ? 392 : 1040 }}
      >
        {mode === "mini" ? (
          <div key="mini" className="mode-fade rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-md">
            {header}
            <div className="mt-2.5 flex items-center gap-2">
              <div className="flex -space-x-2.5">
                {state.clients.slice(0, 4).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-label={`展开查看 ${c.name}`}
                    onClick={() => switchMode("side")}
                    className="h-10 w-10 overflow-hidden rounded-full border-2 border-[var(--surface)] bg-[var(--surface-2)]"
                    style={{ minHeight: 0 }}
                  >
                    <img src={portraitSrc(c.portrait)} alt={c.name} className="h-full w-full object-cover object-top" />
                  </button>
                ))}
              </div>
              <div className="min-w-0 flex-1 text-xs leading-snug">
                <p className="truncate">
                  {state.goal
                    ? `🎯 ${state.goal.label}（${Math.min(state.goal.progress, state.goal.target)}/${state.goal.target}）${state.goal.claimed ? " ✓" : ""}`
                    : "🎯 今日目标还没选，点开挑一个"}
                </p>
                <p className="truncate text-[var(--dim)]">
                  店里 {state.clients.length} 位客户 · 情侣 {state.couples.filter((c) => c.status !== "broken").length} 对 · 📖故事册 {state.storyBook.length} 篇
                  {brandInfo ? ` · ${brandInfo.icon}${brandInfo.name}` : " · 🏷️定位未选"}
                  {state.alumni.length > 0 ? ` · 🔁${state.alumni.length}位老客待回流` : ""}
                  {state.streak > 0 ? ` · 🔥连营${state.streak}天` : ""}
                  {state.combo >= 2 ? ` · ⚡连击×${state.combo}` : ""}
                </p>
                <p className="truncate text-[var(--dim)]">
                  {state.fortuneChoices
                    ? "🎋 今日运势还没抽，点开抽一支"
                    : `🔮 明日来客约 ${state.tomorrow?.arrivals ?? 1} 位${state.tomorrow?.vip ? "（有VIP）" : ""}${dueTomorrow > 0 ? ` · ${dueTomorrow} 个回访到期` : ""}`}
                </p>
              </div>
              {data.todo > 0 && (
                <button
                  type="button"
                  aria-label={`${data.todo} 件待办，展开处理`}
                  onClick={() => switchMode("side")}
                  className="pulse-dot flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] px-1.5 text-xs font-bold text-white"
                  style={{ minHeight: 0 }}
                >
                  {data.todo}
                </button>
              )}
            </div>
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                onClick={petCat}
                aria-label="摸摸店猫"
                className={`flex-1 rounded-full bg-[var(--surface-2)] py-2 text-sm ${catHappy ? "cat-happy" : ""}`}
              >
                🐱 摸店猫{state.catPetsToday > 0 ? `（${state.catPetsToday}/3）` : ""}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => act(() => api.advanceDay({ days: 1 }))}
                className="flex-1 rounded-full bg-[var(--wood)] py-2 text-sm font-bold text-white"
              >
                🌙 推进一天
              </button>
              <button
                type="button"
                onClick={() => switchMode("side")}
                className="flex-1 rounded-full bg-[var(--accent)] py-2 text-sm font-bold text-white"
              >
                展开小店 ›
              </button>
            </div>
          </div>
        ) : (
          <div key={mode} className="mode-fade flex flex-col gap-3">
            <div className="rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
              {header}
              <div className="mt-2.5">{tabs}</div>
            </div>
            {tab === "shop" && shopContent}
            {tab === "couples" && couplesTab}
            {tab === "manage" && manageTab}
          </div>
        )}
      </main>

      {/* toast */}
      {toast && (
        <div role="status" className="modal-in fixed bottom-safe-offset-4 left-1/2 z-50 w-[min(92vw,420px)] -translate-x-1/2 rounded-2xl bg-[#3d2c29] px-4 py-3 text-center text-sm text-[#fff3e2] shadow-xl">
          {toast}
        </div>
      )}

      {/* story knot event */}
      {state.storyEvent && !resultModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label={state.storyEvent.title}>
          <div className="modal-in w-full max-w-[400px] rounded-3xl bg-[var(--surface)] p-5 shadow-2xl">
            <p className="text-center text-3xl" aria-hidden="true">📖</p>
            <h2 className="font-sign mt-1 text-center text-lg font-bold">{state.storyEvent.title}</h2>
            <p className="mt-2 text-center text-sm leading-relaxed text-[var(--dim)]">{state.storyEvent.body}</p>
            <div className="mt-4 flex flex-col gap-2">
              {state.storyEvent.choices.map((choice, i) => (
                <button
                  key={choice.label}
                  type="button"
                  disabled={busy || (i === 0 && state.coins < 40)}
                  onClick={() => act(() => api.resolveStoryEvent({ choiceIndex: i }))}
                  className="rounded-2xl bg-[var(--surface-2)] px-4 py-3 text-left transition hover:ring-2 hover:ring-[var(--gold)] disabled:opacity-45"
                >
                  <span className="block text-sm font-bold">{choice.label}{i === 0 && state.coins < 40 ? "（金币不够）" : ""}</span>
                  <span className="block text-xs text-[var(--dim)]">{choice.hint}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* random event */}
      {state.event && !state.storyEvent && !resultModal && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label={state.event.title}>
          <div className="modal-in w-full max-w-[400px] rounded-3xl bg-[var(--surface)] p-5 shadow-2xl">
            <p className="text-center text-3xl" aria-hidden="true">🎲</p>
            <h2 className="font-sign mt-1 text-center text-lg font-bold">{state.event.title}</h2>
            <p className="mt-2 text-center text-sm leading-relaxed text-[var(--dim)]">{state.event.body}</p>
            <div className="mt-4 flex flex-col gap-2">
              {state.event.choices.map((choice, i) => (
                <button
                  key={choice.label}
                  type="button"
                  disabled={busy}
                  onClick={() => act(() => api.resolveEvent({ choiceIndex: i }))}
                  className="rounded-2xl bg-[var(--surface-2)] px-4 py-3 text-left transition hover:ring-2 hover:ring-[var(--accent)]"
                >
                  <span className="block text-sm font-bold">{choice.label}</span>
                  <span className="block text-xs text-[var(--dim)]">{choice.hint}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* client detail */}
      {detail && (
        <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label={`${detail.name}的档案`}>
          <div className="modal-in max-h-[88vh] w-full max-w-[400px] overflow-y-auto rounded-3xl bg-[var(--surface)] p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <img src={portraitSrc(detail.portrait)} alt={detail.name} className="h-28 w-24 shrink-0 rounded-2xl bg-[var(--surface-2)] object-cover object-top" />
              <div className="min-w-0 flex-1">
                <h2 className="font-sign text-lg font-bold">
                  {detail.vip ? "👑 " : ""}{detail.name}
                  <span className="ml-1.5 text-sm font-normal text-[var(--dim)]">{detail.gender === "f" ? "♀" : "♂"} {detail.age}岁</span>
                </h2>
                <p className="text-sm text-[var(--dim)]">{detail.job} · {detail.personality}</p>
                <p className="mt-1 text-xs">耐心 {"❤️".repeat(Math.min(7, Math.ceil(detail.patience / 2)))}{detail.patience <= 2 ? " 快走啦！" : `（${detail.patience} 天）`}</p>
                <div className="mt-1.5 flex items-center gap-2 text-xs">
                  <span className="text-[var(--dim)]">信任</span>
                  <Bar value={detail.trust} color="var(--sage)" />
                  <span>{detail.trust}</span>
                </div>
                {detail.wingman > 0 && <p className="mt-1 text-xs font-bold text-[var(--sage)]">🍻 僚机加成：下次介绍成功率 +{detail.wingman}%</p>}
                {detail.failDim && <p className="mt-1 text-xs text-[var(--accent)]">上次栽在「{detail.failDim}」上，心里有阴影</p>}
                <p className="mt-1 text-xs text-[var(--dim)]">
                  {[growthBadge(detail), detail.source ? `🏘️ ${detail.source}` : null, `互动 ${detail.interactions} 次`].filter(Boolean).join(" · ")}
                </p>
                {detail.growthNote && <p className="mt-1 text-xs leading-snug text-[var(--sage)]">🌿 {detail.growthNote}</p>}
              </div>
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
              <InfoCell label="年收入" value={detail.revealed.income ? `${detail.income} 万` : "？？？"} />
              <InfoCell label="身高" value={detail.revealed.height ? `${detail.height} cm` : "？？？"} />
              <InfoCell label="爱好" value={detail.revealed.hobbies ? detail.hobbies.join("、") : "？？？"} />
              <InfoCell
                label="择偶要求"
                value={detail.revealed.wants ? `${detail.wants.ageMin}–${detail.wants.ageMax}岁 · 收入${detail.wants.incomeMin}万+${detail.gender === "f" ? ` · ${detail.wants.heightMin}cm+` : ""}` : "？？？"}
              />
            </dl>
            <div className="mt-2 rounded-2xl bg-[var(--surface-2)] px-3 py-2.5 text-sm">
              {detail.revealed.secret ? (
                <span>{detail.secretKind === "mine" ? "⚠️ 雷区" : "💌 真心话"}：{detail.name}{detail.secret}。</span>
              ) : (
                <span className="text-[var(--dim)]">💭 心里藏着话，聊熟了才肯说…</span>
              )}
            </div>
            <section aria-label={`${detail.name}的小传`} className="mt-3 rounded-2xl border border-[var(--gold)]/60 px-3 py-2.5">
              <p className="text-sm font-bold">
                📖 三章小传
                <span className="ml-1.5 text-xs font-normal text-[var(--dim)]">
                  {detail.storyUnlocked >= 3 ? `「${detail.story.title}」已挖完` : `已挖 ${detail.storyUnlocked}/3 章`}
                </span>
              </p>
              <div className="mt-2 flex flex-col gap-2">
                {STORY_CHAPTERS.map((chapter, i) => {
                  const texts = [detail.story.origin, detail.story.knot, detail.story.wish];
                  const unlocked = i < detail.storyUnlocked;
                  return (
                    <div key={chapter} className={`rounded-xl px-2.5 py-2 text-[13px] leading-snug ${unlocked ? "bg-[var(--surface-2)]" : "bg-black/[0.03] text-[var(--dim)] dark:bg-white/[0.04]"}`}>
                      <span className="font-bold">{["一", "二", "三"][i]} · {chapter}</span>
                      {unlocked ? (
                        <span className="block">{texts[i]}</span>
                      ) : (
                        <span className="block">
                          {i === 0 && `还没聊到${detail.gender === "f" ? "她" : "他"}的来历。花 1 个时段深挖。`}
                          {i === 1 && `心结藏得深，信任到 58 才能挖（现在 ${detail.trust}）。挖开能解释雷区，配对时心结维度会被接住或戳中。`}
                          {i === 2 && "愿望藏得最深：信任到 72，或介绍过一次、陪过心结事件后能挖。挖开后去对的场子约会成功率 +5。"}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
              {detail.storyUnlocked < 3 && (
                <button
                  type="button"
                  disabled={busy || state.slots <= 0}
                  onClick={() => act(() => api.digStory({ clientId: detail.id }))}
                  className="mt-2.5 w-full rounded-full bg-[var(--gold)] py-2.5 text-sm font-black text-white shadow-sm disabled:opacity-45"
                >
                  📖 深挖「{STORY_CHAPTERS[detail.storyUnlocked]}」（1 时段）
                </button>
              )}
              {state.slots <= 0 && detail.storyUnlocked < 3 && (
                <p className="mt-1 text-center text-xs text-[var(--accent)]">时段用完啦，推进一天再挖</p>
              )}
            </section>
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                disabled={busy || state.slots <= 0}
                onClick={() => act(() => api.talkClient({ clientId: detail.id }))}
                className="flex-1 rounded-full bg-[var(--sage)] py-2.5 text-sm font-bold text-white disabled:opacity-45"
              >
                💬 聊天打听（1 时段）
              </button>
              <button
                type="button"
                onClick={() => { toggleSelect(detail.id); setDetailId(null); setTab("shop"); }}
                className={`flex-1 rounded-full py-2.5 text-sm font-bold ${selected.includes(detail.id) ? "bg-[var(--surface-2)]" : "bg-[var(--accent)] text-white"}`}
              >
                {selected.includes(detail.id) ? "取消选中" : "❤️ 选中牵线"}
              </button>
              <button type="button" onClick={() => setDetailId(null)} className="rounded-full bg-[var(--surface-2)] px-4 py-2.5 text-sm" aria-label="关闭档案">
                关闭
              </button>
            </div>
          </div>
        </div>
      )}

      {/* result演出 */}
      {resultModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label={resultModal.title}>
          <div className="modal-in relative w-full max-w-[400px] overflow-hidden rounded-3xl bg-[var(--surface)] p-5 shadow-2xl">
            {(resultModal.kind === "match" || resultModal.kind === "buddy") && (
              <div className="pointer-events-none absolute inset-x-0 top-6 flex justify-center gap-3 text-xl" aria-hidden="true">
                {["❤️", "💕", "✨", "❤️", "💖"].map((h, i) => (
                  <span key={i} className="heart-float" style={{ animationDelay: `${i * 0.18}s` }}>{h}</span>
                ))}
              </div>
            )}
            {resultModal.coinsDelta > 0 && (
              <div className="pointer-events-none absolute inset-x-0 top-16 flex justify-center gap-2 text-lg" aria-hidden="true">
                {["🪙", "🪙", "🪙"].map((c, i) => (
                  <span key={i} className="coin-pop" style={{ animationDelay: `${0.25 + i * 0.15}s` }}>{c}</span>
                ))}
              </div>
            )}
            {(resultModal.aPortrait || resultModal.bPortrait) && (
              <div className="mt-2 flex items-end justify-center gap-1">
                {resultModal.aPortrait && (
                  <figure className="date-left text-center">
                    <img src={portraitSrc(resultModal.aPortrait)} alt={resultModal.aName ?? ""} className="h-32 w-28 rounded-2xl bg-[var(--surface-2)] object-cover object-top" />
                    <figcaption className="mt-1 text-xs font-bold">{resultModal.aName}</figcaption>
                  </figure>
                )}
                <span className="pb-10 text-2xl" aria-hidden="true">
                  {resultModal.tone === "good" ? "❤️" : resultModal.tone === "bad" ? "💔" : "🧵"}
                </span>
                {resultModal.bPortrait && (
                  <figure className="date-right text-center">
                    <img src={portraitSrc(resultModal.bPortrait)} alt={resultModal.bName ?? ""} className="h-32 w-28 rounded-2xl bg-[var(--surface-2)] object-cover object-top" />
                    <figcaption className="mt-1 text-xs font-bold">{resultModal.bName}</figcaption>
                  </figure>
                )}
              </div>
            )}
            <h2 className="font-sign mt-3 text-center text-xl font-bold">{resultModal.title}</h2>
            <p className="mt-2 text-center text-sm leading-relaxed text-[var(--dim)]">{resultModal.body}</p>
            <button
              type="button"
              onClick={() => setResultModal(null)}
              className="mt-4 w-full rounded-full bg-[var(--accent)] py-2.5 text-sm font-bold text-white shadow-sm"
            >
              {resultModal.tone === "good" ? "太好啦" : "知道了"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function InfoCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-[var(--surface-2)] px-3 py-2">
      <dt className="text-[11px] text-[var(--dim)]">{label}</dt>
      <dd className="mt-0.5 font-bold">{value}</dd>
    </div>
  );
}

function ClientCard({
  client, selected, busy, slots, onSelect, onDetail, onTalk,
}: {
  client: Client;
  selected: boolean;
  busy: boolean;
  slots: number;
  onSelect: () => void;
  onDetail: () => void;
  onTalk: () => void;
}) {
  const known = Object.values(client.revealed).filter(Boolean).length;
  return (
    <article
      className={`overflow-hidden rounded-2xl border bg-[var(--surface)] shadow-sm transition ${
        selected ? "border-[var(--accent)] ring-2 ring-[var(--accent)]" : "border-[var(--border)]"
      }`}
    >
      <button type="button" onClick={onSelect} aria-pressed={selected} aria-label={`${selected ? "取消选中" : "选中"} ${client.name}`} className="relative block w-full" style={{ minHeight: 0 }}>
        <img src={portraitSrc(client.portrait)} alt={client.name} className="h-28 w-full bg-[var(--surface-2)] object-cover object-top" />
        {client.vip && <span className="absolute left-1.5 top-1.5 rounded-full bg-[var(--gold)] px-1.5 py-px text-[10px] font-bold text-white shadow">👑 VIP</span>}
        {selected && <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--accent)] text-xs text-white shadow" aria-hidden="true">❤</span>}
        {client.patience <= 2 && <span className="absolute bottom-1.5 left-1.5 rounded-full bg-[var(--accent)] px-1.5 py-px text-[10px] font-bold text-white">⏳ 快走啦</span>}
      </button>
      <div className="p-2.5">
        <p className="truncate text-sm font-bold">
          {client.name}
          <span className="ml-1 text-xs font-normal text-[var(--dim)]">{client.gender === "f" ? "♀" : "♂"}{client.age}岁</span>
        </p>
        <p className="truncate text-xs text-[var(--dim)]">{client.job} · {client.personality}</p>
        <p className="mt-1 truncate text-xs">
          {client.revealed.income ? `🪙${client.income}万` : "🪙？？？"}
          {" · "}
          {client.revealed.height ? `${client.height}cm` : "身高？"}
          {" · "}
          {client.revealed.hobbies ? client.hobbies[0] : "爱好？"}
        </p>
        <p className="mt-1 text-[11px] text-[var(--dim)]" aria-label={`小传已挖 ${client.storyUnlocked} 章`}>
          📖 小传 {"●".repeat(client.storyUnlocked)}{"○".repeat(3 - client.storyUnlocked)}
          {client.storyUnlocked >= 3 ? `「${client.story.title}」` : client.storyUnlocked >= 2 ? " · 心结已明" : ""}
        </p>
        {(growthBadge(client) || client.source) && (
          <p className="mt-0.5 truncate text-[11px] font-bold text-[var(--sage)]">
            {[growthBadge(client), client.source ? `🏘️ ${client.source}` : null].filter(Boolean).join(" · ")}
          </p>
        )}
        <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[var(--dim)]">
          <span>耐心{client.patience}天</span>
          <Bar value={client.trust} color="var(--sage)" />
          <span>信任{client.trust}</span>
        </div>
        <div className="mt-2 flex gap-1.5">
          <button
            type="button"
            disabled={busy || slots <= 0}
            onClick={onTalk}
            aria-label={`和${client.name}聊天打听，花1个时段`}
            className="flex-1 rounded-full bg-[var(--sage)] py-1.5 text-xs font-bold text-white disabled:opacity-45"
          >
            💬 打听{known < 5 ? ` ${known}/5` : " ✓"}·1时段
          </button>
          <button
            type="button"
            onClick={onDetail}
            aria-label={`看${client.name}的档案`}
            className="rounded-full bg-[var(--surface-2)] px-3 py-1.5 text-xs"
          >
            档案
          </button>
        </div>
      </div>
    </article>
  );
}

function PairDetail({
  state, pair, venue, setVenue, busy, onIntroduce, onClear,
}: {
  state: GameState;
  pair: PairInfo;
  venue: string;
  setVenue: (v: string) => void;
  busy: boolean;
  onIntroduce: () => void;
  onClear: () => void;
}) {
  const a = state.clients.find((c) => c.id === pair.aId);
  const b = state.clients.find((c) => c.id === pair.bId);
  if (!a || !b) return null;
  const venueInfo = VENUES.find((v) => v.id === venue) ?? VENUES[0]!;
  const hideScore = pair.sameSex && !state.buddyDiscovered;
  const fortuneBonus = state.fortune?.kind === "thread" ? 8 : 0;
  const wishBonus = Math.min(pair.wishVenues.filter((w) => w.venueId === venue).length * 5, 10);
  const neighborBonus = neighborLevel(state, "florist") * 2 + (venue === "cafe" ? neighborLevel(state, "cafe") * 3 : 0);
  const rate = Math.max(3, Math.min(98, pair.successRate + venueInfo.bonus + fortuneBonus + wishBonus + neighborBonus));
  const comboNext = state.combo >= 1 ? Math.min(state.combo * 20, 100) : 0;
  const verdict = pair.sameSex
    ? pair.compat >= 70 ? "义气冲天，能结拜！" : "聊得来，火候未到"
    : pair.compat >= 85 ? "天作之合！" : pair.compat >= 70 ? "很有戏" : pair.compat >= 55 ? "可以试试" : pair.compat >= 42 ? "有点勉强" : "大概率尬聊";
  return (
    <div>
      <div className="flex items-center justify-center gap-2">
        <figure className="text-center">
          <img src={portraitSrc(a.portrait)} alt={a.name} className="h-20 w-[72px] rounded-2xl bg-[var(--surface-2)] object-cover object-top" />
          <figcaption className="mt-0.5 text-xs font-bold">{a.name}</figcaption>
        </figure>
        <div className="text-center">
          <p className="text-2xl font-black leading-none text-[var(--accent)]">{hideScore ? "？？？" : pair.compat}</p>
          <p className="mt-1 text-[11px] text-[var(--dim)]">{pair.sameSex ? (hideScore ? "某种契合" : "义气契合") : "契合度"}</p>
          <p className="text-xs font-bold">{hideScore ? "试试看？" : verdict}</p>
        </div>
        <figure className="text-center">
          <img src={portraitSrc(b.portrait)} alt={b.name} className="h-20 w-[72px] rounded-2xl bg-[var(--surface-2)] object-cover object-top" />
          <figcaption className="mt-0.5 text-xs font-bold">{b.name}</figcaption>
        </figure>
      </div>

      <div className="mt-3 flex flex-col gap-1.5">
        {pair.dims.map((d) => (
          <div key={d.label} className="flex items-center gap-2 text-xs">
            <span className="w-8 shrink-0 text-[var(--dim)]">{d.label}</span>
            <Bar value={hideScore ? 50 : d.score} color={dimColor(d.score)} />
            <span className="w-7 shrink-0 text-right font-bold">{hideScore ? "？" : d.score}</span>
          </div>
        ))}
      </div>

      {pair.reasons.length > 0 && (
        <ul className="mt-2.5 flex flex-col gap-1 text-[13px] leading-snug">
          {pair.reasons.map((r, i) => (
            <li key={i} className={r.good ? "text-[var(--sage)]" : "text-[var(--accent)]"}>
              {r.good ? "＋" : "－"} {r.text}
            </li>
          ))}
        </ul>
      )}

      {!pair.sameSex && (
        <div className="mt-3">
          <p className="text-xs font-bold text-[var(--dim)]">约会场子</p>
          <div className="mt-1.5 grid grid-cols-4 gap-1.5" role="group" aria-label="选择约会场子">
            {VENUES.map((v) => (
              <button
                key={v.id}
                type="button"
                aria-pressed={venue === v.id}
                aria-label={`${v.name}，${v.cost ? `花${v.cost}金币` : "免费"}，${v.hint}`}
                onClick={() => setVenue(v.id)}
                className={`rounded-xl px-1 py-1.5 text-center text-xs transition ${
                  venue === v.id ? "bg-[var(--accent)] font-bold text-white shadow" : "bg-[var(--surface-2)]"
                }`}
              >
                {v.name}
                <span className="block text-[10px] opacity-80">{v.cost ? `🪙${v.cost}` : "免费"}</span>
              </button>
            ))}
          </div>
          <p className="mt-1 text-center text-[11px] text-[var(--dim)]">
            {venueInfo.hint}
            {venue === "cafe" && neighborLevel(state, "cafe") > 0 ? ` · ☕ 咖啡馆联名 +${neighborLevel(state, "cafe") * 3}%` : ""}
            {neighborLevel(state, "florist") > 0 ? ` · 💐 联名花束 +${neighborLevel(state, "florist") * 2}%` : ""}
          </p>
          {pair.wishVenues.length > 0 && (
            <p className="mt-1 text-center text-[11px] font-bold text-[var(--gold)]">
              📖 {pair.wishVenues.map((w) => `${w.name}的愿望在「${w.venueName}」`).join("；")}
              {wishBonus ? ` · 愿望成真 +${wishBonus}%` : ""}
            </p>
          )}
        </div>
      )}

      <button
        type="button"
        disabled={busy || state.slots <= 0 || state.coins < venueInfo.cost}
        onClick={onIntroduce}
        className="mt-3 w-full rounded-full bg-[var(--accent)] py-3 text-[15px] font-black text-white shadow-md transition active:scale-[0.98] disabled:opacity-45"
      >
        {pair.sameSex
          ? hideScore
            ? "🧵 介绍认识（1 时段）"
            : `🍻 介绍结拜（1 时段 · 义气 ${pair.compat}${pair.compat >= 70 ? "，能成！" : "，需≥70"}）`
          : `❤️ 安排介绍（1 时段 · 成功率 ${rate}%${fortuneBonus ? " 含红线签+8" : ""}${wishBonus ? ` 含愿望+${wishBonus}` : ""}${neighborBonus ? ` 含邻居联名+${neighborBonus}` : ""} · 成了赚 🪙${pair.fee}${state.fortune?.kind === "wealth" ? "+财运签25%" : ""}${neighborLevel(state, "florist") > 0 ? `+花店分成${neighborLevel(state, "florist") * 15}` : ""}${comboNext ? `+连击${comboNext}` : ""}）`}
      </button>
      {state.slots <= 0 && <p className="mt-1.5 text-center text-xs text-[var(--accent)]">时段用完啦，先推进一天</p>}
      {state.coins < venueInfo.cost && <p className="mt-1.5 text-center text-xs text-[var(--accent)]">金币不够订{venueInfo.name}，换个免费场子</p>}
      <button type="button" onClick={onClear} className="mt-1.5 w-full py-1 text-xs text-[var(--dim)]">
        清空选择
      </button>
    </div>
  );
}
