import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

let aiInstance: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  if (!aiInstance) {
    const key = process.env.GEMINI_API_KEY;
    if (!key) {
      throw new Error("GEMINI_API_KEY environment variable is required. Please set it in Settings > Secrets in the AI Studio UI.");
    }
    aiInstance = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
  }
  return aiInstance;
}

// Robust JSON cleaning and parsing helper to handle markdown fences, trailing backticks, raw newlines, or truncated/incomplete JSON
export function cleanAndParseJSON(text: string): any {
  let cleanText = (text || "").trim();

  // 1. Remove markdown block wraps if present
  if (cleanText.startsWith("```")) {
    cleanText = cleanText.replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  }

  // Helper to repair truncated JSON by closing open structures (strings, arrays, objects)
  const repairJSON = (str: string): string => {
    let inString = false;
    let escape = false;
    const stack: string[] = [];
    
    // Find first { or [
    const firstBrace = str.indexOf("{");
    const firstBracket = str.indexOf("[");
    let startIdx = 0;
    if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
      startIdx = firstBrace;
    } else if (firstBracket !== -1) {
      startIdx = firstBracket;
    }
    let sliced = str.slice(startIdx);

    let i = 0;
    for (; i < sliced.length; i++) {
      const char = sliced[i];
      if (escape) {
        escape = false;
        continue;
      }
      if (char === "\\") {
        escape = true;
        continue;
      }
      if (char === '"') {
        inString = !inString;
        continue;
      }
      if (!inString) {
        if (char === "{") {
          stack.push("}");
        } else if (char === "[") {
          stack.push("]");
        } else if (char === "}" || char === "]") {
          if (stack.length > 0 && stack[stack.length - 1] === char) {
            stack.pop();
          }
        }
      }
    }

    let repaired = sliced;
    if (inString) {
      repaired += '"';
    }

    let tempRep = repaired;
    for (let j = stack.length - 1; j >= 0; j--) {
      tempRep += stack[j];
    }

    try {
      JSON.parse(tempRep);
      return tempRep;
    } catch (err) {
      // Backtrack to find last clean boundary (comma or close brackets) if parsing still fails
      for (let len = sliced.length - 1; len > 0; len--) {
        if (sliced.length - len > 300) {
          break; // Avoid backtracking too far
        }
        
        const subText = sliced.slice(0, len);
        let subInString = false;
        let subEscape = false;
        const subStack: string[] = [];
        
        for (let k = 0; k < subText.length; k++) {
          const c = subText[k];
          if (subEscape) {
            subEscape = false;
            continue;
          }
          if (c === "\\") {
            subEscape = true;
            continue;
          }
          if (c === '"') {
            subInString = !subInString;
            continue;
          }
          if (!subInString) {
            if (c === "{") {
              subStack.push("}");
            } else if (c === "[") {
              subStack.push("]");
            } else if (c === "}" || c === "]") {
              if (subStack.length > 0 && subStack[subStack.length - 1] === c) {
                subStack.pop();
              }
            }
          }
        }
        
        let candidate = subText;
        if (subInString) {
          candidate += '"';
        }
        for (let j = subStack.length - 1; j >= 0; j--) {
          candidate += subStack[j];
        }
        
        try {
          JSON.parse(candidate);
          return candidate;
        } catch (e) {
          // Keep backtracking
        }
      }
    }
    return tempRep;
  };

  // Try direct parse first
  try {
    return JSON.parse(cleanText);
  } catch (e: any) {
    // Try to extract content between first '{' and last '}'
    const firstBrace = cleanText.indexOf("{");
    const lastBrace = cleanText.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      const braceText = cleanText.slice(firstBrace, lastBrace + 1);
      try {
        return JSON.parse(braceText);
      } catch (inner: any) {
        // Fallback to repairing raw unescaped newlines
        try {
          const repairedText = braceText.replace(/(?<=:\s*"[^"]*)\n(?=[^"]*")/g, "\\n");
          return JSON.parse(repairedText);
        } catch (innerError: any) {
          // Fallback to robust repair for truncated JSON
          try {
            const repairedTruncated = repairJSON(cleanText);
            return JSON.parse(repairedTruncated);
          } catch (trError: any) {
            throw new Error(`JSON parse error: ${e.message}. Raw text: ${text}`);
          }
        }
      }
    } else {
      // No valid braces found or first/last mismatch, try repairing the truncated input directly
      try {
        const repairedTruncated = repairJSON(cleanText);
        return JSON.parse(repairedTruncated);
      } catch (trError: any) {
        throw new Error(`JSON parse error: ${e.message}. Raw text: ${text}`);
      }
    }
  }
}

