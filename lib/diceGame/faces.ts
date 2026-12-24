/** Outward normal of each face of a resting die, value 1 to 6. */
export const FACE_NORMALS: [number, number, number][] = [
  [0, 0, 1],
  [0, 1, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, -1, 0],
  [0, 0, -1],
];

/** Value facing up (+z) for a body-to-world matrix, and how squarely (1 = flat). */
export const topFace = (m: number[][]) => {
  let value = 1;
  let up = -2;
  FACE_NORMALS.forEach(([x, y, z], i) => {
    const along = m[2][0] * x + m[2][1] * y + m[2][2] * z;
    if (along > up) {
      up = along;
      value = i + 1;
    }
  });
  return { value, up };
};
