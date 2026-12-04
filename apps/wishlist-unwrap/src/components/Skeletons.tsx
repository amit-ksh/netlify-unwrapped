import { Card, Skeleton } from "@unwrapped/ui";
import { Hero } from "./Hero";

export function ItemGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <ul className="grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <li key={i}>
          <Card flush>
            <Skeleton height="10rem" style={{ borderRadius: 0 }} />
            <div className="flex flex-col gap-2 p-4">
              <Skeleton width="70%" height="1.1rem" />
              <Skeleton width="30%" />
              <Skeleton height="2.75rem" style={{ borderRadius: 999 }} />
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

export function PageSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="flex flex-col gap-6 pt-4">
      <Hero>
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 pb-4 pt-2 sm:px-6" aria-hidden="true">
          <Skeleton width="30%" height="1.4rem" />
          <Skeleton width="55%" height="2.8rem" />
          <Skeleton width="30%" />
        </div>
      </Hero>
      <ItemGridSkeleton />
    </div>
  );
}