// Resilient wrapper with exponential backoff retries and model fallback
export async function generateContentWithRetry(
  ai: GoogleGenAI,
  contents: any,
  config: any
): Promise<any> {
  const modelsToTry = ["gemini-3.5-flash", "gemini-3.1-flash-lite", "gemini-flash-latest"];
  const maxRetriesPerModel = 2; // Allow retrying the same model with backoff to recover from transient 503/429
  let lastError: any = null;

  for (const model of modelsToTry) {
    for (let attempt = 1; attempt <= maxRetriesPerModel; attempt++) {
      try {
        console.log(`Calling Gemini API using model: ${model} (attempt ${attempt}/${maxRetriesPerModel})...`);
        const response = await ai.models.generateContent({
          model,
          contents,
          config,
        });
        if (response && response.text) {
          return response;
        }
        throw new Error("Empty response received from Gemini API.");
      } catch (error: any) {
        lastError = error;
        const status = error?.status || error?.statusCode || error?.error?.code || error?.error?.status || 0;
        const msg = String(error?.message || "").toLowerCase();

        if (status === 400 || status === 401 || status === 403 || msg.includes("api_key") || msg.includes("key is not configured")) {
          // If the error indicates invalid model name, invalid credentials, or auth, throw immediately to avoid infinite failure
          throw error;
        }

        // If 503 (UNAVAILABLE) or 429 (RESOURCE_EXHAUSTED), re-route to next model immediately
        const isUnavailable = status === 503 || status === 429 || msg.includes("demand") || msg.includes("unavailable") || msg.includes("exhausted");
        if (isUnavailable) {
          console.log(`Model ${model} is currently busy or unavailable (status ${status}). Transitioning to next fallback...`);
          break; // Exit retry loop for this model, fallback to next model
        }

        console.log(`Note: attempt ${attempt} with model ${model} returned status ${status}.`);

        const isLastModel = model === modelsToTry[modelsToTry.length - 1];
        const isLastAttempt = attempt === maxRetriesPerModel;
        if (!isLastModel || !isLastAttempt) {
          const waitMs = attempt * 1000 + Math.random() * 500; // Adding minor jitter to avoid synchronized stampedes
          console.log(`Waiting ${Math.round(waitMs)}ms before retry...`);
          await new Promise((resolve) => setTimeout(resolve, waitMs));
        }
      }
    }
  }

  throw lastError || new Error("Failed to generate content after trying multiple fallback models.");
}

// Resilient streaming wrapper with exponential backoff retries and model fallback
export async function generateContentStreamWithRetry(
  ai: GoogleGenAI,
  contents: any,
  config: any
): Promise<any> {
  const modelsToTry = ["gemini-3.5-flash", "gemini-3.1-flash-lite", "gemini-flash-latest"];
  const maxRetriesPerModel = 2; // Allow retrying the same model with backoff to recover from transient 503/429
  let lastError: any = null;

  for (const model of modelsToTry) {
    for (let attempt = 1; attempt <= maxRetriesPerModel; attempt++) {
      try {
        console.log(`Calling Streaming Gemini API using model: ${model} (attempt ${attempt}/${maxRetriesPerModel})...`);
        const responseStream = await ai.models.generateContentStream({
          model,
          contents,
          config,
        });
        return responseStream;
      } catch (error: any) {
        lastError = error;
        const status = error?.status || error?.statusCode || error?.error?.code || error?.error?.status || 0;
        const msg = String(error?.message || "").toLowerCase();

        if (status === 400 || status === 401 || status === 403 || msg.includes("api_key") || msg.includes("key is not configured")) {
          throw error;
        }

        // If 503 (UNAVAILABLE) or 429 (RESOURCE_EXHAUSTED), re-route to next model immediately
        const isUnavailable = status === 503 || status === 429 || msg.includes("demand") || msg.includes("unavailable") || msg.includes("exhausted");
        if (isUnavailable) {
          console.log(`Streaming model ${model} is currently busy or unavailable (status ${status}). Transitioning to next fallback...`);
          break; // Exit retry loop for this model, fallback to next model
        }

        console.log(`Note: streaming attempt ${attempt} with model ${model} returned status ${status}.`);

        const isLastModel = model === modelsToTry[modelsToTry.length - 1];
        const isLastAttempt = attempt === maxRetriesPerModel;
        if (!isLastModel || !isLastAttempt) {
          const waitMs = attempt * 1000 + Math.random() * 500;
          console.log(`Waiting ${Math.round(waitMs)}ms before streaming retry...`);
          await new Promise((resolve) => setTimeout(resolve, waitMs));
        }
      }
    }
  }

  throw lastError || new Error("Failed to generate streaming content after trying multiple fallback models.");
}
