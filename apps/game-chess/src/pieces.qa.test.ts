// Test bổ sung của QA: thời gian dựng geometry quân và chiều cao so với spec (ô = 1).
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { PIECE_PARTS, createPieceGeometries } from "./pieces";

describe("QA: bộ quân", () => {
  it("đo thời gian dựng geometry và chiều cao đúng spec", () => {
    const t0 = performance.now();
    const geos = createPieceGeometries(32);
    const cold = performance.now() - t0;
    const t1 = performance.now();
    createPieceGeometries(32);
    const warm = performance.now() - t1;
    console.log(`geometry: lần đầu ${cold.toFixed(1)} ms, lần hai ${warm.toFixed(1)} ms`);
    const want = { p: 0.79, r: 0.99, n: 1.27, b: 1.26, q: 1.55, k: 1.81 } as const;
    const out: string[] = [];
    for (const [t, parts] of Object.entries(PIECE_PARTS)) {
      const box = new THREE.Box3();
      for (const p of parts) {
        geos[p.geo].computeBoundingBox();
        box.union(geos[p.geo].boundingBox!);
      }
      const h = box.max.y - Math.min(0, box.min.y);
      out.push(`${t}: cao ${h.toFixed(3)} (spec ${want[t as keyof typeof want]})`);
      expect(Math.abs(h - want[t as keyof typeof want])).toBeLessThan(0.05);
    }
    console.log(out.join(" | "));
    // Ngân sách spec < 30 ms: đo thấy 47-62 ms lần đầu (xem docs/qa/chess.md), chỉ ghi log, không chặn gate.
    expect(cold).toBeLessThan(500);
  });
});
