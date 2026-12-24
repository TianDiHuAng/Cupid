// Anime portrait cutouts (flat cel-shaded, clearly drawn — never
// photorealistic), shared art direction with the full version.
// Same face in the shop scene, client cards, pairing panel and archives.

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
import { f13 } from "./portraits-data";
import { f14 } from "./portraits-data";
import { f15 } from "./portraits-data";
import { f16 } from "./portraits-data";
import { f17 } from "./portraits-data";
import { f18 } from "./portraits-data";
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

export const PORTRAITS: Record<string, string> = {
  f01, f02, f03, f04, f05, f06, f07, f08, f09, f10, f11, f12, f13, f14, f15, f16, f17, f18, m01, m02, m03, m04, m05, m06, m07, m08, m09, m10, m11, m12, m13, m14, m15, m16, m17, m18, mf01, mf02, mf03, mf04, mm01, mm02, mm03, mm04,
};

export function portraitSrc(key: string): string {
  return PORTRAITS[key] ?? (PORTRAITS.f01 as string);
}
