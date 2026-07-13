import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

let aiInstance: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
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
function cleanAndParseJSON(text: string): any {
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
          const repairedText = braceText.replace(/(?<=:\s*"[^"]*)\n(?=[^\""]*")/g, "\\n");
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
async function generateContentWithRetry(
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

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    return res.status(405).json({ success: false, error: "Method not allowed. Use POST." });
  }

  try {
    const { report, language } = req.body;
    if (!report) {
      return res.status(400).json({ success: false, error: "No report data provided." });
    }
    if (!language) {
      return res.status(400).json({ success: false, error: "No target language provided." });
    }

    const selectedLanguage = language || "English";

    const ai = getGeminiClient();

    const promptText = `You are an expert clinical translator and medical terminology expert.
Your task is to translate all user-facing values inside the provided medical report JSON object from their current language into ${selectedLanguage}.

CRITICAL TRANSLATION RULES:
1. Translate all values of string properties that represent descriptions, titles, lists, warnings, purposes, dosages, timings, explanations, and summaries into ${selectedLanguage}.
2. DO NOT translate language-neutral factual fields. Keep them exactly as they are in the source:
   - medicines[i].name (keep the drug name exactly as is)
   - medicines[i].confidenceLevel
   - medicines[i].status
   - labTests[i].name (keep the biomarker name exactly as is)
   - labTests[i].confidenceLevel
   - labTests[i].value
   - labTests[i].unit
   - labTests[i].normalRange
   - labTests[i].status
3. If any string value of the fields to translate is exactly "Not Found" or represents a missing field, translate "Not Found" into its natural translation in ${selectedLanguage} (e.g. "नहीं मिला" for Hindi, "கண்டறியப்படவில்லை" for Tamil, "లభించలేదు" for Telugu, "পাওয়া যায়নি" for Bengali).
4. DO NOT translate the JSON keys (e.g., "documentType", "title", "date", "patientName", "medicines", "name", "dosage", etc.). Keep the keys exactly as they are in English.
5. Keep the value of the "documentType" field as one of 'prescription', 'lab_report', 'consultation_note', or 'unknown' (do NOT translate this value).
6. Keep the value of "status" fields as 'green', 'yellow', or 'red' (do NOT translate these values).
7. Maintain any numbers, confidence percentages, or measurements (e.g., "14.5", "94%", "120") while translating units if appropriate (e.g., keep "g/dL", "mg/dL" or translate them if there is a direct common localized script for it, but English characters are usually preferred for units).
8. Ensure all bullet points separated by "\\n" in "generalSummary" and "generalSummarySimplified" are translated individually and still separated by '\\n'.
9. The output MUST be a single, valid, complete JSON object matching the input schema exactly.
10. Do NOT return any markdown wrapping or explanatory text outside the JSON.

Here is the JSON object to translate:
${JSON.stringify(report)}
`;

    console.log(`Translating clinical report to ${selectedLanguage}...`);
    const response = await generateContentWithRetry(
      ai,
      {
        parts: [{ text: promptText }]
      },
      {
        maxOutputTokens: 4096,
        responseMimeType: "application/json",
      }
    );

    let parsedData;
    try {
      parsedData = cleanAndParseJSON(response.text || "");
    } catch (e: any) {
      console.error("Failed to parse translated Gemini response JSON. Raw text was:", response.text);
      throw new Error(`Translator returned invalid structured data (JSON parse error: ${e.message}).`);
    }

    return res.json({ success: true, data: parsedData });

  } catch (error: any) {
    console.error("Translation error:", error);
    let errorMsg = error.message || "An error occurred while translating the medical document.";
    if (errorMsg.includes("GEMINI_API_KEY")) {
      errorMsg = "Gemini API key is not configured or invalid. Please check the Settings > Secrets tab.";
    }
    return res.status(500).json({ success: false, error: errorMsg });
  }
}
