import { BoundingBox, ExtractedSprite, ProcessingConfig } from '../types';

/**
 * Detects separate sprites in a transparent image using Connected Component Labeling (BFS approach).
 */
export const detectSprites = (
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: ProcessingConfig
): BoundingBox[] => {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const visited = new Uint8Array(width * height); // 0 = unvisited, 1 = visited
  const sprites: BoundingBox[] = [];

  // Helper to get index
  const getIdx = (x: number, y: number) => (y * width + x);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = getIdx(x, y);
      const alpha = data[idx * 4 + 3];

      // Found a new unvisited non-transparent pixel
      if (alpha > config.alphaThreshold && visited[idx] === 0) {
        // Start BFS to find the full extent of this sprite
        let minX = x, maxX = x, minY = y, maxY = y;
        const queue: [number, number][] = [[x, y]];
        visited[idx] = 1;

        let pixelCount = 0;

        while (queue.length > 0) {
          const [cx, cy] = queue.shift()!;
          pixelCount++;

          // Update bounds
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;

          // Check 4-connected neighbors
          const neighbors = [
            [cx + 1, cy], [cx - 1, cy],
            [cx, cy + 1], [cx, cy - 1]
          ];

          for (const [nx, ny] of neighbors) {
            if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
              const nIdx = getIdx(nx, ny);
              if (visited[nIdx] === 0 && data[nIdx * 4 + 3] > config.alphaThreshold) {
                visited[nIdx] = 1;
                queue.push([nx, ny]);
              }
            }
          }
        }

        const w = maxX - minX + 1;
        const h = maxY - minY + 1;

        // Filter out noise based on area (width * height) or pixel count
        if (w * h >= config.minArea) {
          sprites.push({ x: minX, y: minY, width: w, height: h });
        }
      }
    }
  }

  return sprites;
};

/**
 * Takes a list of bounding boxes and the source image, extracting each into a 300x300 centered PNG.
 */
export const extractSprites = async (
  sourceImage: HTMLImageElement,
  sprites: BoundingBox[],
  config: ProcessingConfig
): Promise<ExtractedSprite[]> => {
  const results: ExtractedSprite[] = [];

  // Create a reusable canvas for the output
  const canvas = document.createElement('canvas');
  canvas.width = config.outputSize;
  canvas.height = config.outputSize;
  const ctx = canvas.getContext('2d');

  if (!ctx) throw new Error('Could not create canvas context');

  for (let i = 0; i < sprites.length; i++) {
    const sprite = sprites[i];
    
    // Clear canvas
    ctx.clearRect(0, 0, config.outputSize, config.outputSize);

    // Logic to center and scale the sprite
    const safeZone = config.outputSize - (config.padding * 2);
    
    // Determine scale to fit within safeZone while maintaining aspect ratio
    const scaleX = safeZone / sprite.width;
    const scaleY = safeZone / sprite.height;
    
    // Use the smaller scale to fit the box
    const finalScale = Math.min(scaleX, scaleY); 
    
    const drawWidth = sprite.width * finalScale;
    const drawHeight = sprite.height * finalScale;

    const drawX = config.padding + (safeZone - drawWidth) / 2;
    const drawY = config.padding + (safeZone - drawHeight) / 2;

    // Draw image portion
    ctx.drawImage(
      sourceImage,
      sprite.x, sprite.y, sprite.width, sprite.height, // Source
      drawX, drawY, drawWidth, drawHeight // Dest
    );

    // Create Blob
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    
    if (blob) {
      results.push({
        id: `sprite-${Date.now()}-${i}-${Math.random().toString(36).substr(2, 9)}`,
        originalBounds: sprite,
        blob,
        url: URL.createObjectURL(blob),
        width: config.outputSize,
        height: config.outputSize,
        name: 'identifying...',
        isNaming: true,
        namingStarted: false
      });
    }
  }

  return results;
};

/**
 * Merges multiple bounding boxes into a single encompassing bounding box.
 */
export const mergeBoundingBoxes = (boxes: BoundingBox[]): BoundingBox => {
  if (boxes.length === 0) {
    throw new Error('Cannot merge empty array of bounding boxes');
  }
  if (boxes.length === 1) {
    return boxes[0];
  }

  let minX = boxes[0].x;
  let minY = boxes[0].y;
  let maxX = boxes[0].x + boxes[0].width;
  let maxY = boxes[0].y + boxes[0].height;

  for (let i = 1; i < boxes.length; i++) {
    const box = boxes[i];
    minX = Math.min(minX, box.x);
    minY = Math.min(minY, box.y);
    maxX = Math.max(maxX, box.x + box.width);
    maxY = Math.max(maxY, box.y + box.height);
  }

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY
  };
};

/**
 * Calculates the combined bounding box from multiple sprites' originalBounds.
 */
export const getCombinedBounds = (sprites: ExtractedSprite[]): BoundingBox => {
  if (sprites.length === 0) {
    throw new Error('Cannot get combined bounds from empty array of sprites');
  }
  
  const boxes = sprites.map(s => s.originalBounds);
  return mergeBoundingBoxes(boxes);
};

/**
 * Creates a merged sprite from multiple extracted sprites by extracting from the source image.
 */
export const mergeSprites = async (
  sourceImage: HTMLImageElement,
  sprites: ExtractedSprite[],
  config: ProcessingConfig,
  sourceSheetId?: string
): Promise<ExtractedSprite> => {
  if (sprites.length === 0) {
    throw new Error('Cannot merge empty array of sprites');
  }
  if (sprites.length === 1) {
    return sprites[0];
  }

  // Get the combined bounding box
  const mergedBounds = getCombinedBounds(sprites);

  // Create output canvas
  const canvas = document.createElement('canvas');
  canvas.width = config.outputSize;
  canvas.height = config.outputSize;
  const ctx = canvas.getContext('2d');

  if (!ctx) throw new Error('Could not create canvas context');

  // Clear canvas
  ctx.clearRect(0, 0, config.outputSize, config.outputSize);

  // Calculate scale and position (same logic as extractSprites)
  const safeZone = config.outputSize - (config.padding * 2);
  const scaleX = safeZone / mergedBounds.width;
  const scaleY = safeZone / mergedBounds.height;
  const finalScale = Math.min(scaleX, scaleY);
  
  const drawWidth = mergedBounds.width * finalScale;
  const drawHeight = mergedBounds.height * finalScale;
  const drawX = config.padding + (safeZone - drawWidth) / 2;
  const drawY = config.padding + (safeZone - drawHeight) / 2;

  // Draw the merged region from source image
  ctx.drawImage(
    sourceImage,
    mergedBounds.x, mergedBounds.y, mergedBounds.width, mergedBounds.height, // Source
    drawX, drawY, drawWidth, drawHeight // Dest
  );

  // Create Blob
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  
  if (!blob) {
    throw new Error('Failed to create blob for merged sprite');
  }

  return {
    id: `merged-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    originalBounds: mergedBounds,
    blob,
    url: URL.createObjectURL(blob),
    width: config.outputSize,
    height: config.outputSize,
    name: 'merged-sprite',
    isNaming: false,
    namingStarted: false,
    sourceSheetId
  };
};