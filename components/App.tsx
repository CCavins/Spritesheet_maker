import React, { useState, useEffect, useRef } from 'react';
import { 
  Download, 
  RefreshCw, 
  Scissors, 
  Image as LucideImage, 
  Sparkles, 
  Plus, 
  X, 
  FileImage, 
  Search, 
  Pencil, 
  Check, 
  Grid, 
  Moon, 
  Sun,
  LayoutGrid,
  Settings,
  Key,
  AlertCircle,
  Layers,
  Zap,
  Trash2,
  Maximize,
  Move,
  Shuffle,
  Eraser,
  Info
} from 'lucide-react';
import JSZip from 'jszip';
import { Dropzone } from './Dropzone';
import { ProcessingStatus } from './ProcessingStatus';
import { MergeSelector } from './MergeSelector';
import { MergePreview } from './MergePreview';
import { SpriteCleanupEditor } from './SpriteCleanupEditor';
import { detectSprites, extractSprites, mergeBoundingBoxes, mergeSprites } from '../utils/spriteProcessor';
import { identifySpriteName } from '../utils/aiHelper';
import { saveSprites, loadSprites, saveSourceSheets, loadSourceSheets, clearCache } from '../utils/cache';
import { ExtractedSprite, ProcessingConfig, SourceSheet, BoundingBox } from '../types';

// Default configuration
const DEFAULT_CONFIG: ProcessingConfig = {
  outputSize: 300,
  padding: 20,
  minArea: 16, // Filter out noise
  alphaThreshold: 10,
};

const PRESETS = [
  { name: 'XS', size: 32, padding: 2 },
  { name: 'Small', size: 64, padding: 4 },
  { name: 'Medium', size: 128, padding: 8 },
  { name: 'Default', size: 300, padding: 20 },
  { name: 'Large', size: 512, padding: 32 },
];

