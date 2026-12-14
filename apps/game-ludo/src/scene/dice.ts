import { Quaternion, Vector3 } from "three";

/** Pháp tuyến của mặt có n chấm (mặt đối nhau cộng bằng 7). Khớp thứ tự vật liệu BoxGeometry: +x,-x,+y,-y,+z,-z. */
export const FACE_VALUES = [3, 4, 1, 6, 2, 5] as const;
const NORMALS = [
  new Vector3(1, 0, 0),
  new Vector3(-1, 0, 0),
  new Vector3(0, 1, 0),
  new Vector3(0, -1, 0),
  new Vector3(0, 0, 1),
  new Vector3(0, 0, -1),
];

/** Góc quay cuối để mặt n hướng lên (+y); yaw là góc xoay thêm quanh trục đứng cho tự nhiên. */
export function dieOrientation(n: number, yaw = 0): Quaternion {
  const normal = NORMALS[FACE_VALUES.indexOf(n as (typeof FACE_VALUES)[number])];
  const q = new Quaternion().setFromUnitVectors(normal, new Vector3(0, 1, 0));
  return new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw).multiply(q);
}
