import React, { useState, useEffect } from 'react';
import { X, Check, Image as ImageIcon } from 'lucide-react';

interface MergePreviewProps {
  previewUrl: string;
  selectedCount: number;
  onApprove: (name: string, removeIndividual: boolean) => void;
  onCancel: () => void;
}

export const MergePreview: React.FC<MergePreviewProps> = ({
  previewUrl,
  selectedCount,
  onApprove,
  onCancel
}) => {
  const [name, setName] = useState('merged-sprite');
  const [removeIndividual, setRemoveIndividual] = useState(true);

  useEffect(() => {
    // Reset name when preview changes
    setName('merged-sprite');
    setRemoveIndividual(true);
  }, [previewUrl]);

  const handleApprove = () => {
    if (name.trim()) {
      onApprove(name.trim(), removeIndividual);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && e.ctrlKey) {
      handleApprove();
    } else if (e.key === 'Escape') {
      onCancel();
    }
  };

  return (
    <div className="fixed inset-0 z-[210] flex items-center justify-center bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-6 animate-in zoom-in-95 duration-300"
        onKeyDown={handleKeyDown}
        tabIndex={-1}
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <h3 className="text-xl font-bold text-white flex items-center gap-2">
            <ImageIcon className="w-5 h-5 text-indigo-400" />
            Merge Preview
          </h3>
          <button 
            onClick={onCancel}
            className="p-1 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Preview */}
        <div className="space-y-4">
          <div className="bg-[url('https://grainy-gradients.vercel.app/noise.svg')] bg-slate-800 rounded-lg p-8 flex items-center justify-center border border-slate-700">
            <img 
              src={previewUrl} 
              alt="Merged sprite preview" 
              className="max-w-full max-h-64 object-contain"
            />
          </div>
          
          <div className="p-3 bg-slate-800/50 rounded-lg text-sm text-slate-400 border border-slate-800/50">
            <p>
              Merging <span className="text-indigo-400 font-bold">{selectedCount}</span> element{selectedCount !== 1 ? 's' : ''} into a single sprite.
            </p>
          </div>
        </div>

        {/* Name Input */}
        <div className="space-y-2">
          <label className="text-sm font-medium text-slate-300">Sprite Name</label>
          <input 
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                handleApprove();
              } else if (e.key === 'Escape') {
                onCancel();
              }
            }}
            autoFocus
            className="w-full bg-slate-800 border border-slate-700 rounded-lg px-4 py-3 text-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all"
            placeholder="Enter sprite name..."
          />
        </div>

        {/* Remove Individual Sprites Option */}
        <label className="flex items-start space-x-3 p-3 bg-slate-800/50 border border-slate-800 rounded-lg cursor-pointer hover:bg-slate-800/70 transition-colors">
          <div className="relative flex items-center pt-0.5">
            <input
              type="checkbox"
              checked={removeIndividual}
              onChange={(e) => setRemoveIndividual(e.target.checked)}
              className="w-4 h-4 bg-slate-900 border-slate-700 rounded text-indigo-600 focus:ring-indigo-500 focus:ring-offset-slate-900"
            />
          </div>
          <div className="flex-1">
            <div className="text-sm font-medium text-white">
              Remove individual sprites
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Remove the {selectedCount} individual sprite{selectedCount !== 1 ? 's' : ''} that were merged. Uncheck to keep them.
            </p>
          </div>
        </label>

        {/* Actions */}
        <div className="flex gap-3 pt-2">
          <button
            onClick={onCancel}
            className="flex-1 py-2.5 rounded-lg font-medium text-slate-300 hover:bg-slate-800 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleApprove}
            disabled={!name.trim()}
            className="flex-1 py-2.5 rounded-lg font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/20 transition-all hover:-translate-y-0.5 active:translate-y-0 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Check className="w-4 h-4" />
            Approve Merge
          </button>
        </div>

        {/* Keyboard hint */}
        <div className="text-xs text-slate-500 text-center">
          Press <span className="text-slate-400 font-mono">Enter</span> to approve, <span className="text-slate-400 font-mono">Esc</span> to cancel
        </div>
      </div>
    </div>
  );
};

