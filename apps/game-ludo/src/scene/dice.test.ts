import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { dieOrientation, FACE_VALUES } from "./dice";

describe("xúc xắc 3D", () => {
  it("mọi giá trị 1..6 đưa đúng mặt đó lên trên", () => {
    const normalOf: Record<number, Vector3> = {};
    [
      new Vector3(1, 0, 0),
      new Vector3(-1, 0, 0),
      new Vector3(0, 1, 0),
      new Vector3(0, -1, 0),
      new Vector3(0, 0, 1),
      new Vector3(0, 0, -1),
    ].forEach((v, i) => (normalOf[FACE_VALUES[i]] = v));
    for (let n = 1; n <= 6; n++) {
      for (const yaw of [0, 1.3]) {
        const up = normalOf[n].clone().applyQuaternion(dieOrientation(n, yaw));
        expect(up.distanceTo(new Vector3(0, 1, 0))).toBeLessThan(1e-6);
      }
    }
    for (let i = 0; i < 6; i += 2) expect(FACE_VALUES[i] + FACE_VALUES[i + 1]).toBe(7);
  });
});
