import React, { useRef, useEffect, useState, useCallback } from 'react';
import { BoundingBox, ExtractedSprite, SourceSheet } from '../types';

interface MergeSelectorProps {
  sourceSheet: SourceSheet;
  mode: 'pre-extraction' | 'post-extraction';
  boundingBoxes?: BoundingBox[];
  extractedSprites?: ExtractedSprite[];
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
  onCancel: () => void;
}

export const MergeSelector: React.FC<MergeSelectorProps> = ({
  sourceSheet,
  mode,
  boundingBoxes = [],
  extractedSprites = [],
  selectedIds,
  onSelectionChange,
  onCancel
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [dragEnd, setDragEnd] = useState<{ x: number; y: number } | null>(null);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  // Calculate items to display
  const items = mode === 'pre-extraction' 
    ? boundingBoxes.map((box, idx) => ({ id: `box-${idx}`, bounds: box }))
    : extractedSprites.map(sprite => ({ id: sprite.id, bounds: sprite.originalBounds }));

  // Load source image and calculate scale
  useEffect(() => {
    const img = new Image();
    img.src = sourceSheet.url;
    img.onload = () => {
      if (containerRef.current && canvasRef.current) {
        const container = containerRef.current;
        const canvas = canvasRef.current;
        const containerWidth = container.clientWidth;
        const containerHeight = container.clientHeight - 100; // Leave space for controls
        
        const scaleX = containerWidth / sourceSheet.width;
        const scaleY = containerHeight / sourceSheet.height;
        const newScale = Math.min(scaleX, scaleY, 1); // Don't scale up
        
        setScale(newScale);
        
        const scaledWidth = sourceSheet.width * newScale;
        const scaledHeight = sourceSheet.height * newScale;
        
        canvas.width = scaledWidth;
        canvas.height = scaledHeight;
        
        setOffset({
          x: (containerWidth - scaledWidth) / 2,
          y: (containerHeight - scaledHeight) / 2
        });
      }
    };
  }, [sourceSheet]);

  // Convert screen coordinates to canvas coordinates
  const screenToCanvas = useCallback((screenX: number, screenY: number): { x: number; y: number } => {
    if (!canvasRef.current) return { x: 0, y: 0 };
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x: (screenX - rect.left) / scale,
      y: (screenY - rect.top) / scale
    };
  }, [scale]);

  // Check if a point is inside a bounding box
  const isPointInBox = useCallback((point: { x: number; y: number }, box: BoundingBox): boolean => {
    return point.x >= box.x && 
           point.x <= box.x + box.width &&
           point.y >= box.y && 
           point.y <= box.y + box.height;
  }, []);

  // Get items in selection rectangle
  const getItemsInRect = useCallback((start: { x: number; y: number }, end: { x: number; y: number }): string[] => {
    const minX = Math.min(start.x, end.x);
    const maxX = Math.max(start.x, end.x);
    const minY = Math.min(start.y, end.y);
    const maxY = Math.max(start.y, end.y);
    
    return items.filter(item => {
      const box = item.bounds;
      // Check if box intersects with selection rectangle
      return !(box.x + box.width < minX || 
               box.x > maxX || 
               box.y + box.height < minY || 
               box.y > maxY);
    }).map(item => item.id);
  }, [items]);

  // Draw function
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw source image (should already be loaded)
    const img = new Image();
    img.src = sourceSheet.url;
    img.onload = () => {
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      
      // Draw bounding boxes
      items.forEach(item => {
        const box = item.bounds;
        const isSelected = selectedIds.includes(item.id);
        
        // Draw box
        ctx.strokeStyle = isSelected ? '#8b5cf6' : '#64748b';
        ctx.lineWidth = isSelected ? 3 : 2;
        ctx.setLineDash(isSelected ? [] : [5, 5]);
        
        const x = box.x * scale;
        const y = box.y * scale;
        const w = box.width * scale;
        const h = box.height * scale;
        
        ctx.strokeRect(x, y, w, h);
        
        // Draw selection overlay
        if (isSelected) {
          ctx.fillStyle = 'rgba(139, 92, 246, 0.2)';
          ctx.fillRect(x, y, w, h);
        }
      });

      // Draw selection rectangle
      if (isDragging && dragStart && dragEnd) {
        const start = {
          x: dragStart.x * scale,
          y: dragStart.y * scale
        };
        const end = {
          x: dragEnd.x * scale,
          y: dragEnd.y * scale
        };
        
        const rectX = Math.min(start.x, end.x);
        const rectY = Math.min(start.y, end.y);
        const rectW = Math.abs(end.x - start.x);
        const rectH = Math.abs(end.y - start.y);
        
        ctx.strokeStyle = '#8b5cf6';
        ctx.lineWidth = 2;
        ctx.setLineDash([]);
        ctx.strokeRect(rectX, rectY, rectW, rectH);
        
        ctx.fillStyle = 'rgba(139, 92, 246, 0.1)';
        ctx.fillRect(rectX, rectY, rectW, rectH);
      }
    };
  }, [sourceSheet.url, items, selectedIds, scale, isDragging, dragStart, dragEnd]);

  // Redraw when dependencies change
  useEffect(() => {
    draw();
  }, [draw]);

  // Mouse event handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    const canvasPoint = screenToCanvas(e.clientX, e.clientY);
    
    // Check if clicking on an item
    const clickedItem = items.find(item => isPointInBox(canvasPoint, item.bounds));
    
    if (clickedItem) {
      // Toggle selection
      const newSelection = selectedIds.includes(clickedItem.id)
        ? selectedIds.filter(id => id !== clickedItem.id)
        : [...selectedIds, clickedItem.id];
      onSelectionChange(newSelection);
    } else {
      // Start rectangle selection
      setIsDragging(true);
      setDragStart(canvasPoint);
      setDragEnd(canvasPoint);
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging && dragStart) {
      const canvasPoint = screenToCanvas(e.clientX, e.clientY);
      setDragEnd(canvasPoint);
    }
  };

  const handleMouseUp = () => {
    if (isDragging && dragStart && dragEnd) {
      const itemsInRect = getItemsInRect(dragStart, dragEnd);
      
      // Toggle selection for items in rectangle
      const newSelection = [...selectedIds];
      itemsInRect.forEach(id => {
        const index = newSelection.indexOf(id);
        if (index === -1) {
          newSelection.push(id);
        } else {
          newSelection.splice(index, 1);
        }
      });
      onSelectionChange(newSelection);
      
      setIsDragging(false);
      setDragStart(null);
      setDragEnd(null);
    }
  };

  // Keyboard handler
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-[200] bg-slate-950/95 backdrop-blur-md flex flex-col">
      {/* Header */}
      <div className="border-b border-slate-800 bg-slate-900/50 p-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-bold text-white">
            Merge Elements Mode
          </h2>
          <span className="px-2 py-1 bg-indigo-500/20 text-indigo-400 text-xs font-medium rounded">
            {selectedIds.length} selected
          </span>
        </div>
        <button
          onClick={onCancel}
          className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-lg transition-colors"
        >
          Cancel (Esc)
        </button>
      </div>

      {/* Canvas Container */}
      <div 
        ref={containerRef}
        className="flex-1 overflow-auto flex items-center justify-center p-4"
      >
        <canvas
          ref={canvasRef}
          className="border border-slate-700 rounded-lg shadow-2xl"
          style={{ cursor: isDragging ? 'crosshair' : 'default' }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
        />
      </div>

      {/* Instructions */}
      <div className="border-t border-slate-800 bg-slate-900/50 p-4">
        <div className="max-w-4xl mx-auto text-sm text-slate-400 space-y-1">
          <p>
            <span className="text-indigo-400 font-medium">Click</span> on elements to toggle selection, or{' '}
            <span className="text-indigo-400 font-medium">drag</span> to select multiple elements with a rectangle.
          </p>
          <p>
            Selected elements will be merged into a single sprite. Press <span className="text-indigo-400 font-medium">Esc</span> to cancel.
          </p>
        </div>
      </div>
    </div>
  );
};

