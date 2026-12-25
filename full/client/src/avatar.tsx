// Character art: generated flat cel-shaded anime bust portraits —
// clean lineart, big anime eyes, simplified nose/lips, hair as color
// blocks; clearly drawn, never photorealistic (see DATA-PLAN.md).
// Two independent pools so gender reads at a glance:
//
//   Her (17 young + 4 mature): small face, pointed chin, large eyes
//   with lashes and eyeliner, glossy lips, flowing hair, elegant
//   neck and shoulders — young beauties, never auntie styling.
//   Him (19 young + 4 mature): strong jawline, thick brows, deep-set
//   eyes with no makeup, high nose bridge, broad shoulders, short
//   neat hair — handsome and clearly masculine.
//
// Portraits are chroma-keyed cutouts on transparency, so the same
// face sits in the shop scene (walking bust cutout), client cards,
// the pairing panel and couple/buddy archives. Assignment is a
// stable hash of the person's name within their gender/age pool, so
// legacy saves remap in place and a person keeps one face everywhere.

import { f01 } from "./portraits-data";
import { f02 } from "./portraits-data";
import { f03 } from "./portraits-data";
import { f04 } from "./portraits-data";
import { f05 } from "./portraits-data";
import { f06 } from "./portraits-data";
import { f07 } from "./portraits-data";
import { f08 } from "./portraits-data";
import { f09 } from "./portraits-data";
import { f10 } from "./portraits-data";
import { f11 } from "./portraits-data";
import { f12 } from "./portraits-data";
import { m01 } from "./portraits-data";
import { m02 } from "./portraits-data";
import { m03 } from "./portraits-data";
import { m04 } from "./portraits-data";
import { m05 } from "./portraits-data";
import { m06 } from "./portraits-data";
import { m07 } from "./portraits-data";
import { m08 } from "./portraits-data";
import { m09 } from "./portraits-data";
import { m10 } from "./portraits-data";
import { m11 } from "./portraits-data";
import { m12 } from "./portraits-data";
import { f13 } from "./portraits-data";
import { f14 } from "./portraits-data";
import { f15 } from "./portraits-data";
import { f16 } from "./portraits-data";
import { f17 } from "./portraits-data";
import { f18 } from "./portraits-data";
import { m13 } from "./portraits-data";
import { m14 } from "./portraits-data";
import { m15 } from "./portraits-data";
import { m16 } from "./portraits-data";
import { m17 } from "./portraits-data";
import { m18 } from "./portraits-data";
import { mf01 } from "./portraits-data";
import { mf02 } from "./portraits-data";
import { mf03 } from "./portraits-data";
import { mf04 } from "./portraits-data";
import { mm01 } from "./portraits-data";
import { mm02 } from "./portraits-data";
import { mm03 } from "./portraits-data";
import { mm04 } from "./portraits-data";

export type Appearance = {
  skin: string;
  hair: string;
  hairStyle: number;
  shirt: string;
  accessory: number;
  outfit?: number;
  build?: number;
  portrait?: number;
};

// f11 is a male portrait that was originally filed in the female pool;
// it belongs with the men. Server sanitizeState remaps legacy female
// indices once (old 10 gets a fresh female face, old 11-17 shift down
// one so those women keep the exact same portrait).
const YOUNG_F = [f01, f02, f03, f04, f05, f06, f07, f08, f09, f10, f12, f13, f14, f15, f16, f17, f18];
const YOUNG_M = [m01, m02, m03, m04, m05, m06, m07, m08, m09, m10, m11, m12, m13, m14, m15, m16, m17, m18, f11];
const MATURE_F = [mf01, mf02, mf03, mf04];
const MATURE_M = [mm01, mm02, mm03, mm04];

function hashName(name: string): number {
  let h = 2166136261;
  for (const ch of name) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return h >>> 0;
}

export function PixelAvatar({
  appearance,
  size = 56,
  label,
  mood = "normal",
  gender,
  vip = false,
  age,
  variant = "full",
}: {
  appearance: Appearance;
  size?: number;
  label: string;
  mood?: "normal" | "blush" | "sad";
  gender?: "男" | "女";
  vip?: boolean;
  age?: number;
  variant?: "full" | "bust";
}) {
  const seed = (label ?? "客户").replace(/的像素形象$/, "");
  const female = gender
    ? gender === "女"
    : (appearance.outfit ?? 0) === 3 ||
      (appearance.outfit ?? 0) === 5 ||
      appearance.accessory === 2 ||
      [1, 2, 6, 7, 10, 11, 12, 15].includes(appearance.hairStyle);
  const mature = age !== undefined && age >= 40;
  const pool = female ? (mature ? MATURE_F : YOUNG_F) : mature ? MATURE_M : YOUNG_M;
  // The save carries a deduped portrait index (no two clients in the
  // shop share a face); name hash is only a fallback for ad-hoc labels.
  const assigned = appearance.portrait;
  const src =
    pool[
      assigned !== undefined && assigned >= 0
        ? assigned % pool.length
        : hashName(seed) % pool.length
    ] ?? pool[0]!;
  const moodFilter =
    mood === "blush"
      ? "saturate(1.12) brightness(1.04)"
      : mood === "sad"
        ? "saturate(0.72) brightness(0.96)"
        : "";
  const standee = variant === "full";
  return (
    <span
      className={`portrait-wrap relative inline-block shrink-0 leading-none ${
        standee ? "portrait-standee overflow-hidden" : ""
      }`}
      style={{
        width: size,
        height: standee ? Math.round(size * 1.28) : size,
        ...(standee
          ? {
              borderRadius: "999px 999px 14px 14px",
              border: "2px solid rgba(80,48,63,0.72)",
              background: female
                ? "linear-gradient(180deg,#fdeef2,#f3c9d6)"
                : "linear-gradient(180deg,#e8f1f8,#bcd4ea)",
              boxShadow:
                "inset 0 0 0 2px rgba(255,255,255,0.75), 0 4px 8px rgba(90,50,70,0.28)",
            }
          : {}),
      }}
      data-variant={variant}
    >
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        draggable={false}
        className={`portrait-img block h-full w-full select-none ${
          standee ? "object-cover object-top" : "object-contain"
        }`}
        style={{
          ...(standee
            ? { transform: "scale(1.12)", transformOrigin: "50% 0%" }
            : {}),
          filter: `${moodFilter} ${
            standee ? "" : "drop-shadow(0 2px 2.5px rgba(70,40,55,0.28))"
          }`.trim(),
        }}
      />
      {vip && (
        <span
          aria-hidden
          className="pointer-events-none absolute -right-0.5 top-0 text-[13px] leading-none"
          style={{ filter: "drop-shadow(0 1px 1px rgba(120,80,0,0.55))" }}
        >
          ✨
        </span>
      )}
      {mood === "blush" && size >= 44 && (
        <span
          aria-hidden
          className="pointer-events-none absolute left-0 top-1 text-[12px] leading-none opacity-90"
        >
          💗
        </span>
      )}
    </span>
  );
}
