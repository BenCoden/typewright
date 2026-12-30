import { SearchX } from 'lucide-react';
import { EmptyState } from '@/components/chrome';

export default function NotFound() {
  return (
    <>
      <h1 className="sr-only">Page not found</h1>
      <EmptyState icon={SearchX} title="There is nothing here">
        The address may be wrong. Your library is still where it was.
      </EmptyState>
    </>
  );
}
