export interface Landmark { x: number; y: number; z: number; visibility: number }
export interface Pose { lm: Landmark[]; world: Landmark[]; at: number }
export type WorkerMessage =
  | { type: 'ready' }
  | { type: 'result'; lm: Landmark[] | null; world: Landmark[] | null; ms: number }
  | { type: 'error'; message: string };
export type Slot = 'trousers' | 'shirt' | 'tie' | 'vest' | 'jacket' | 'cuffs';
export type Outfit = Partial<Record<Slot, string>>;
export interface Calibration { scale: number; x: number; y: number; z: number; lock: number | null }
export interface PieceState { t: number; target: 0 | 1; home: { x: number; y: number } }
export type Quality = 'Low-End' | 'Balanced' | 'High';
