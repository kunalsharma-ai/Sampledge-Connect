import { MOUNTAIN_STOPS } from '@sampledge/contracts';

/** A small drawing for each stop of the climb. */
const DRAWN: Record<string, React.ReactNode> = {
  tower: <path d="M16 2l1.5 9 2 1v6l2.5 1v11H10V19l2.5-1v-6l2-1z" />,
  capital: <path d="M3 30V17h6v-5h7v6h4v-8h6v9h3v11zM12 15v2h2v-2zm11-2v2h2v-2z" fillRule="evenodd" />,
  trees: <path d="M10 3l7 10h-3l5 8h-7v8H9v-8H1l6-8H4zM23 9l6 9h-3l5 7h-6v5h-3v-5h-3l4-7h-3z" />,
  train: <path d="M6 5h20a3 3 0 013 3v13a4 4 0 01-4 4l3 5h-4l-2-3H10l-2 3H4l3-5a4 4 0 01-4-4V8a3 3 0 013-3zm1 5v6h8v-6zm10 0v6h8v-6zM9 19a2 2 0 100 4 2 2 0 000-4zm14 0a2 2 0 100 4 2 2 0 000-4z" fillRule="evenodd" />,
  town: <path d="M2 18l7-6 7 6v12h-5v-6H7v6H2zm15-4l7-6 7 6v16h-5v-7h-4v7h-4V17z" />,
  camp: <path d="M16 6l14 23h-9l-5-10-5 10H2z" />,
  mouse: <path d="M12 9a4 4 0 017-1 4 4 0 017 3c0 2-1 3-2 4l5 6c0 2-3 4-6 4H10c-5 0-7-3-7-3s3 0 4-1c-2-6 1-11 5-12zm11 7a1.3 1.3 0 100 2.6 1.3 1.3 0 000-2.6z" fillRule="evenodd" />,
  goose: <path d="M2 9c6-3 11 0 14 6 3-6 8-9 14-6-5 1-8 4-10 9l-4 4-4-4C10 13 7 10 2 9z" />,
  deathzone: <path d="M16 3c7 0 11 5 11 11 0 4-2 7-4 8v5H9v-5c-2-1-4-4-4-8C5 8 9 3 16 3zm-5 9a3 3 0 100 6 3 3 0 000-6zm10 0a3 3 0 100 6 3 3 0 000-6zm-5 7l-2 4h4z" fillRule="evenodd" />,
  top: <path d="M15 2l10 4-8 4v5l13 15H2l13-15z" />,
}; // prettier-ignore
export function Sign({ id, colour, size }: { id: string; colour: string; size: number }) {
  return (
    <svg aria-hidden viewBox="0 0 32 32" width={size} height={size} fill={colour}>
      {DRAWN[id]}
    </svg>
  );
}
export const SIGNS = MOUNTAIN_STOPS.map((s) => [s.id, !!DRAWN[s.id]] as const);
