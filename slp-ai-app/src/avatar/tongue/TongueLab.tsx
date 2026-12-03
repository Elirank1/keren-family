import { MouthCutaway, type AirKind } from './MouthCutaway';
import type { PoseId } from './geometry';

// Dev-only gallery of every pose, used to tune the illustration.
const CASES: { pose: PoseId; air?: AirKind }[] = [
  { pose: 'rest' }, { pose: 'smile' }, { pose: 'teeth' }, { pose: 's', air: 'thin' },
  { pose: 's_down', air: 'thin' }, { pose: 'oops' }, { pose: 'sh', air: 'wide' }, { pose: 'ts_tap' }, { pose: 'ch_tap' },
];
export default function TongueLab() {
  return (
    <main className="flex flex-wrap gap-4 bg-slate-200 p-4">
      {CASES.map((c) => (
        <figure key={c.pose} className="flex flex-col items-center">
          <MouthCutaway pose={c.pose} air={c.air} size={360} />
          <figcaption className="font-bold">{c.pose}</figcaption>
        </figure>
      ))}
    </main>
  );
}
