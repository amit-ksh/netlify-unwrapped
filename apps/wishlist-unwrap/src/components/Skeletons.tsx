import { Card, Skeleton } from "@unwrapped/ui";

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
      <div className="flex flex-col gap-3">
        <Skeleton width="45%" height="2.4rem" />
        <Skeleton width="30%" />
      </div>
      <ItemGridSkeleton />
    </div>
  );
}
