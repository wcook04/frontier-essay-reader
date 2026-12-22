// The picture checked against the bundle the page reads. Run it after `frontier-reader build web/public/data`;
// without that bundle there is nothing to check and the file is skipped.

import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { loadEdition, loadManifest, object, type Comparison, type Edition } from "../api";
import { fan, KINDS, kindOf, lead, nearest, ordered, parted, reaches, sheet, strip, type Row, type Sheet } from "./geometry";
import { PICTURE } from "../words";

const DATA = new URL("../../public/data/", import.meta.url);
const SIDES = ["amodei", "openai"] as const;

describe.skipIf(!existsSync(new URL("manifest.json", DATA)))("the picture of the two essays", () => {
  let essays: Record<"amodei" | "openai", Edition>;
  let points: Comparison[];
  let rows: Row[];
  let drawn: Sheet;

  beforeAll(async () => {
    vi.stubGlobal("fetch", async (url: string | URL | Request) => new Response(readFileSync(fileURLToPath(new URL(String(url).replace(/^.*?data\//, ""), DATA)))));
    const manifest = await loadManifest();
    essays = { amodei: await loadEdition(manifest, "amodei"), openai: await loadEdition(manifest, "openai") };
    points = ordered((await object<{ rows: Comparison[] }>(manifest.comparison)).rows, essays.amodei, essays.openai);
    rows = points.map((point, i) => ({ id: point.id, y: 40 + i * 34, amodei: 250 + (i % 4) * 30, openai: 1190 - (i % 3) * 30 }));
    drawn = sheet({ width: 1392, top: 20, bottom: 700, rows, points, strips: { amodei: strip(essays.amodei), openai: strip(essays.openai) } });
  });

  it("draws every sentence once, in the order of the text, at one scale for both essays", () => {
    const middle = (side: "amodei" | "openai") => (drawn.lines[side][0].y + drawn.lines[side].at(-1)!.y) / 2;
    expect(middle("openai")).toBeCloseTo(middle("amodei"), 6);
    for (const side of SIDES) {
      const lines = drawn.lines[side];
      const said = [...essays[side].sections.flatMap((section) => section.blocks), ...essays[side].footnotes].flatMap((block) => block.sentence_ids);
      expect(lines.map((line) => line.sid)).toEqual(said);
      for (let i = 0; i < lines.length; i++) {
        const mark = essays[side].marks.get(lines[i].sid)!;
        expect(lines[i].w).toBeCloseTo((mark.end - mark.start) * drawn.perChar, 6);
        if (i) expect(lines[i].y - lines[i - 1].y).toBeGreaterThanOrEqual(drawn.pitch - 1e-6);
      }
      const same = lines.findIndex((line, i) => i > 0 && essays[side].marks.get(line.sid)!.block === essays[side].marks.get(lines[i - 1].sid)!.block);
      expect(lines[same].y - lines[same - 1].y).toBeCloseTo(drawn.pitch, 6);
    }
  });

  it("starts each thread at a sentence the comparison lists and ends it at that point's answer", () => {
    points.forEach((point, i) => {
      for (const side of SIDES) {
        const d = drawn.threads.get(point.id)![side];
        if (!reaches(point.stance)[side]) {
          expect(d).toBeNull();
          continue;
        }
        const [, x, y] = d!.match(/^M(\S+) ([^C]+)C/)!.map(Number);
        expect(y).toBeCloseTo(drawn.at[side].get(lead(point)[side]!)!, 0);
        expect(x).toBeCloseTo(drawn.edge[side] + (side === "amodei" ? 5 : -5), 0);
        const [level, end] = d!.match(/ (\S+)H(\S+)$/)!.slice(1).map(Number);
        expect(level).toBeCloseTo(rows[i].y, 0);
        expect(Math.abs(end - rows[i][side])).toBeCloseTo(8, 0);
        expect(fan(drawn, side, point.sides[side], rows[i], 200).map((line) => line.sid)).toEqual(point.sides[side]);
      }
    });
  });

  it("parts the threads that leave neighbouring sentences, in the order of the sentences and inside the essay", () => {
    for (const side of SIDES) {
      const [top, bottom] = [drawn.lines[side][0].y, drawn.lines[side].at(-1)!.y];
      const leaving = points.flatMap((point) => {
        const d = drawn.threads.get(point.id)![side];
        // The first curve ends where the thread has parted from its neighbours.
        return d ? [{ at: drawn.at[side].get(lead(point)[side]!)!, y: Number(d.match(/^M\S+ \S+C\S+ \S+ \S+ \S+ \S+ ([\d.]+)C/)![1]) }] : [];
      }).sort((a, b) => a.y - b.y);
      const room = Math.min(9, (bottom - top) / (leaving.length - 1));
      leaving.forEach(({ at, y }, i) => {
        expect(y).toBeGreaterThanOrEqual(top - 0.1);
        expect(y).toBeLessThanOrEqual(bottom + 0.1);
        if (!i) return;
        expect(y - leaving[i - 1].y).toBeGreaterThanOrEqual(room - 0.2);
        expect(at).toBeGreaterThanOrEqual(leaving[i - 1].at);
      });
    }
    expect(parted([10, 50, 90], 0, 100)).toEqual([10, 50, 90]);
    expect(parted([10, 10, 10], 0, 100, 5)).toEqual([5, 10, 15]);
    expect(parted([98, 99], 0, 100, 10)).toEqual([90, 100]);
  });

  it("keeps the groups together, each in the order of Amodei's essay", () => {
    const groups = points.map((point) => KINDS.indexOf(kindOf(point.stance)));
    expect(groups).toEqual([...groups].sort((a, b) => a - b));
    for (let i = 1; i < points.length; i++)
      if (groups[i] === groups[i - 1] && reaches(points[i].stance).amodei)
        expect(essays.amodei.position.get(lead(points[i]).amodei!)!).toBeGreaterThanOrEqual(essays.amodei.position.get(lead(points[i - 1]).amodei!)!);
  });

  it("finds the sentence nearest to the pointer", () => {
    const lines = drawn.lines.openai;
    expect(nearest(lines, lines[4].y + drawn.pitch * 0.4).sid).toBe(lines[4].sid);
    expect(nearest(lines, -50).sid).toBe(lines[0].sid);
    expect(nearest(lines, 5000).sid).toBe(lines[lines.length - 1].sid);
  });

  it("describes the link preview with the counts the data has", () => {
    const page = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
    const alt = page.match(/og:image:alt" content="([^"]*)"/)![1];
    for (const side of SIDES) expect(alt).toContain(` ${essays[side].order.length}`);
    for (const kind of KINDS) {
      const words = PICTURE.group[kind](points.filter((point) => kindOf(point.stance) === kind).length).replace(/ questions$/, "");
      expect(alt.toLowerCase()).toContain(words.toLowerCase());
    }
    expect(page).toContain(`the same ${points.length} questions`);
  });
});
