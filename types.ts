export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExtractedSprite {
  id: string;
  originalBounds: BoundingBox;
  blob: Blob;
  url: string; // Object URL for display
  width: number;
  height: number;
  name: string;
  isNaming: boolean;
  namingStarted?: boolean; // Internal flag to prevent duplicate AI requests
  sourceSheetId?: string; // Track which source sheet this sprite came from
}

export interface SourceSheet {
  id: string;
  url: string;
  name: string;
  width: number;
  height: number;
}

export interface ProcessingConfig {
  padding: number; // Safe margin around the sprite
  outputSize: number; // 300
  minArea: number; // Minimum pixel area to be considered a sprite (noise filtering)
  alphaThreshold: number; // Alpha value 0-255 to consider a pixel "visible"
}