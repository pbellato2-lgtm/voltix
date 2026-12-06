import { useEffect } from 'react';

export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} — VOLTIX` : 'VOLTIX — BUILD. CODE. SIMULATE.';
    return () => {
      document.title = 'VOLTIX — BUILD. CODE. SIMULATE.';
    };
  }, [title]);
}
