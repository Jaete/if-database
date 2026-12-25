import {
  getDiceSfx,
  getDiceVoices,
  getTavernMusic,
} from '@/lib/tavernAudioFiles';
import DiceSfxPreload from '@/components/DiceSfxPreload';
import TavernMusic from '@/components/TavernMusic';

export default async function TavernaLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [tracks, diceSfx, voices] = await Promise.all([
    getTavernMusic(),
    getDiceSfx(),
    getDiceVoices(),
  ]);

  return (
    <>
      <TavernMusic tracks={tracks} />
      <DiceSfxPreload files={diceSfx} voices={voices} />
      {children}
    </>
  );
}
