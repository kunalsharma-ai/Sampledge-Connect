import type { StudioDesign } from '@sampledge/contracts';
import type { StyleProp, ViewStyle } from 'react-native';

export type LayerPatch = { x?: number; y?: number; scale?: number; rotation?: number };
export type StudioExportFormat = 'png' | 'jpg' | 'gif' | 'video';

export interface StudioViewProps {
  design: StudioDesign;
  /** Edit mode: tap to select, drag/pinch/rotate layers. */
  edit?: boolean;
  playing?: boolean;
  loop?: boolean;
  still?: boolean;
  selectedId?: string | null;
  imageUrls?: Record<string, string>;
  style?: StyleProp<ViewStyle>;
  onSelect?: (id: string | null) => void;
  onTransform?: (id: string, patch: LayerPatch) => void;
  onEditText?: (id: string) => void;
  onEnd?: () => void;
}

export interface StudioViewHandle {
  replay(): void;
  /** A data: URL of the export (drawn by the same renderer as the preview). */
  exportAs(format: StudioExportFormat, width?: number): Promise<{ dataUrl: string; mime: string }>;
}
