import { GoogleGenAI } from "@google/genai";

const blobToBase64 = (blob: Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64String = reader.result as string;
      // Remove the data URL prefix (e.g., "data:image/png;base64,")
      const base64Data = base64String.split(',')[1];
      resolve(base64Data);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
};

export const identifySpriteName = async (spriteBlob: Blob, apiKey: string): Promise<string> => {
  try {
    if (!apiKey) return 'sprite';

    const ai = new GoogleGenAI({ apiKey });
    const base64Data = await blobToBase64(spriteBlob);

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'image/png',
              data: base64Data,
            },
          },
          {
            text: "Identify this sprite element in 1-3 words. Return ONLY a kebab-case filename friendly string (e.g. green-dragon, pizza-slice, iron-sword). Do not add file extensions. If unsure, describe the shape/color.",
          },
        ],
      },
    });

    const name = response.text?.trim();
    // Basic validation to ensure we got a clean string, otherwise fallback
    if (name && name.length < 50 && !name.includes('\n')) {
      return name.toLowerCase().replace(/[^a-z0-9-]/g, '-');
    }
    return 'unknown-sprite';
  } catch (error: any) {
    console.error("AI Naming Error:", error);
    if (error.status === 429 || error.code === 429) {
      throw new Error("RATE_LIMIT");
    }
    return 'sprite'; // Fallback
  }
};