const App: React.FC = () => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [sprites, setSprites] = useState<ExtractedSprite[]>([]);
  const [sourceSheets, setSourceSheets] = useState<SourceSheet[]>([]);
  const [isLoadingCache, setIsLoadingCache] = useState(true);
  
  // Config State
  const [config, setConfig] = useState<ProcessingConfig>(DEFAULT_CONFIG);
  
  // Search and Edit states
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNameValue, setEditNameValue] = useState('');
  
  // Background Preview State
  const [previewBg, setPreviewBg] = useState<'checkered' | 'dark' | 'light'>('checkered');

  // Cleanup Editor State
  const [editingSpriteId, setEditingSpriteId] = useState<string | null>(null);
  const [cleanupBg, setCleanupBg] = useState<'checkered' | 'dark' | 'light'>('checkered');

  // Sprite Sheet Generation State
  const [showSheetModal, setShowSheetModal] = useState(false);
  const [sheetConfig, setSheetConfig] = useState({
    cellWidth: 300,
    cellHeight: 300,
    maxPerSheet: 64
  });
  const [isGeneratingSheet, setIsGeneratingSheet] = useState(false);

  // API Key & AI Config
  const [showSetupModal, setShowSetupModal] = useState(false);
  const [activeSettingsTab, setActiveSettingsTab] = useState<'ai' | 'output'>('ai');
  
  const [apiKey, setApiKey] = useState('');
  const [aiEnabled, setAiEnabled] = useState(false);
  const [isPaidTier, setIsPaidTier] = useState(false); // New state for rate limiting
  const [rateLimitHit, setRateLimitHit] = useState(false);
  const [autoNameOnUpload, setAutoNameOnUpload] = useState(true);

  // To manage AI concurrency
  const namingQueueRef = useRef<boolean>(false);

  // Track if initial load is complete to prevent saving during load
  const isInitialLoadRef = useRef<boolean>(true);

  // Confirmation dialog state
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [spriteToDelete, setSpriteToDelete] = useState<string | null>(null);
  const [showInfoModal, setShowInfoModal] = useState(false);

  // Drag and drop state
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  // Merge mode state
  const [mergeMode, setMergeMode] = useState<'pre-extraction' | 'post-extraction' | null>(null);
  const [mergeSheetId, setMergeSheetId] = useState<string | null>(null);
  const [selectedForMerge, setSelectedForMerge] = useState<string[]>([]);
  const [mergePreview, setMergePreview] = useState<{ url: string; blob: Blob } | null>(null);
  const [preExtractionBounds, setPreExtractionBounds] = useState<BoundingBox[]>([]);

  // Load Config & Key from LocalStorage on mount
  useEffect(() => {
    const storedKey = localStorage.getItem('gemini_api_key');
    const storedTier = localStorage.getItem('gemini_paid_tier');
    const storedAutoName = localStorage.getItem('gemini_auto_name');
    
    // Load Processing Config
    const storedSize = localStorage.getItem('config_output_size');
    const storedPadding = localStorage.getItem('config_padding');

    if (storedSize && storedPadding) {
      setConfig(prev => ({
        ...prev,
        outputSize: parseInt(storedSize, 10),
        padding: parseInt(storedPadding, 10)
      }));
    }

    if (storedKey) {
      setApiKey(storedKey);
      if (storedTier === 'true') {
        setIsPaidTier(true);
      }
      
      if (storedAutoName !== null) {
        const shouldEnable = storedAutoName === 'true';
        setAiEnabled(shouldEnable);
        setAutoNameOnUpload(shouldEnable);
      } else {
        setAiEnabled(true);
        setAutoNameOnUpload(true);
      }
    }

    // Load cached sprites and source sheets
    const loadCachedData = async () => {
      try {
        console.log('Loading cached data...');
        const [cachedSprites, cachedSheets] = await Promise.all([
          loadSprites(),
          loadSourceSheets()
        ]);
        
        console.log('Loaded from cache:', { sprites: cachedSprites.length, sheets: cachedSheets.length });
        
        // Always set the loaded data, even if empty
        setSprites(cachedSprites);
        setSourceSheets(cachedSheets);
        
        // Mark initial load as complete after state updates
        setTimeout(() => {
          isInitialLoadRef.current = false;
          setIsLoadingCache(false);
        }, 50);
      } catch (error) {
        console.error('Failed to load cached data:', error);
        // Even on error, stop loading state so UI can render
        isInitialLoadRef.current = false;
        setIsLoadingCache(false);
      }
    };

    loadCachedData();
  }, []);

  // Save sprites and source sheets to cache whenever they change
  useEffect(() => {
    // Don't save during initial load to prevent overwriting cached data
    if (isInitialLoadRef.current) {
      return;
    }

    // Save even if arrays are empty (to clear cache when user clears all)
    const saveData = async () => {
      try {
        await Promise.all([
          saveSprites(sprites),
          saveSourceSheets(sourceSheets)
        ]);
        console.log('Cache saved successfully', { sprites: sprites.length, sourceSheets: sourceSheets.length });
      } catch (error) {
        console.error('Failed to save to cache:', error);
      }
    };
    saveData();
  }, [sprites, sourceSheets]);

  // Cleanup object URLs to prevent memory leaks
  useEffect(() => {
    return () => {
      sprites.forEach(s => URL.revokeObjectURL(s.url));
      sourceSheets.forEach(s => URL.revokeObjectURL(s.url));
    };
  }, []);

  // AI Naming Worker
  useEffect(() => {
    const processQueue = async () => {
      if (namingQueueRef.current || !apiKey || rateLimitHit) return;
      
      const candidates = sprites.filter(s => s.isNaming && !s.namingStarted);
      
      if (candidates.length === 0) return;

      namingQueueRef.current = true;
      const batchSize = isPaidTier ? 5 : 1;
      const batch = candidates.slice(0, batchSize);
      
      batch.forEach(s => s.namingStarted = true);

      try {
        await Promise.all(batch.map(async (sprite) => {
          try {
            const name = await identifySpriteName(sprite.blob, apiKey);
            setSprites(prev => prev.map(s => 
              s.id === sprite.id 
                ? { ...s, name, isNaming: false } 
                : s
            ));
          } catch (error: any) {
             if (error.message === 'RATE_LIMIT') {
               setRateLimitHit(true);
               setSprites(prev => prev.map(s => 
                s.id === sprite.id 
                  ? { ...s, name: `sprite-${Date.now()}`, isNaming: false } 
                  : s
              ));
             }
          }
        }));
      } catch (err) {
        console.error("Batch naming failed", err);
      } finally {
        namingQueueRef.current = false;
      }
    };

    const interval = isPaidTier ? 200 : 4100;
    const timer = setInterval(processQueue, interval);
    return () => clearInterval(timer);
  }, [sprites, apiKey, rateLimitHit, isPaidTier]);

  const saveSettings = () => {
    // Save AI Settings
    if (apiKey) {
      localStorage.setItem('gemini_api_key', apiKey);
      localStorage.setItem('gemini_paid_tier', String(isPaidTier));
      localStorage.setItem('gemini_auto_name', String(autoNameOnUpload));
      setAiEnabled(autoNameOnUpload);
      setRateLimitHit(false);
    } else {
      localStorage.removeItem('gemini_api_key');
      localStorage.removeItem('gemini_paid_tier');
      localStorage.removeItem('gemini_auto_name');
      setAiEnabled(false);
    }

    // Save Config Settings
    localStorage.setItem('config_output_size', String(config.outputSize));
    localStorage.setItem('config_padding', String(config.padding));

    setShowSetupModal(false);
  };

  const handleForgetApiKey = () => {
    localStorage.removeItem('gemini_api_key');
    localStorage.removeItem('gemini_paid_tier');
    localStorage.removeItem('gemini_auto_name');
    setApiKey('');
    setAiEnabled(false);
    setIsPaidTier(false);
    setAutoNameOnUpload(true); 
    setRateLimitHit(false);
  };

  const handleManualAiNaming = (id: string) => {
    if (!apiKey) {
      setActiveSettingsTab('ai');
      setShowSetupModal(true);
      return;
    }
    setSprites(prev => prev.map(s => 
      s.id === id 
        ? { ...s, isNaming: true, namingStarted: false } 
        : s
    ));
    if (rateLimitHit) setRateLimitHit(false);
  };

  const processFiles = async (filesToProcess: File[]) => {
    setIsProcessing(true);
    setStatusText('Initializing processing...');
    
    let totalNewSprites = 0;

    for (let i = 0; i < filesToProcess.length; i++) {
      const file = filesToProcess[i];
      setStatusText(`Processing ${file.name} (${i + 1}/${filesToProcess.length})...`);
      
      try {
        const objectUrl = URL.createObjectURL(file);
        const img = new Image();
        img.src = objectUrl;
        
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });

        const sheetId = `sheet-${Date.now()}-${i}`;
        const newSheet: SourceSheet = {
          id: sheetId,
          url: objectUrl,
          name: file.name,
          width: img.naturalWidth,
          height: img.naturalHeight
        };
        setSourceSheets(prev => [...prev, newSheet]);

        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        
        if (!ctx) continue;
        
        ctx.drawImage(img, 0, 0);

        const bounds = detectSprites(ctx, img.naturalWidth, img.naturalHeight, config);
        
        if (bounds.length > 0) {
          const extracted = await extractSprites(img, bounds, config);
          
          const processedSprites = extracted.map((s, idx) => {
            const spriteWithSheet = {
              ...s,
              sourceSheetId: sheetId
            };
            if (!aiEnabled) {
              return {
                ...spriteWithSheet,
                name: `sprite-${Date.now()}-${idx}`,
                isNaming: false
              };
            }
            return spriteWithSheet;
          });

          setSprites(prev => [...prev, ...processedSprites]);
          totalNewSprites += extracted.length;
        }
        
      } catch (error) {
        console.error(`Failed to process ${file.name}`, error);
      }
    }

    setIsProcessing(false);
    if (totalNewSprites === 0 && sprites.length === 0 && sourceSheets.length === 0) {
      alert("No sprites detected in uploaded files.");
    }
  };

  const reExtractAllSprites = async () => {
    if (sourceSheets.length === 0) {
      alert("No source sheets found. Please upload source sheets first.");
      return;
    }

    // Group sprites by sourceSheetId
    const spritesBySheet = new Map<string, ExtractedSprite[]>();
    sprites.forEach(sprite => {
      if (sprite.sourceSheetId) {
        const existing = spritesBySheet.get(sprite.sourceSheetId) || [];
        existing.push(sprite);
        spritesBySheet.set(sprite.sourceSheetId, existing);
      }
    });

    // If no sprites have sourceSheetId, re-extract from all source sheets
    const sheetsToProcess = spritesBySheet.size > 0 
      ? Array.from(spritesBySheet.keys())
      : sourceSheets.map(s => s.id);

    setIsProcessing(true);
    setStatusText('Re-extracting sprites...');

    try {
      // Create a map to preserve sprite names by original bounds
      const nameMap = new Map<string, string>();
      sprites.forEach(sprite => {
        const key = `${sprite.originalBounds.x},${sprite.originalBounds.y},${sprite.originalBounds.width},${sprite.originalBounds.height}`;
        nameMap.set(key, sprite.name);
      });

      // Process each source sheet
      const newSprites: ExtractedSprite[] = [];
      
      for (const sheetId of sheetsToProcess) {
        const sourceSheet = sourceSheets.find(s => s.id === sheetId);
        if (!sourceSheet) {
          console.warn(`Source sheet ${sheetId} not found, skipping...`);
          continue;
        }

        setStatusText(`Re-extracting from ${sourceSheet.name}...`);

        // Load the source image
        const img = new Image();
        img.src = sourceSheet.url;
        
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });

        // Detect sprites
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        
        if (!ctx) continue;
        
        ctx.drawImage(img, 0, 0);
        const bounds = detectSprites(ctx, img.naturalWidth, img.naturalHeight, config);
        
        if (bounds.length > 0) {
          // Extract sprites with current config
          const extracted = await extractSprites(img, bounds, config);
          
          // Map extracted sprites back to their original names
          const processedSprites = extracted.map((s, idx) => {
            const key = `${s.originalBounds.x},${s.originalBounds.y},${s.originalBounds.width},${s.originalBounds.height}`;
            const originalName = nameMap.get(key) || s.name;
            
            const spriteWithSheet = {
              ...s,
              sourceSheetId: sheetId,
              name: originalName,
              isNaming: false,
              namingStarted: false
            };
            
            return spriteWithSheet;
          });

          newSprites.push(...processedSprites);
        }
      }

      // Revoke old object URLs
      sprites.forEach(s => URL.revokeObjectURL(s.url));

      // Replace all sprites with re-extracted ones
      setSprites(newSprites);
      
      setStatusText(`Re-extracted ${newSprites.length} sprites successfully.`);
    } catch (error) {
      console.error('Failed to re-extract sprites:', error);
      alert('Failed to re-extract sprites. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileSelect = (selectedFiles: File[]) => {
    processFiles(selectedFiles);
  };

  const handleReset = () => {
    setShowClearConfirm(true);
  };

  const confirmClearAll = async () => {
    sprites.forEach(s => URL.revokeObjectURL(s.url));
    sourceSheets.forEach(s => URL.revokeObjectURL(s.url));
    setSprites([]);
    setSourceSheets([]);
    setIsProcessing(false);
    setSearchQuery('');
    setRateLimitHit(false);
    setShowClearConfirm(false);
    
    // Clear cache
    try {
      await clearCache();
    } catch (error) {
      console.error('Failed to clear cache:', error);
    }
  };

  const removeSprite = (id: string) => {
    setSprites(prev => {
      const target = prev.find(s => s.id === id);
      if (target) {
        URL.revokeObjectURL(target.url);
      }
      return prev.filter(s => s.id !== id);
    });
  };

  const confirmDeleteSprite = () => {
    if (spriteToDelete) {
      removeSprite(spriteToDelete);
      setSpriteToDelete(null);
    }
  };

  const removeSourceSheet = (id: string) => {
     setSourceSheets(prev => {
      const target = prev.find(s => s.id === id);
      if (target) {
        URL.revokeObjectURL(target.url);
      }
      return prev.filter(s => s.id !== id);
     });
  };

  const startEditing = (sprite: ExtractedSprite) => {
    setEditingId(sprite.id);
    setEditNameValue(sprite.name);
  };

  const saveName = (id: string) => {
    if (editNameValue.trim()) {
      setSprites(prev => prev.map(s => s.id === id ? { ...s, name: editNameValue.trim() } : s));
    }
    setEditingId(null);
    setEditNameValue('');
  };

  const handleKeyDown = (e: React.KeyboardEvent, id: string) => {
    if (e.key === 'Enter') saveName(id);
    if (e.key === 'Escape') setEditingId(null);
  };

  const downloadSprite = (sprite: ExtractedSprite) => {
    const a = document.createElement('a');
    a.href = sprite.url;
    a.download = `${sprite.name || 'sprite'}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleStartCleanup = (spriteId: string) => {
    setEditingSpriteId(spriteId);
    setCleanupBg(previewBg); // Use current preview background as default
  };

  const handleSaveCleanup = (spriteId: string, newBlob: Blob) => {
    setSprites(prev => {
      const sprite = prev.find(s => s.id === spriteId);
      if (!sprite) return prev;

      // Revoke old object URL
      URL.revokeObjectURL(sprite.url);

      // Create new object URL from cleaned blob
      const newUrl = URL.createObjectURL(newBlob);

      // Update sprite with new blob and URL
      return prev.map(s => 
        s.id === spriteId 
          ? { ...s, blob: newBlob, url: newUrl }
          : s
      );
    });

    setEditingSpriteId(null);
  };

  const handleCancelCleanup = () => {
    setEditingSpriteId(null);
  };

  const downloadAllZip = async () => {
    if (sprites.length === 0) return;
    
    const zip = new JSZip();
    const nameCounts: Record<string, number> = {};
    const listToDownload = searchQuery ? filteredSprites : sprites;
    
    listToDownload.forEach((sprite) => {
      let fileName = sprite.name || 'sprite';
      if (nameCounts[fileName]) {
        nameCounts[fileName]++;
        fileName = `${fileName}-${nameCounts[fileName]}`;
      } else {
        nameCounts[fileName] = 1;
      }
      zip.file(`${fileName}.png`, sprite.blob);
    });

    const content = await zip.generateAsync({ type: "blob" });
    const zipUrl = URL.createObjectURL(content);
    
    const a = document.createElement('a');
    a.href = zipUrl;
    a.download = `sprites_collection_${Date.now()}.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(zipUrl);
  };

  const generateSpriteSheets = async () => {
    setIsGeneratingSheet(true);
    const listToProcess = searchQuery ? filteredSprites : sprites;
    
    if (listToProcess.length === 0) {
      setIsGeneratingSheet(false);
      return;
    }

    const { cellWidth, cellHeight, maxPerSheet } = sheetConfig;
    const chunks: ExtractedSprite[][] = [];
    
    for (let i = 0; i < listToProcess.length; i += maxPerSheet) {
      chunks.push(listToProcess.slice(i, i + maxPerSheet));
    }

    const zip = new JSZip();
    let singleBlob: Blob | null = null;

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const count = chunk.length;
      
      const cols = Math.ceil(Math.sqrt(count));
      const rows = Math.ceil(count / cols);
      
      const canvas = document.createElement('canvas');
      canvas.width = cols * cellWidth;
      canvas.height = rows * cellHeight;
      const ctx = canvas.getContext('2d');

      if (ctx) {
        for (let j = 0; j < count; j++) {
          const sprite = chunk[j];
          const col = j % cols;
          const row = Math.floor(j / cols);
          const dx = col * cellWidth;
          const dy = row * cellHeight;

          const img = new Image();
          img.src = sprite.url;
          await new Promise(resolve => { img.onload = resolve; });
          
          ctx.drawImage(img, 0, 0, sprite.width, sprite.height, dx, dy, cellWidth, cellHeight);
        }

        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
        if (blob) {
           if (chunks.length === 1) singleBlob = blob;
           zip.file(`sheet_${i + 1}.png`, blob);
        }
      }
    }

    if (chunks.length === 1 && singleBlob) {
       const url = URL.createObjectURL(singleBlob);
       const a = document.createElement('a');
       a.href = url;
       a.download = `sprite_sheet_${Date.now()}.png`;
       document.body.appendChild(a);
       a.click();
       document.body.removeChild(a);
       URL.revokeObjectURL(url);
    } else {
      const content = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(content);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sprite_sheets_${Date.now()}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    setIsGeneratingSheet(false);
    setShowSheetModal(false);
  };

  const randomizeSprites = () => {
    setSprites(prev => {
      const shuffled = [...prev];
      // Fisher-Yates shuffle algorithm
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
      }
      return shuffled;
    });
  };

  // Drag and drop handlers
  const handleDragStart = (e: React.DragEvent, spriteId: string) => {
    setDraggedId(spriteId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/html', spriteId);
  };

  const handleDragOver = (e: React.DragEvent, spriteId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (draggedId && draggedId !== spriteId) {
      setDragOverId(spriteId);
    }
  };

  const handleDragLeave = () => {
    setDragOverId(null);
  };

  const handleDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }

    setSprites(prev => {
      const newSprites = [...prev];
      const draggedIndex = newSprites.findIndex(s => s.id === draggedId);
      const targetIndex = newSprites.findIndex(s => s.id === targetId);

      if (draggedIndex === -1 || targetIndex === -1) return prev;

      // Remove dragged item and insert at target position
      const [draggedItem] = newSprites.splice(draggedIndex, 1);
      newSprites.splice(targetIndex, 0, draggedItem);

      return newSprites;
    });

    setDraggedId(null);
    setDragOverId(null);
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDragOverId(null);
  };

  // Merge handlers
  const startPreExtractionMerge = async (sheetId: string) => {
    const sheet = sourceSheets.find(s => s.id === sheetId);
    if (!sheet) return;

    // Check if there are already extracted sprites for this sheet
    const existingSprites = sprites.filter(s => s.sourceSheetId === sheetId);
    
    let bounds: BoundingBox[];
    
    if (existingSprites.length > 0) {
      // Use the originalBounds from existing sprites (preserves previous merges)
      bounds = existingSprites.map(s => s.originalBounds);
    } else {
      // No existing sprites, detect from source sheet
      const img = new Image();
      img.src = sheet.url;
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
      });

      const canvas = document.createElement('canvas');
      canvas.width = sheet.width;
      canvas.height = sheet.height;
      const ctx = canvas.getContext('2d');
      
      if (!ctx) return;
      
      ctx.drawImage(img, 0, 0);
      bounds = detectSprites(ctx, sheet.width, sheet.height, config);
    }
    
    setPreExtractionBounds(bounds);
    setMergeSheetId(sheetId);
    setMergeMode('pre-extraction');
    setSelectedForMerge([]);
  };

  const startPostExtractionMerge = (sheetId: string) => {
    setMergeSheetId(sheetId);
    setMergeMode('post-extraction');
    setSelectedForMerge([]);
  };

  const handleMergeSelectionChange = (ids: string[]) => {
    setSelectedForMerge(ids);
  };


  const approveMerge = async (name: string, removeIndividual: boolean) => {
    if (!mergeSheetId || selectedForMerge.length < 2) return;

    if (mergeMode === 'pre-extraction') {
      // Get selected boxes and create merged box
      const selectedIndices = selectedForMerge.map(id => parseInt(id.replace('box-', '')));
      const selectedBoxes = selectedIndices.map(idx => preExtractionBounds[idx]).filter(Boolean);
      const mergedBox = mergeBoundingBoxes(selectedBoxes);
      
      const sheet = sourceSheets.find(s => s.id === mergeSheetId);
      if (!sheet) return;

      const img = new Image();
      img.src = sheet.url;
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
      });

      if (removeIndividual) {
        // Get existing sprites from this sheet
        const existingSprites = sprites.filter(s => s.sourceSheetId === mergeSheetId);
        
        // Create a set of selected box keys for quick lookup
        const selectedBoxKeys = new Set(
          selectedBoxes.map(box => `${box.x},${box.y},${box.width},${box.height}`)
        );
        
        // Find sprites that match the selected boxes (these will be removed)
        const spritesToRemove = existingSprites.filter(sprite => {
          const key = `${sprite.originalBounds.x},${sprite.originalBounds.y},${sprite.originalBounds.width},${sprite.originalBounds.height}`;
          return selectedBoxKeys.has(key);
        });
        const spriteIdsToRemove = new Set(spritesToRemove.map(s => s.id));
        
        // Remove only the selected sprites (don't re-extract the remaining ones to avoid duplication)
        setSprites(prev => prev.filter(s => !spriteIdsToRemove.has(s.id)));
        
        // Extract only the merged box (not all remaining boxes to avoid duplication)
        const extracted = await extractSprites(img, [mergedBox], config);
        if (extracted.length > 0) {
          const mergedSprite: ExtractedSprite = {
            ...extracted[0],
            sourceSheetId: mergeSheetId,
            name,
            isNaming: false
          };
          setSprites(prev => [...prev, mergedSprite]);
        }
      } else {
        // Keep all existing sprites, just add the merged sprite
        const extracted = await extractSprites(img, [mergedBox], config);
        if (extracted.length > 0) {
          const mergedSprite: ExtractedSprite = {
            ...extracted[0],
            sourceSheetId: mergeSheetId,
            name,
            isNaming: false
          };
          setSprites(prev => [...prev, mergedSprite]);
        }
      }
    } else if (mergeMode === 'post-extraction') {
      // Get selected sprites
      const selectedSprites = sprites.filter(s => 
        selectedForMerge.includes(s.id) && s.sourceSheetId === mergeSheetId
      );
      
      const sheet = sourceSheets.find(s => s.id === mergeSheetId);
      if (!sheet) return;

      const img = new Image();
      img.src = sheet.url;
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = reject;
      });

      const merged = await mergeSprites(img, selectedSprites, config, mergeSheetId);
      
      const mergedSprite: ExtractedSprite = {
        ...merged,
        name
      };

      if (removeIndividual) {
        // Remove selected sprites and add merged sprite
        setSprites(prev => {
          const filtered = prev.filter(s => !selectedForMerge.includes(s.id));
          return [...filtered, mergedSprite];
        });
      } else {
        // Just add merged sprite without removing individual ones
        setSprites(prev => [...prev, mergedSprite]);
      }
    }

    // Cleanup
    cancelMerge();
  };

  const cancelMerge = () => {
    setMergeMode(null);
    setMergeSheetId(null);
    setSelectedForMerge([]);
    setMergePreview(null);
    setPreExtractionBounds([]);
    if (mergePreview) {
      URL.revokeObjectURL(mergePreview.url);
    }
  };

  // Generate preview when selection changes
  useEffect(() => {
    if (selectedForMerge.length >= 2 && mergeMode && mergeSheetId) {
      const generate = async () => {
        if (!mergeSheetId) return;

        const sheet = sourceSheets.find(s => s.id === mergeSheetId);
        if (!sheet) return;

        const img = new Image();
        img.src = sheet.url;
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });

        if (mergeMode === 'pre-extraction') {
          // Merge bounding boxes
          const selectedBoxes = selectedForMerge
            .map(id => {
              const idx = parseInt(id.replace('box-', ''));
              return preExtractionBounds[idx];
            })
            .filter(Boolean);
          
          if (selectedBoxes.length < 2) return;

          const mergedBox = mergeBoundingBoxes(selectedBoxes);
          const extracted = await extractSprites(img, [mergedBox], config);
          
          if (extracted.length > 0) {
            if (mergePreview) {
              URL.revokeObjectURL(mergePreview.url);
            }
            setMergePreview({
              url: extracted[0].url,
              blob: extracted[0].blob
            });
          }
        } else if (mergeMode === 'post-extraction') {
          // Merge extracted sprites
          const selectedSprites = sprites.filter(s => 
            selectedForMerge.includes(s.id) && s.sourceSheetId === mergeSheetId
          );
          
          if (selectedSprites.length < 2) return;

          const merged = await mergeSprites(img, selectedSprites, config, mergeSheetId);
          if (mergePreview) {
            URL.revokeObjectURL(mergePreview.url);
          }
          setMergePreview({
            url: merged.url,
            blob: merged.blob
          });
        }
      };
      generate();
    } else {
      if (mergePreview) {
        URL.revokeObjectURL(mergePreview.url);
      }
      setMergePreview(null);
    }
  }, [selectedForMerge, mergeMode, mergeSheetId, preExtractionBounds, sprites, sourceSheets, config]);

  const filteredSprites = sprites.filter(s => 
    s.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const getBgClass = () => {
    switch (previewBg) {
      case 'dark': return 'bg-slate-900';
      case 'light': return 'bg-white';
      default: return 'bg-[url(https://grainy-gradients.vercel.app/noise.svg)] bg-slate-800/50';
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-indigo-500/30">
      
      {/* Settings Modal */}
      {showSetupModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/90 backdrop-blur-md">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 w-full max-w-lg shadow-2xl space-y-6 animate-in zoom-in-95 duration-500">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-bold text-white flex items-center gap-3">
                <Settings className="w-6 h-6 text-slate-400" />
                Configuration
              </h2>
               <button 
                  onClick={() => setShowSetupModal(false)}
                  className="p-1 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
            </div>

            {/* Tabs */}
            <div className="flex p-1 bg-slate-950 rounded-lg border border-slate-800">
              <button 
                onClick={() => setActiveSettingsTab('ai')}
                className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${activeSettingsTab === 'ai' ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}
              >
                AI Intelligence
              </button>
              <button 
                onClick={() => setActiveSettingsTab('output')}
                className={`flex-1 py-2 text-sm font-medium rounded-md transition-all ${activeSettingsTab === 'output' ? 'bg-slate-800 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}
              >
                Output Config
              </button>
            </div>
            
            <div className="pt-2">
              {/* AI TAB */}
              {activeSettingsTab === 'ai' && (
                <div className="space-y-6 animate-in fade-in slide-in-from-left-4 duration-300">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-300">Gemini API Key (Optional)</label>
                    <div className="relative">
                      <Key className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                      <input 
                        type="password" 
                        placeholder="Enter your API Key..." 
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-10 pr-4 py-3 text-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all"
                      />
                    </div>
                    <div className="flex justify-between items-start">
                      <p className="text-xs text-slate-500">
                        Required only for AI naming features. Stored locally in browser.
                      </p>
                      {localStorage.getItem('gemini_api_key') && (
                        <button 
                          onClick={handleForgetApiKey}
                          className="text-xs text-red-400 hover:text-red-300 flex items-center gap-1 transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                          Forget Key
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3">
                    <label className="flex items-start space-x-3 p-3 bg-slate-950/50 border border-slate-800 rounded-lg cursor-pointer hover:bg-slate-800/50 transition-colors">
                      <div className="relative flex items-center pt-0.5">
                        <input
                          type="checkbox"
                          checked={isPaidTier}
                          onChange={(e) => setIsPaidTier(e.target.checked)}
                          className="w-4 h-4 bg-slate-900 border-slate-700 rounded text-indigo-600 focus:ring-indigo-500 focus:ring-offset-slate-900"
                        />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 text-sm font-medium text-white">
                          <Zap className={`w-3 h-3 ${isPaidTier ? 'text-yellow-400' : 'text-slate-500'}`} />
                          Paid Plan (Turbo Mode)
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Uncheck for Free Tier (~15 requests/minute). Checked allows faster processing.
                        </p>
                      </div>
                    </label>

                    <label className="flex items-start space-x-3 p-3 bg-slate-950/50 border border-slate-800 rounded-lg cursor-pointer hover:bg-slate-800/50 transition-colors">
                      <div className="relative flex items-center pt-0.5">
                        <input
                          type="checkbox"
                          checked={autoNameOnUpload}
                          onChange={(e) => setAutoNameOnUpload(e.target.checked)}
                          className="w-4 h-4 bg-slate-900 border-slate-700 rounded text-indigo-600 focus:ring-indigo-500 focus:ring-offset-slate-900"
                        />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center gap-2 text-sm font-medium text-white">
                          <Sparkles className={`w-3 h-3 ${autoNameOnUpload ? 'text-yellow-400' : 'text-slate-500'}`} />
                          Auto-Name New Uploads
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Automatically start AI naming when sprites are detected and converted.
                        </p>
                      </div>
                    </label>
                  </div>
                </div>
              )}

              {/* OUTPUT TAB */}
              {activeSettingsTab === 'output' && (
                <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                  <div className="space-y-4">
                     <div>
                       <h3 className="text-sm font-medium text-slate-300 mb-3">Quick Presets</h3>
                       <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                         {PRESETS.map((preset) => (
                           <button
                            key={preset.name}
                            onClick={() => setConfig({ ...config, outputSize: preset.size, padding: preset.padding })}
                            className={`
                              px-2 py-2 rounded-lg border text-xs font-medium transition-all
                              ${config.outputSize === preset.size 
                                ? 'bg-indigo-600 border-indigo-500 text-white shadow-lg shadow-indigo-500/20' 
                                : 'bg-slate-950 border-slate-700 text-slate-400 hover:bg-slate-800 hover:text-white'}
                            `}
                           >
                             <div className="font-bold">{preset.name}</div>
                             <div className="text-[10px] opacity-80">{preset.size}px</div>
                           </button>
                         ))}
                       </div>
                     </div>
                    
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <label className="text-sm font-medium text-slate-300 flex items-center gap-2">
                          <Maximize className="w-4 h-4 text-slate-500" />
                          Output Size (px)
                        </label>
                        <input 
                          type="number" 
                          value={config.outputSize}
                          onChange={(e) => setConfig({ ...config, outputSize: Number(e.target.value) })}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-4 py-3 text-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all"
                        />
                      </div>
                       <div className="space-y-2">
                        <label className="text-sm font-medium text-slate-300 flex items-center gap-2">
                          <Move className="w-4 h-4 text-slate-500" />
                          Safe Padding (px)
                        </label>
                        <input 
                          type="number" 
                          value={config.padding}
                          onChange={(e) => setConfig({ ...config, padding: Number(e.target.value) })}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-4 py-3 text-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all"
                        />
                      </div>
                    </div>

                    <div className="p-4 bg-slate-950/50 border border-slate-800 rounded-lg text-xs text-slate-400 space-y-1">
                      <p>All detected sprites will be converted to square PNGs with transparency.</p>
                      <p>Current: <span className="text-indigo-400 font-mono">{config.outputSize}x{config.outputSize}px</span> with <span className="text-indigo-400 font-mono">{config.padding}px</span> padding.</p>
                    </div>

                    {sourceSheets.length > 0 && (
                      <div className="pt-2 border-t border-slate-800">
                        <button
                          onClick={() => {
                            reExtractAllSprites();
                            setShowSetupModal(false);
                          }}
                          disabled={isProcessing}
                          className="w-full px-4 py-2.5 rounded-lg font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/20 transition-all hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                        >
                          <RefreshCw className={`w-4 h-4 ${isProcessing ? 'animate-spin' : ''}`} />
                          Re-extract All Sprites with Current Config
                        </button>
                        <p className="text-xs text-slate-500 mt-2 text-center">
                          Re-extract all sprites from source sheets using the current output size and padding settings. Sprite names will be preserved when possible.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-800 flex justify-end">
              <button 
                onClick={saveSettings}
                className="w-full sm:w-auto px-6 py-3 rounded-lg font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/20 transition-all hover:-translate-y-0.5 active:translate-y-0"
              >
                Save & Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="border-b border-slate-800 bg-slate-900/50 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-indigo-600 rounded-lg shadow-lg shadow-indigo-500/30">
              <Scissors className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-xl font-bold bg-gradient-to-r from-indigo-400 to-cyan-400 bg-clip-text text-transparent">
              Sprite Manager
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {/* Info Button */}
            <button
              onClick={() => setShowInfoModal(true)}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
              title="View features and help"
            >
              <Info className="w-5 h-5" />
            </button>
            
            {/* Output Config Badge */}
            <button
              onClick={() => { setActiveSettingsTab('output'); setShowSetupModal(true); }}
              className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border bg-slate-800/30 border-slate-700 text-slate-400 hover:text-white hover:bg-slate-800 transition-all mr-2"
              title="Current Output Settings"
            >
              <Maximize className="w-3 h-3" />
              <span className="font-mono">{config.outputSize}px</span>
              <span className="w-px h-3 bg-slate-700 mx-1"></span>
              <span className="opacity-70">Pad: {config.padding}</span>
            </button>

            {/* Global AI Toggle */}
            {apiKey && (
              <button
                onClick={() => setAiEnabled(!aiEnabled)}
                className={`
                  flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium border transition-all mr-2
                  ${aiEnabled 
                    ? 'bg-indigo-500/10 border-indigo-500/50 text-indigo-400 hover:bg-indigo-500/20' 
                    : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:text-slate-300'}
                `}
                title={aiEnabled ? "New uploads will be named by AI" : "AI naming disabled for new uploads (Manual only)"}
              >
                <Sparkles className={`w-3 h-3 ${aiEnabled ? 'text-yellow-400 fill-yellow-400/20' : ''}`} />
                <span className="hidden sm:inline">Auto-Name {aiEnabled ? 'On' : 'Off'}</span>
              </button>
            )}

            <button 
               onClick={() => { setActiveSettingsTab('ai'); setShowSetupModal(true); }}
               className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
               title="Settings"
            >
              <Settings className="w-5 h-5" />
            </button>
            {sprites.length > 0 && (
              <button 
                onClick={handleReset}
                className="flex items-center space-x-2 text-sm font-medium text-slate-400 hover:text-white transition-colors hover:bg-slate-800 px-3 py-1.5 rounded-lg"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Clear All</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        
        {/* Rate Limit Warning */}
        {rateLimitHit && (
          <div className="mb-8 p-4 bg-yellow-500/10 border border-yellow-500/20 rounded-xl flex items-center gap-3 text-yellow-200 animate-in slide-in-from-top-4">
            <AlertCircle className="w-5 h-5 flex-shrink-0" />
            <div className="flex-1 text-sm">
              <p className="font-medium">API Rate limit reached.</p>
              <p className="opacity-80">You are likely on the Free Tier. Switch to "Free Tier" mode in settings for automatic throttling, or wait a minute.</p>
            </div>
            <button 
              onClick={() => { setActiveSettingsTab('ai'); setShowSetupModal(true); }}
              className="text-xs bg-yellow-500/20 hover:bg-yellow-500/30 px-3 py-1.5 rounded-lg transition-colors"
            >
              Open Settings
            </button>
          </div>
        )}

        {/* Initial State: Upload */}
        {sourceSheets.length === 0 && !isProcessing && !isLoadingCache && (
          <div className="max-w-2xl mx-auto space-y-8 animate-in fade-in zoom-in-95 duration-500">
            <div className="text-center space-y-4">
              <h2 className="text-3xl sm:text-4xl font-bold text-white">
                Turn Images into Named Sprites
              </h2>
              <p className="text-slate-400 text-lg">
                Upload any image or sprite sheet. We'll detect, extract, center, and {aiEnabled ? 'use AI to automatically name' : 'organize'} every sprite for you.
              </p>
            </div>
            <Dropzone onFileSelect={handleFileSelect} isProcessing={isProcessing} />
            
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 text-center text-sm text-slate-500 mt-12">
              <div className="flex flex-col items-center space-y-2">
                <div className={`p-3 rounded-full border border-slate-800 ${aiEnabled ? 'bg-slate-900' : 'bg-slate-900/50 opacity-50'}`}>
                  <Sparkles className={`w-5 h-5 ${aiEnabled ? 'text-yellow-500' : 'text-slate-600'}`} />
                </div>
                <p>{aiEnabled ? 'AI Auto-Naming Active' : 'AI Naming Disabled'}</p>
              </div>
              <div className="flex flex-col items-center space-y-2">
                <div className="p-3 bg-slate-900 rounded-full border border-slate-800">
                  <Layers className="w-5 h-5 text-indigo-500" />
                </div>
                <p>Image to Sprite</p>
              </div>
              <div className="flex flex-col items-center space-y-2">
                <div className="p-3 bg-slate-900 rounded-full border border-slate-800">
                  <LucideImage className="w-5 h-5 text-cyan-500" />
                </div>
                <p>{config.outputSize}px Centered PNGs</p>
              </div>
            </div>
          </div>
        )}

        {/* Processing State */}
        {isProcessing && (
          <ProcessingStatus status={statusText} />
        )}

        {/* Results State */}
        {!isProcessing && !isLoadingCache && (sourceSheets.length > 0 || sprites.length > 0) && (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-8 duration-700">
            
            {/* 1. Source Sheets Section */}
            {sourceSheets.length > 0 && (
            <div className="bg-slate-900/50 border border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-400 uppercase tracking-wider">Source Sheets</h3>
                <label className="cursor-pointer flex items-center space-x-2 text-xs font-medium text-indigo-400 hover:text-indigo-300 transition-colors bg-indigo-500/10 px-3 py-1.5 rounded-lg hover:bg-indigo-500/20">
                  <Plus className="w-3 h-3" />
                  <span>Add Sheet</span>
                  <input 
                    type="file" 
                    multiple 
                    accept="image/*" 
                    className="hidden" 
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        processFiles(Array.from(e.target.files));
                      }
                    }}
                  />
                </label>
              </div>
              
              <div className="flex space-x-4 overflow-x-auto pb-2 scrollbar-thin pt-2">
                {sourceSheets.map(sheet => (
                  <div key={sheet.id} className="relative group flex-shrink-0 pt-2 pr-2">
                    <div className="relative w-32 h-32 rounded-lg overflow-hidden border border-slate-700 bg-[url('https://grainy-gradients.vercel.app/noise.svg')] bg-slate-800">
                      <img 
                        src={sheet.url} 
                        alt={sheet.name} 
                        className="w-full h-full object-contain opacity-75 group-hover:opacity-100 transition-opacity"
                      />
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity bg-black/50 rounded-lg mt-2 mr-2">
                      <button 
                        onClick={() => startPreExtractionMerge(sheet.id)}
                        className="px-2 py-1 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium rounded transition-colors"
                        title="Merge elements before extraction"
                      >
                        Merge
                      </button>
                    </div>
                    <button 
                      onClick={() => removeSourceSheet(sheet.id)}
                      className="absolute top-0 right-0 p-1 bg-red-500 text-white rounded-full shadow-md opacity-0 group-hover:opacity-100 transition-all transform scale-90 hover:scale-100 z-20"
                      title="Remove sheet"
                    >
                      <X className="w-3 h-3" />
                    </button>
                    <p className="mt-2 text-xs text-slate-500 truncate w-32">{sheet.name}</p>
                  </div>
                ))}
              </div>
            </div>
            )}

            {/* 2. Toolbar & Controls */}
            <div className="sticky top-20 z-40 bg-slate-950/80 backdrop-blur-xl border-y border-slate-800/50 py-4 -mx-4 px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row gap-4 items-center justify-between">
              
              {/* Left: Total Count & Search */}
              <div className="flex items-center gap-4 w-full sm:w-auto">
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20">
                  <Layers className="w-4 h-4 text-indigo-400" />
                  <span className="text-sm font-medium text-slate-300">
                    <span className="text-indigo-400 font-bold">{sprites.length}</span> sprite{sprites.length !== 1 ? 's' : ''}
                  </span>
                </div>
                <div className="relative flex-1 sm:w-72">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
                  <input 
                    type="text" 
                    placeholder="Filter sprites (e.g., sword)..." 
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 text-slate-200 text-sm rounded-lg pl-9 pr-4 py-2 focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none transition-all"
                  />
                </div>
              </div>

              {/* Center: Background Toggle */}
              <div className="flex items-center bg-slate-900 rounded-lg p-1 border border-slate-800">
                <button 
                  onClick={() => setPreviewBg('checkered')}
                  className={`p-1.5 rounded-md transition-all ${previewBg === 'checkered' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}
                  title="Checkered Background"
                >
                  <Grid className="w-4 h-4" />
                </button>
                <button 
                  onClick={() => setPreviewBg('dark')}
                  className={`p-1.5 rounded-md transition-all ${previewBg === 'dark' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}
                  title="Dark Background"
                >
                  <Moon className="w-4 h-4" />
                </button>
                <button 
                  onClick={() => setPreviewBg('light')}
                  className={`p-1.5 rounded-md transition-all ${previewBg === 'light' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-500 hover:text-slate-300'}`}
                  title="Light Background"
                >
                  <Sun className="w-4 h-4" />
                </button>
              </div>

              {/* Right: Action Buttons */}
              <div className="flex space-x-2 w-full sm:w-auto">
                <button
                  onClick={randomizeSprites}
                  disabled={sprites.length === 0}
                  className="flex-1 sm:flex-none flex items-center justify-center space-x-2 bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded-lg font-medium border border-slate-700 transition-all hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:cursor-not-allowed"
                  title="Randomize sprite order"
                >
                  <Shuffle className="w-4 h-4" />
                  <span className="hidden sm:inline">Shuffle</span>
                </button>

                 <button
                  onClick={() => setShowSheetModal(true)}
                  disabled={sprites.length === 0}
                  className="flex-1 sm:flex-none flex items-center justify-center space-x-2 bg-slate-800 hover:bg-slate-700 text-white px-4 py-2 rounded-lg font-medium border border-slate-700 transition-all hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <LayoutGrid className="w-4 h-4" />
                  <span className="hidden sm:inline">Generate Sheet</span>
                </button>

                <button
                  onClick={downloadAllZip}
                  disabled={sprites.length === 0}
                  className="flex-1 sm:flex-none flex items-center justify-center space-x-2 bg-indigo-600 hover:bg-indigo-500 text-white px-6 py-2 rounded-lg font-medium shadow-lg shadow-indigo-500/20 transition-all hover:-translate-y-0.5 active:translate-y-0 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Download className="w-4 h-4" />
                  <span>Download All</span>
                </button>
              </div>
            </div>

            {/* 3. Sprite Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
              {filteredSprites.map((sprite, index) => {
                // Find the actual index in the full sprites array
                const actualIndex = sprites.findIndex(s => s.id === sprite.id);
                const displayNumber = actualIndex !== -1 ? actualIndex + 1 : index + 1;
                
                return (
                <div 
                  key={sprite.id} 
                  onDragOver={(e) => {
                    e.preventDefault();
                    handleDragOver(e, sprite.id);
                  }}
                  onDragLeave={handleDragLeave}
                  onDrop={(e) => handleDrop(e, sprite.id)}
                  className={`group relative bg-slate-900 border rounded-xl overflow-hidden transition-all duration-300 ${
                    draggedId === sprite.id 
                      ? 'opacity-50 border-indigo-500 scale-95' 
                      : dragOverId === sprite.id
                      ? 'border-indigo-500 shadow-lg shadow-indigo-500/20 scale-105'
                      : 'border-slate-800 hover:border-indigo-500/50 hover:shadow-lg hover:shadow-indigo-500/10'
                  }`}
                >
                  {/* Number Badge */}
                  <div className="absolute top-2 left-2 z-30 flex items-center gap-1">
                    <div className={`px-2 py-1 rounded-md text-xs font-bold shadow-xl ${
                      previewBg === 'light' 
                        ? 'bg-black text-white border-2 border-white/40' 
                        : previewBg === 'dark'
                        ? 'bg-white text-slate-900 border-2 border-slate-700/60'
                        : 'bg-white/95 text-slate-900 border-2 border-slate-800/50'
                    }`}>
                      #{displayNumber}
                    </div>
                  </div>

                  {/* Download Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      downloadSprite(sprite);
                    }}
                    className={`absolute top-2 right-2 z-20 p-1.5 bg-slate-800/90 text-slate-400 rounded transition-all hover:bg-slate-700 hover:text-green-400 ${
                      draggedId === sprite.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                    title="Download sprite"
                  >
                    <Download className="w-3 h-3" />
                  </button>

                  {/* Delete Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setSpriteToDelete(sprite.id);
                    }}
                    className="absolute top-12 left-2 z-10 p-1.5 bg-red-500/90 text-white rounded-full shadow-sm opacity-0 group-hover:opacity-100 transition-all hover:bg-red-500 hover:scale-110"
                    title="Delete sprite"
                  >
                    <X className="w-3 h-3" />
                  </button>

                  {/* Cleanup Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleStartCleanup(sprite.id);
                    }}
                    className="absolute top-12 right-2 z-10 p-1.5 bg-indigo-500/90 text-white rounded-full shadow-sm opacity-0 group-hover:opacity-100 transition-all hover:bg-indigo-500 hover:scale-110"
                    title="Cleanup sprite (erase unwanted parts)"
                  >
                    <Eraser className="w-3 h-3" />
                  </button>

                  {/* Image Area - Draggable */}
                  <div 
                    draggable
                    onDragStart={(e) => handleDragStart(e, sprite.id)}
                    onDragEnd={handleDragEnd}
                    className={`aspect-square w-full relative cursor-grab active:cursor-grabbing overflow-hidden ${getBgClass()}`}
                  >
                    <div className={`absolute inset-0 flex items-center justify-center p-4 transition-transform duration-300 group-hover:scale-110`}>
                      <img 
                        src={sprite.url} 
                        alt={sprite.name} 
                        className="w-auto h-auto max-w-[calc(100%-2rem)] max-h-[calc(100%-2rem)] object-contain drop-shadow-sm pointer-events-none"
                        loading="lazy"
                        draggable="false"
                      />
                    </div>
                  </div>

                  {/* Footer / Info */}
                  <div className="p-3 border-t border-slate-800 bg-slate-900">
                    <div className="flex items-center justify-between min-h-[1.5rem]">
                      {editingId === sprite.id ? (
                        <div className="flex items-center flex-1 min-w-0 space-x-1">
                          <input
                            type="text"
                            value={editNameValue}
                            onChange={(e) => setEditNameValue(e.target.value)}
                            onKeyDown={(e) => handleKeyDown(e, sprite.id)}
                            onBlur={() => saveName(sprite.id)}
                            autoFocus
                            className="w-full bg-slate-800 border-none text-xs text-white rounded px-1 py-0.5 focus:ring-1 focus:ring-indigo-500 outline-none"
                          />
                          <button onClick={() => saveName(sprite.id)} className="text-green-400 hover:text-green-300">
                            <Check className="w-3 h-3" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between w-full group/name">
                          <div className="flex items-center space-x-2 min-w-0">
                            {sprite.isNaming ? (
                              <span className="relative flex h-2 w-2">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-indigo-400 opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-indigo-500"></span>
                              </span>
                            ) : (
                              <FileImage className="w-3 h-3 text-slate-500 flex-shrink-0" />
                            )}
                            <span 
                              className={`text-xs font-medium truncate ${sprite.isNaming ? 'text-slate-500 italic' : 'text-slate-300'}`}
                              title={sprite.name}
                            >
                              {sprite.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-1">
                            <button 
                              onClick={() => startEditing(sprite)}
                              className="opacity-0 group-hover/name:opacity-100 text-slate-500 hover:text-indigo-400 transition-opacity p-1"
                              title="Rename"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            {/* Manual AI Trigger Button */}
                            <button 
                              onClick={() => handleManualAiNaming(sprite.id)}
                              className="opacity-0 group-hover/name:opacity-100 text-slate-500 hover:text-yellow-400 transition-opacity p-1"
                              title="Regenerate Name with AI"
                              disabled={sprite.isNaming}
                            >
                              <Sparkles className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                    <div className="mt-1 flex justify-between items-center text-[10px] text-slate-600 font-mono">
                      <span>{sprite.width}x{sprite.height}px</span>
                      <span>PNG</span>
                    </div>
                  </div>
                </div>
                );
              })}
            </div>
            
            {filteredSprites.length === 0 && searchQuery && (
              <div className="text-center py-20">
                <Search className="w-12 h-12 text-slate-700 mx-auto mb-4" />
                <p className="text-slate-400 text-lg">No sprites found matching "{searchQuery}"</p>
                <button 
                  onClick={() => setSearchQuery('')}
                  className="mt-2 text-indigo-400 hover:text-indigo-300 text-sm"
                >
                  Clear search
                </button>
              </div>
            )}
          </div>
        )}

        {/* Delete Sprite Confirmation Modal */}
        {spriteToDelete && (() => {
          const sprite = sprites.find(s => s.id === spriteToDelete);
          if (!sprite) return null;
          
          return (
            <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 backdrop-blur-sm">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-6">
                <div className="flex items-center justify-between">
                  <h3 className="text-xl font-bold text-white flex items-center gap-2">
                    <AlertCircle className="w-5 h-5 text-yellow-400" />
                    Delete Sprite?
                  </h3>
                  <button 
                    onClick={() => setSpriteToDelete(null)}
                    className="p-1 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-4">
                  <p className="text-slate-300">
                    Are you sure you want to delete this sprite? This action cannot be undone.
                  </p>
                  
                  {/* Sprite Thumbnail */}
                  <div className="p-4 bg-slate-800/50 rounded-lg text-sm text-slate-400 border border-slate-800/50">
                    <div className="flex items-center gap-4">
                      <div className="w-20 h-20 flex-shrink-0 bg-slate-900 rounded-lg overflow-hidden border border-slate-700 flex items-center justify-center">
                        <img 
                          src={sprite.url} 
                          alt={sprite.name}
                          className="w-full h-full object-contain"
                          draggable="false"
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-slate-500 mb-1">Sprite Name:</p>
                        <p className="text-indigo-400 font-bold truncate">{sprite.name}</p>
                        <p className="text-xs text-slate-500 mt-1">
                          {sprite.width}x{sprite.height}px • PNG
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    onClick={() => setSpriteToDelete(null)}
                    className="flex-1 py-2.5 rounded-lg font-medium text-slate-300 hover:bg-slate-800 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={confirmDeleteSprite}
                    className="flex-1 py-2.5 rounded-lg font-medium bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-500/20 transition-all hover:-translate-y-0.5 active:translate-y-0 flex items-center justify-center gap-2"
                  >
                    <Trash2 className="w-4 h-4" />
                    Delete
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Clear All Confirmation Modal */}
        {showClearConfirm && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-6 animate-in zoom-in-95 duration-300">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold text-white flex items-center gap-2">
                  <AlertCircle className="w-5 h-5 text-yellow-400" />
                  Clear All Images?
                </h3>
                <button 
                  onClick={() => setShowClearConfirm(false)}
                  className="p-1 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4">
                <p className="text-slate-300">
                  Are you sure you want to clear all sprites and source sheets? This action cannot be undone.
                </p>
                <div className="p-4 bg-slate-800/50 rounded-lg text-sm text-slate-400 border border-slate-800/50">
                  <p>
                    This will remove <span className="text-indigo-400 font-bold">{sprites.length}</span> sprite(s) and <span className="text-indigo-400 font-bold">{sourceSheets.length}</span> source sheet(s).
                  </p>
                  <p className="mt-2 text-xs">
                    All cached data will also be cleared from your browser.
                  </p>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setShowClearConfirm(false)}
                  className="flex-1 py-2.5 rounded-lg font-medium text-slate-300 hover:bg-slate-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmClearAll}
                  className="flex-1 py-2.5 rounded-lg font-medium bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-500/20 transition-all hover:-translate-y-0.5 active:translate-y-0 flex items-center justify-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  Clear All
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Info Modal */}
        {showInfoModal && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80" style={{ willChange: 'opacity' }}>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-3xl max-h-[90vh] shadow-2xl overflow-y-auto">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-2xl font-bold text-white flex items-center gap-3">
                  <Info className="w-6 h-6 text-indigo-400" />
                  Sprite Manager - Features & Guide
                </h2>
                <button 
                  onClick={() => setShowInfoModal(false)}
                  className="p-1 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-6 text-slate-300">
                {/* Overview */}
                <section>
                  <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                    <Scissors className="w-5 h-5 text-indigo-400" />
                    Overview
                  </h3>
                  <p className="text-sm leading-relaxed">
                    Sprite Manager automatically detects and extracts individual sprites from sprite sheets. 
                    Upload transparent PNG images, and the app will identify each sprite, extract them into 
                    centered square images, and optionally name them using AI.
                  </p>
                </section>

                {/* Getting Started */}
                <section>
                  <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                    <Plus className="w-5 h-5 text-indigo-400" />
                    Getting Started
                  </h3>
                  <ol className="list-decimal list-inside space-y-2 text-sm">
                    <li>Upload sprite sheet images using the dropzone or "Add Sheet" button</li>
                    <li>Sprites are automatically detected and extracted</li>
                    <li>Optionally enable AI naming in Settings (requires Gemini API key)</li>
                    <li>Configure output size and padding in Settings → Output Config</li>
                  </ol>
                </section>

                {/* Features */}
                <section>
                  <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                    <Zap className="w-5 h-5 text-indigo-400" />
                    Key Features
                  </h3>
                  <div className="grid md:grid-cols-2 gap-4 text-sm">
                    <div className="p-3 bg-slate-800/50 rounded-lg border border-slate-800">
                      <h4 className="font-semibold text-white mb-1 flex items-center gap-2">
                        <LucideImage className="w-4 h-4 text-indigo-400" />
                        Auto Detection
                      </h4>
                      <p className="text-slate-400">Automatically detects sprites using connected component analysis</p>
                    </div>
                    <div className="p-3 bg-slate-800/50 rounded-lg border border-slate-800">
                      <h4 className="font-semibold text-white mb-1 flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-indigo-400" />
                        AI Naming
                      </h4>
                      <p className="text-slate-400">Optional AI-powered sprite naming using Google Gemini</p>
                    </div>
                    <div className="p-3 bg-slate-800/50 rounded-lg border border-slate-800">
                      <h4 className="font-semibold text-white mb-1 flex items-center gap-2">
                        <Layers className="w-4 h-4 text-indigo-400" />
                        Merge Sprites
                      </h4>
                      <p className="text-slate-400">Combine multiple sprites before or after extraction</p>
                    </div>
                    <div className="p-3 bg-slate-800/50 rounded-lg border border-slate-800">
                      <h4 className="font-semibold text-white mb-1 flex items-center gap-2">
                        <Eraser className="w-4 h-4 text-indigo-400" />
                        Cleanup Tool
                      </h4>
                      <p className="text-slate-400">Erase unwanted parts from sprites with brush tool</p>
                    </div>
                    <div className="p-3 bg-slate-800/50 rounded-lg border border-slate-800">
                      <h4 className="font-semibold text-white mb-1 flex items-center gap-2">
                        <LayoutGrid className="w-4 h-4 text-indigo-400" />
                        Generate Sheets
                      </h4>
                      <p className="text-slate-400">Create new sprite sheets from extracted sprites</p>
                    </div>
                    <div className="p-3 bg-slate-800/50 rounded-lg border border-slate-800">
                      <h4 className="font-semibold text-white mb-1 flex items-center gap-2">
                        <Download className="w-4 h-4 text-indigo-400" />
                        Batch Download
                      </h4>
                      <p className="text-slate-400">Download all sprites as a ZIP file</p>
                    </div>
                  </div>
                </section>

                {/* How to Use */}
                <section>
                  <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                    <Settings className="w-5 h-5 text-indigo-400" />
                    How to Use
                  </h3>
                  <div className="space-y-3 text-sm">
                    <div className="p-3 bg-slate-800/50 rounded-lg border border-slate-800">
                      <h4 className="font-semibold text-white mb-2">Sprite Tiles</h4>
                      <ul className="space-y-1 text-slate-400">
                        <li>• <strong className="text-white">Drag from image area</strong> to reorder sprites</li>
                        <li>• <strong className="text-white">Click download button</strong> (top right) to download individual sprite</li>
                        <li>• <strong className="text-white">Hover over tiles</strong> to see action buttons (delete, cleanup, rename)</li>
                        <li>• <strong className="text-white">Click sprite name</strong> to rename manually</li>
                      </ul>
                    </div>
                    <div className="p-3 bg-slate-800/50 rounded-lg border border-slate-800">
                      <h4 className="font-semibold text-white mb-2">Source Sheets</h4>
                      <ul className="space-y-1 text-slate-400">
                        <li>• <strong className="text-white">Hover over sheet thumbnails</strong> to see merge options</li>
                        <li>• <strong className="text-white">Merge before extraction</strong> to combine bounding boxes</li>
                        <li>• <strong className="text-white">Merge after extraction</strong> to combine already extracted sprites</li>
                      </ul>
                    </div>
                    <div className="p-3 bg-slate-800/50 rounded-lg border border-slate-800">
                      <h4 className="font-semibold text-white mb-2">Settings</h4>
                      <ul className="space-y-1 text-slate-400">
                        <li>• <strong className="text-white">Output Config:</strong> Adjust sprite size and padding</li>
                        <li>• <strong className="text-white">Re-extract:</strong> Regenerate sprites with new settings</li>
                        <li>• <strong className="text-white">AI Intelligence:</strong> Add Gemini API key for auto-naming</li>
                      </ul>
                    </div>
                  </div>
                </section>

                {/* Tips */}
                <section>
                  <h3 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                    <AlertCircle className="w-5 h-5 text-yellow-400" />
                    Tips & Tricks
                  </h3>
                  <ul className="space-y-2 text-sm text-slate-400">
                    <li>• Use transparent PNGs for best sprite detection results</li>
                    <li>• Adjust padding in settings to control spacing around sprites</li>
                    <li>• Search bar filters sprites by name in real-time</li>
                    <li>• All data is cached locally in your browser</li>
                    <li>• Background preview options help visualize transparency</li>
                    <li>• Drag and drop works on the image area of each tile</li>
                  </ul>
                </section>
              </div>

              <div className="mt-6 pt-6 border-t border-slate-800 flex justify-end">
                <button
                  onClick={() => setShowInfoModal(false)}
                  className="px-6 py-2 rounded-lg font-medium bg-indigo-600 hover:bg-indigo-500 text-white"
                >
                  Got it!
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Merge Selector */}
        {mergeMode && mergeSheetId && (() => {
          const sheet = sourceSheets.find(s => s.id === mergeSheetId);
          if (!sheet) return null;
          
          const extractedSpritesForSheet = mergeMode === 'post-extraction' 
            ? sprites.filter(s => s.sourceSheetId === mergeSheetId)
            : [];
          
          return (
            <MergeSelector
              sourceSheet={sheet}
              mode={mergeMode}
              boundingBoxes={mergeMode === 'pre-extraction' ? preExtractionBounds : undefined}
              extractedSprites={mergeMode === 'post-extraction' ? extractedSpritesForSheet : undefined}
              selectedIds={selectedForMerge}
              onSelectionChange={handleMergeSelectionChange}
              onCancel={cancelMerge}
            />
          );
        })()}

        {/* Merge Preview */}
        {mergePreview && selectedForMerge.length >= 2 && (
          <MergePreview
            previewUrl={mergePreview.url}
            selectedCount={selectedForMerge.length}
            onApprove={approveMerge}
            onCancel={cancelMerge}
          />
        )}

        {/* Sprite Cleanup Editor */}
        {editingSpriteId && (() => {
          const sprite = sprites.find(s => s.id === editingSpriteId);
          if (!sprite) return null;
          
          return (
            <SpriteCleanupEditor
              sprite={sprite}
              background={cleanupBg}
              onBackgroundChange={setCleanupBg}
              onSave={(blob) => handleSaveCleanup(editingSpriteId, blob)}
              onCancel={handleCancelCleanup}
            />
          );
        })()}

        {/* Sprite Sheet Config Modal */}
        {showSheetModal && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-6 animate-in zoom-in-95 duration-300">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold text-white flex items-center gap-2">
                  <LayoutGrid className="w-5 h-5 text-indigo-400" />
                  Sheet Configuration
                </h3>
                <button 
                  onClick={() => setShowSheetModal(false)}
                  className="p-1 rounded-full hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                   <div className="space-y-2">
                    <label className="text-xs font-medium text-slate-400 uppercase">Cell Width (px)</label>
                    <input 
                      type="number"
                      min="16"
                      max="1024"
                      value={sheetConfig.cellWidth}
                      onChange={(e) => setSheetConfig({...sheetConfig, cellWidth: Number(e.target.value)})}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-medium text-slate-400 uppercase">Cell Height (px)</label>
                    <input 
                      type="number"
                      min="16"
                      max="1024"
                      value={sheetConfig.cellHeight}
                      onChange={(e) => setSheetConfig({...sheetConfig, cellHeight: Number(e.target.value)})}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none"
                    />
                  </div>
                </div>
                
                <div className="space-y-2">
                   <label className="text-xs font-medium text-slate-400 uppercase">Sprites Per Sheet</label>
                    <input 
                      type="number"
                      min="1"
                      max="500"
                      value={sheetConfig.maxPerSheet}
                      onChange={(e) => setSheetConfig({...sheetConfig, maxPerSheet: Number(e.target.value)})}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none"
                    />
                </div>

                <div className="p-4 bg-slate-800/50 rounded-lg text-sm text-slate-400 border border-slate-800/50">
                  <p>
                    This will create <span className="text-indigo-400 font-bold">{Math.ceil((searchQuery ? filteredSprites.length : sprites.length) / sheetConfig.maxPerSheet)}</span> sheet(s).
                  </p>
                  <p className="mt-1">
                    Each sprite will be scaled to fit exactly into a {sheetConfig.cellWidth}x{sheetConfig.cellHeight} cell.
                  </p>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setShowSheetModal(false)}
                  className="flex-1 py-2.5 rounded-lg font-medium text-slate-300 hover:bg-slate-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  onClick={generateSpriteSheets}
                  disabled={isGeneratingSheet}
                  className="flex-1 py-2.5 rounded-lg font-medium bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-500/20 transition-all hover:-translate-y-0.5 active:translate-y-0 flex items-center justify-center gap-2"
                >
                  {isGeneratingSheet ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Generating...
                    </>
                  ) : (
                     <>
                      <Download className="w-4 h-4" />
                      Download Sheet
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;