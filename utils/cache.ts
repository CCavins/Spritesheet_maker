import { ExtractedSprite, SourceSheet, BoundingBox } from '../types';

const DB_NAME = 'sprite-manager-cache';
const DB_VERSION = 1;
const STORE_SPRITES = 'sprites';
const STORE_SHEETS = 'sheets';

interface CachedSprite {
  id: string;
  originalBounds: BoundingBox;
  blobData: ArrayBuffer;
  width: number;
  height: number;
  name: string;
  isNaming: boolean;
  namingStarted?: boolean;
  sourceSheetId?: string;
}

interface CachedSheet {
  id: string;
  blobData: ArrayBuffer;
  name: string;
  width: number;
  height: number;
}

let dbInstance: IDBDatabase | null = null;

const isIndexedDBAvailable = (): boolean => {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
};

const openDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    if (!isIndexedDBAvailable()) {
      reject(new Error('IndexedDB is not available'));
      return;
    }

    if (dbInstance) {
      resolve(dbInstance);
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => {
      console.error('IndexedDB open error:', request.error);
      reject(request.error);
    };
    
    request.onsuccess = () => {
      dbInstance = request.result;
      resolve(dbInstance);
    };

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      
      if (!db.objectStoreNames.contains(STORE_SPRITES)) {
        db.createObjectStore(STORE_SPRITES, { keyPath: 'id' });
      }
      
      if (!db.objectStoreNames.contains(STORE_SHEETS)) {
        db.createObjectStore(STORE_SHEETS, { keyPath: 'id' });
      }
    };

    request.onblocked = () => {
      console.warn('IndexedDB upgrade blocked - please close other tabs');
    };
  });
};

export const saveSprites = async (sprites: ExtractedSprite[]): Promise<void> => {
  try {
    // First, convert all blobs to ArrayBuffers BEFORE opening transaction
    const cachedData = await Promise.all(
      sprites.map(async (sprite) => {
        try {
          const blobData = await sprite.blob.arrayBuffer();
          return {
            id: sprite.id,
            originalBounds: sprite.originalBounds,
            blobData,
            width: sprite.width,
            height: sprite.height,
            name: sprite.name,
            isNaming: sprite.isNaming,
            namingStarted: sprite.namingStarted,
            sourceSheetId: sprite.sourceSheetId
          } as CachedSprite;
        } catch (error) {
          console.error(`Failed to convert sprite ${sprite.id} to ArrayBuffer:`, error);
          return null;
        }
      })
    );

    // Filter out any failed conversions
    const validData = cachedData.filter((data): data is CachedSprite => data !== null);

    // Now open transaction and save all data synchronously
    const db = await openDB();
    const transaction = db.transaction([STORE_SPRITES], 'readwrite');
    const store = transaction.objectStore(STORE_SPRITES);

    // Clear existing first
    await new Promise<void>((resolve, reject) => {
      const clearRequest = store.clear();
      clearRequest.onsuccess = () => resolve();
      clearRequest.onerror = () => reject(clearRequest.error);
    });

    // Save all data synchronously within the transaction
    if (validData.length > 0) {
      await Promise.all(
        validData.map((cached) => {
          return new Promise<void>((resolve, reject) => {
            const request = store.put(cached);
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
          });
        })
      );
    }
  } catch (error) {
    console.error('Failed to save sprites to cache:', error);
    throw error;
  }
};

export const loadSprites = async (): Promise<ExtractedSprite[]> => {
  try {
    const db = await openDB();
    const transaction = db.transaction([STORE_SPRITES], 'readonly');
    const store = transaction.objectStore(STORE_SPRITES);
    
    return new Promise((resolve, reject) => {
      const request = store.getAll();
      
      request.onsuccess = async () => {
        const cached: CachedSprite[] = request.result;
        const sprites: ExtractedSprite[] = await Promise.all(
          cached.map(async (c) => {
            const blob = new Blob([c.blobData], { type: 'image/png' });
            return {
              id: c.id,
              originalBounds: c.originalBounds,
              blob,
              url: URL.createObjectURL(blob),
              width: c.width,
              height: c.height,
              name: c.name,
              isNaming: c.isNaming,
              namingStarted: c.namingStarted,
              sourceSheetId: c.sourceSheetId
            };
          })
        );
        resolve(sprites);
      };
      
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.error('Failed to load sprites from cache:', error);
    return [];
  }
};

export const saveSourceSheets = async (sheets: SourceSheet[]): Promise<void> => {
  try {
    // First, convert all sheets to ArrayBuffers BEFORE opening transaction
    const cachedData = await Promise.all(
      sheets.map(async (sheet) => {
        try {
          // Fetch the blob from the object URL
          const response = await fetch(sheet.url);
          if (!response.ok) {
            throw new Error(`Failed to fetch sheet ${sheet.id}`);
          }
          const blob = await response.blob();
          const blobData = await blob.arrayBuffer();
          
          return {
            id: sheet.id,
            blobData,
            name: sheet.name,
            width: sheet.width,
            height: sheet.height
          } as CachedSheet;
        } catch (error) {
          console.error(`Failed to convert sheet ${sheet.id} to ArrayBuffer:`, error);
          return null;
        }
      })
    );

    // Filter out any failed conversions
    const validData = cachedData.filter((data): data is CachedSheet => data !== null);

    // Now open transaction and save all data synchronously
    const db = await openDB();
    const transaction = db.transaction([STORE_SHEETS], 'readwrite');
    const store = transaction.objectStore(STORE_SHEETS);

    // Clear existing first
    await new Promise<void>((resolve, reject) => {
      const clearRequest = store.clear();
      clearRequest.onsuccess = () => resolve();
      clearRequest.onerror = () => reject(clearRequest.error);
    });

    // Save all data synchronously within the transaction
    if (validData.length > 0) {
      await Promise.all(
        validData.map((cached) => {
          return new Promise<void>((resolve, reject) => {
            const request = store.put(cached);
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
          });
        })
      );
    }
  } catch (error) {
    console.error('Failed to save source sheets to cache:', error);
    throw error;
  }
};

export const loadSourceSheets = async (): Promise<SourceSheet[]> => {
  try {
    const db = await openDB();
    const transaction = db.transaction([STORE_SHEETS], 'readonly');
    const store = transaction.objectStore(STORE_SHEETS);
    
    return new Promise((resolve, reject) => {
      const request = store.getAll();
      
      request.onsuccess = async () => {
        const cached: CachedSheet[] = request.result;
        const sheets: SourceSheet[] = cached.map((c) => {
          const blob = new Blob([c.blobData], { type: 'image/png' });
          return {
            id: c.id,
            url: URL.createObjectURL(blob),
            name: c.name,
            width: c.width,
            height: c.height
          };
        });
        resolve(sheets);
      };
      
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.error('Failed to load source sheets from cache:', error);
    return [];
  }
};

export const clearCache = async (): Promise<void> => {
  try {
    const db = await openDB();
    const transaction = db.transaction([STORE_SPRITES, STORE_SHEETS], 'readwrite');
    
    await Promise.all([
      new Promise<void>((resolve, reject) => {
        const request = transaction.objectStore(STORE_SPRITES).clear();
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      }),
      new Promise<void>((resolve, reject) => {
        const request = transaction.objectStore(STORE_SHEETS).clear();
        request.onsuccess = () => resolve();
        request.onerror = () => reject(request.error);
      })
    ]);
  } catch (error) {
    console.error('Failed to clear cache:', error);
  }
};

