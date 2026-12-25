import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { widgetId } from "./spaceTarget";
import { Glance, WidgetFrame } from "./widget-kit";
import { LEVELS, slotsPerDay, type Envelope } from "./types";

export function Widget() {
  const query = useQuery({
    queryKey: ["game"],
    queryFn: async () => (await api.getState({})) as unknown as Envelope,
  });
  const data = query.data;
  const state = data?.state;
  const level = state ? (LEVELS[state.level] ?? LEVELS[0]!) : null;
  return (
    <WidgetFrame>
      <div data-widget={widgetId ?? "default"} style={{ display: "contents" }}>
        {state && level ? (
          <Glance
            label={`❤ ${level.name}`}
            value={`🪙 ${state.coins}`}
            caption={
              data && data.todo > 0
                ? `待办 ${data.todo} 件 · 口碑 ${state.reputation}`
                : state.goal
                  ? `🎯 ${state.goal.label}`
                  : `口碑 ${state.reputation} · 客户 ${state.clients.length} 位`
            }
            rows={[
              { id: "clients", title: "店里客户", detail: `${state.clients.length} 位` },
              { id: "couples", title: "牵成情侣", detail: `${state.stats.matched} 对` },
              { id: "slots", title: "今日时段", detail: `${state.slots}/${slotsPerDay(state)}` },
            ]}
          />
        ) : (
          <Glance label="婚恋介绍所" value="–" caption="正在开店门…" />
        )}
      </div>
    </WidgetFrame>
  );
}
