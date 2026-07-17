import React, { useRef, useEffect, useState, useCallback } from 'react';
import { X, Check, Grid, Moon, Sun, RotateCcw, RotateCw, ZoomIn, ZoomOut, Eraser } from 'lucide-react';
import { ExtractedSprite } from '../types';

interface SpriteCleanupEditorProps {
  sprite: ExtractedSprite;
  background: 'checkered' | 'dark' | 'light';
  onBackgroundChange: (bg: 'checkered' | 'dark' | 'light') => void;
  onSave: (blob: Blob) => void;
  onCancel: () => void;
}

interface CanvasState {
  imageData: ImageData;
}

export const SpriteCleanupEditor: React.FC<SpriteCleanupEditorProps> = ({
  sprite,
  background,
  onBackgroundChange,
  onSave,
  onCancel
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [brushSize, setBrushSize] = useState(10);
  const [isDrawing, setIsDrawing] = useState(false);
  const [lastPoint, setLastPoint] = useState<{ x: number; y: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [history, setHistory] = useState<CanvasState[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [hasChanges, setHasChanges] = useState(false);

  // Get background class
  const getBgClass = () => {
    switch (background) {
      case 'dark': return 'bg-slate-900';
      case 'light': return 'bg-white';
      default: return 'bg-[url(https://grainy-gradients.vercel.app/noise.svg)] bg-slate-800/50';
    }
  };

  // Save current canvas state to history
  const saveState = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    
    setHistory(prevHistory => {
      const newHistory = prevHistory.slice(0, historyIndex + 1);
      newHistory.push({ imageData });
      
      // Limit history to 50 states
      let newIndex = newHistory.length - 1;
      if (newHistory.length > 50) {
        newHistory.shift();
        newIndex = newHistory.length - 1;
      }
      
      setHistoryIndex(newIndex);
      return newHistory;
    });
    
    setHasChanges(true);
  }, [historyIndex]);

  // Undo
  const handleUndo = useCallback(() => {
    setHistory(prevHistory => {
      setHistoryIndex(prevIndex => {
        if (prevIndex > 0) {
          const canvas = canvasRef.current;
          if (canvas) {
            const ctx = canvas.getContext('2d');
            if (ctx) {
              const newIndex = prevIndex - 1;
              ctx.putImageData(prevHistory[newIndex].imageData, 0, 0);
              return newIndex;
            }
          }
        }
        return prevIndex;
      });
      return prevHistory;
    });
  }, []);

  // Redo
  const handleRedo = useCallback(() => {
    setHistory(prevHistory => {
      setHistoryIndex(prevIndex => {
        if (prevIndex < prevHistory.length - 1) {
          const canvas = canvasRef.current;
          if (canvas) {
            const ctx = canvas.getContext('2d');
            if (ctx) {
              const newIndex = prevIndex + 1;
              ctx.putImageData(prevHistory[newIndex].imageData, 0, 0);
              return newIndex;
            }
          }
        }
        return prevIndex;
      });
      return prevHistory;
    });
  }, []);

  // Load sprite image onto canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = new Image();
    img.onload = () => {
      canvas.width = sprite.width;
      canvas.height = sprite.height;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0);
      
      // Save initial state
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      setHistory([{ imageData }]);
      setHistoryIndex(0);
      setHasChanges(false);
    };
    img.src = sprite.url;
  }, [sprite]);

  // Get canvas coordinates from mouse event
  const getCanvasPoint = useCallback((e: React.MouseEvent<HTMLCanvasElement>): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY
    };
  }, []);

  // Erase at point
  const eraseAtPoint = useCallback((x: number, y: number, size: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, size / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }, []);

  // Draw line between two points
  const drawLine = useCallback((x1: number, y1: number, x2: number, y2: number, size: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineWidth = size;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }, []);

  // Handle mouse down
  const handleMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const point = getCanvasPoint(e);
    if (!point) return;

    setIsDrawing(true);
    setLastPoint(point);
    
    // Save state before first erase
    if (!hasChanges) {
      saveState();
    }
    
    // Erase at click point
    eraseAtPoint(point.x, point.y, brushSize);
  }, [getCanvasPoint, brushSize, eraseAtPoint, hasChanges, saveState]);

  // Handle mouse move
  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing || !lastPoint) return;

    const point = getCanvasPoint(e);
    if (!point) return;

    // Draw line from last point to current point
    drawLine(lastPoint.x, lastPoint.y, point.x, point.y, brushSize);
    setLastPoint(point);
  }, [isDrawing, lastPoint, getCanvasPoint, drawLine, brushSize]);

  // Handle mouse up
  const handleMouseUp = useCallback(() => {
    if (isDrawing) {
      // Save state after erasing
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          
          setHistory(prevHistory => {
            const newHistory = prevHistory.slice(0, historyIndex + 1);
            newHistory.push({ imageData });
            
            let newIndex = newHistory.length - 1;
            if (newHistory.length > 50) {
              newHistory.shift();
              newIndex = newHistory.length - 1;
            }
            
            setHistoryIndex(newIndex);
            return newHistory;
          });
        }
      }
    }
    
    setIsDrawing(false);
    setLastPoint(null);
  }, [isDrawing, historyIndex]);

  // Handle zoom
  const handleZoomIn = () => {
    setZoom(prev => Math.min(prev + 0.25, 4));
  };

  const handleZoomOut = () => {
    setZoom(prev => Math.max(prev - 0.25, 0.5));
  };

  const handleZoomReset = () => {
    setZoom(1);
  };

  // Handle save
  const handleSave = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    canvas.toBlob((blob) => {
      if (blob) {
        onSave(blob);
      }
    }, 'image/png');
  }, [onSave]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        if (hasChanges) {
          handleSave();
        }
      } else if (e.key === 'z' && (e.ctrlKey || e.metaKey) && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if ((e.key === 'y' || (e.key === 'z' && e.shiftKey)) && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onCancel, handleSave, handleUndo, handleRedo, hasChanges]);

  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < history.length - 1;

  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/90 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-6xl max-h-[90vh] flex flex-col shadow-2xl animate-in zoom-in-95 duration-300">
        {/* Header */}
        <div className="border-b border-slate-800 p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Eraser className="w-5 h-5 text-indigo-400" />
            <h3 className="text-xl font-bold text-white">Cleanup Sprite: {sprite.name}</h3>
          </div>
          <button 
            onClick={onCancel}
            className="p-1 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Canvas Container */}
        <div 
          ref={containerRef}
          className={`flex-1 overflow-auto flex items-center justify-center p-4 ${getBgClass()}`}
        >
          <div
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: 'center',
              transition: 'transform 0.2s'
            }}
          >
            <canvas
              ref={canvasRef}
              className="border border-slate-700 rounded-lg shadow-2xl cursor-crosshair"
              style={{
                maxWidth: '100%',
                maxHeight: '70vh'
              }}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
            />
          </div>
        </div>

        {/* Controls */}
        <div className="border-t border-slate-800 p-4 space-y-4">
          {/* Top Row: Background, Brush Size, Zoom */}
          <div className="flex flex-wrap items-center gap-4">
            {/* Background Toggle */}
            <div className="flex items-center gap-2">
              <span className="text-sm text-slate-400">Background:</span>
              <div className="flex items-center bg-slate-800 rounded-lg p-1 border border-slate-700">
                <button 
                  onClick={() => onBackgroundChange('checkered')}
                  className={`p-1.5 rounded-md transition-all ${background === 'checkered' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}
                  title="Checkered Background"
                >
                  <Grid className="w-4 h-4" />
                </button>
                <button 
                  onClick={() => onBackgroundChange('dark')}
                  className={`p-1.5 rounded-md transition-all ${background === 'dark' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}
                  title="Dark Background"
                >
                  <Moon className="w-4 h-4" />
                </button>
                <button 
                  onClick={() => onBackgroundChange('light')}
                  className={`p-1.5 rounded-md transition-all ${background === 'light' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}
                  title="Light Background"
                >
                  <Sun className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Brush Size */}
            <div className="flex items-center gap-3 flex-1 min-w-[200px]">
              <Eraser className="w-4 h-4 text-slate-400" />
              <span className="text-sm text-slate-400 whitespace-nowrap">Brush Size:</span>
              <input
                type="range"
                min="5"
                max="50"
                value={brushSize}
                onChange={(e) => setBrushSize(Number(e.target.value))}
                className="flex-1 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-indigo-600"
              />
              <span className="text-sm text-slate-300 font-mono w-12 text-right">{brushSize}px</span>
            </div>

            {/* Zoom Controls */}
            <div className="flex items-center gap-2">
              <button
                onClick={handleZoomOut}
                disabled={zoom <= 0.5}
                className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                title="Zoom Out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-sm text-slate-400 font-mono min-w-[60px] text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                onClick={handleZoomIn}
                disabled={zoom >= 4}
                className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                title="Zoom In"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                onClick={handleZoomReset}
                className="px-2 py-1 text-xs text-slate-400 hover:text-white transition-colors"
                title="Reset Zoom"
              >
                Reset
              </button>
            </div>
          </div>

          {/* Bottom Row: Undo/Redo, Actions */}
          <div className="flex items-center justify-between">
            {/* Undo/Redo */}
            <div className="flex items-center gap-2">
              <button
                onClick={handleUndo}
                disabled={!canUndo}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                title="Undo (Ctrl+Z)"
              >
                <RotateCcw className="w-4 h-4" />
                <span className="text-sm">Undo</span>
              </button>
              <button
                onClick={handleRedo}
                disabled={!canRedo}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                title="Redo (Ctrl+Y)"
              >
                <RotateCw className="w-4 h-4" />
                <span className="text-sm">Redo</span>
              </button>
            </div>

            {/* Instructions */}
            <div className="text-xs text-slate-500 text-center flex-1 px-4">
              Click and drag to erase • Brush size: {brushSize}px • Press <span className="text-slate-400 font-mono">Esc</span> to cancel, <span className="text-slate-400 font-mono">Ctrl+Enter</span> to save
            </div>

            {/* Action Buttons */}
            <div className="flex gap-3">
              <button
                onClick={onCancel}
                className="px-4 py-2 rounded-lg font-medium text-slate-300 hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={!hasChanges}
                className="px-4 py-2 rounded-lg font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/20 transition-all hover:-translate-y-0.5 active:translate-y-0 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Check className="w-4 h-4" />
                Save Changes
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

