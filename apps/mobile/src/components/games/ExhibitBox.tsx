import { type ReactNode, useState } from 'react';
import { useDeep } from '../../lib/gameLook';
import { ExhibitFrame } from './CanvasBoard';
import type { ExhibitFrameProps } from './canvasBoardTypes';

/** A question's picture in 3D, or its flat one: in 2D, with a screen reader, or without WebGL. */
export function ExhibitBox({
  show,
  flat,
  ...rest
}: Omit<ExhibitFrameProps, 'show' | 'onFailed'> & {
  /** null: this one has no 3D picture. */
  show: ExhibitFrameProps['show'] | null;
  flat: ReactNode;
}) {
  const { deep } = useDeep();
  const [broken, setBroken] = useState(false);
  if (!deep || broken || show === null) return <>{flat}</>;
  return <ExhibitFrame {...rest} show={show} onFailed={() => setBroken(true)} />;
}
