// lib/ocrClient.ts
import { createWorker } from "tesseract.js";
import { devLog } from "@/lib/devLog";

export interface OcrExtractionResult {
  text: string;
  error?: string;
}

export const OcrClient = {
  /**
   * Extracts raw text from an array of image Data URLs using Tesseract.js.
   */
  async extractTextFromImages(images: string[]): Promise<string[]> {
    if (!images || images.length === 0) {
      return [];
    }

    const worker = await createWorker("eng");
    const extractedTexts: string[] = [];

    try {
      for (let i = 0; i < images.length; i++) {
        try {
          const { data } = await worker.recognize(images[i]);
          const cleanedText = data.text ? data.text.trim() : "";
          extractedTexts.push(cleanedText);
          devLog("scan", `picture ${i + 1} of ${images.length}: read ${cleanedText.length} letters, ${Math.round(data.confidence)}% sure`, cleanedText);
        } catch (imageError) {
          devLog("scan", `picture ${i + 1} of ${images.length}: could not be read`, imageError);
          extractedTexts.push("");
        }
      }
    } finally {
      await worker.terminate();
    }

    return extractedTexts;
  },
};