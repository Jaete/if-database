import Skeleton, { SkeletonStatus } from '@/components/Skeleton';

export default function ItemsLoading() {
  return (
    <main>
      <SkeletonStatus>Carregando itens…</SkeletonStatus>
      <Skeleton>Itens</Skeleton>
      <Skeleton>Loja de Armas · 8 itens</Skeleton>
    </main>
  );
}
