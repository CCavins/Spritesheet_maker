import React, { useCallback, useState } from 'react';
import { Upload, Image as ImageIcon, Layers } from 'lucide-react';

interface DropzoneProps {
  onFileSelect: (files: File[]) => void;
  isProcessing: boolean;
}

export const Dropzone: React.FC<DropzoneProps> = ({ onFileSelect, isProcessing }) => {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const droppedFiles = Array.from(e.dataTransfer.files) as File[];
    const validFiles = droppedFiles.filter(file => file.type.startsWith('image/'));
    
    if (validFiles.length > 0) {
      onFileSelect(validFiles);
    }
  }, [onFileSelect]);

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const selectedFiles = Array.from(e.target.files) as File[];
      onFileSelect(selectedFiles);
    }
  }, [onFileSelect]);

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`
        relative w-full h-64 border-2 border-dashed rounded-2xl flex flex-col items-center justify-center transition-all duration-200 ease-in-out cursor-pointer
        ${isDragging 
          ? 'border-indigo-400 bg-indigo-500/10 scale-[1.01]' 
          : 'border-slate-600 hover:border-indigo-400 hover:bg-slate-800/50 bg-slate-800/30'}
        ${isProcessing ? 'opacity-50 cursor-not-allowed pointer-events-none' : ''}
      `}
    >
      <input
        type="file"
        accept="image/png, image/jpeg, image/webp"
        onChange={handleInputChange}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        disabled={isProcessing}
        multiple
      />
      
      <div className="flex flex-col items-center space-y-4 text-center p-4">
        <div className={`p-4 rounded-full ${isDragging ? 'bg-indigo-500/20' : 'bg-slate-700/50'}`}>
          {isDragging ? (
            <Layers className="w-8 h-8 text-indigo-400" />
          ) : (
            <Upload className="w-8 h-8 text-slate-400" />
          )}
        </div>
        
        <div className="space-y-1">
          <p className="text-lg font-medium text-slate-200">
            {isDragging ? 'Drop sprite sheets here' : 'Upload Sprite Sheets'}
          </p>
          <p className="text-sm text-slate-400">
            Supports multiple PNG, JPG, WEBP files
          </p>
        </div>
      </div>
    </div>
  );
};