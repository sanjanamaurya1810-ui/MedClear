import { GoogleGenAI, Type } from "@google/genai";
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

// Resilient streaming wrapper with exponential backoff retries and model fallback
async function generateContentStreamWithRetry(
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

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    return res.status(405).json({ success: false, error: "Method not allowed. Use POST." });
  }

  try {
    const { image, language } = req.body;
    if (!image) {
      return res.status(400).json({ success: false, error: "No image provided." });
    }

    const selectedLanguage = language || "English";

    // Parse data URL
    const matches = image.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
    if (!matches) {
      return res.status(400).json({ success: false, error: "Invalid image format. Expected a base64 data URL." });
    }
    const mimeType = matches[1];
    const base64Data = matches[2];

    const ai = getGeminiClient();

    const imagePart = {
      inlineData: {
        mimeType: mimeType,
        data: base64Data,
      },
    };

    const promptText = `You are MedClear Gemini Vision, a medical document OCR and summarization assistant.
You will receive an image of a handwritten or printed medical document (prescription, consultation note, or lab report).
Extract and return clinical details into JSON format in ${selectedLanguage}.

CRITICAL OCR & DOCUMENT CLASSIFICATION RULES:
1. DOCUMENT TYPE DETECTION:
   - Carefully examine the contents of the image to determine its type.
   - If the image contains lab values, test names, or biomarker names (e.g., Hemoglobin, Glucose, Cholesterol, TSH, HbA1c, Creatinine, Platelets, WBC, RBC, etc.), measured results, units, and normal/reference ranges, you MUST classify it as 'lab_report'.
   - If the image contains medication names (e.g., Amoxicillin, Lisinopril, Metformin), dosages, pill counts, instructions starting with "Rx" or "Take", you MUST classify it as 'prescription'.
   - If the image contains handwritten or typed clinical notes, symptoms, diagnosis, chief complaint, physical examination findings, or follow-up notes, but is not primarily a lab report, classify it as 'consultation_note'.
   - If unclear or doesn't fit the above, classify as 'unknown'.

2. PATIENT INFO:
   - Patient Name: Extract ONLY if the name is clearly legible and unambiguous. If the text is garbled, contains random symbols (~, unrelated numbers), is partially cut off, or you are not confident it is a real name, return exactly: "Not Found" (do not guess or auto-correct into a fake name).
   - Report Date: extract if visible, else "Not Found"
   - Decoded By: Must be exactly "MedClear Gemini Vision v1.5"
   - Summary Confidence: give a percentage based on image clarity, e.g., "94%"

3. SUMMARY (generalSummary and generalSummarySimplified - applies to ALL document types, including lab reports):
   Present the summary as clear bullet points, NOT as a paragraph. Use '\\n' to separate each bullet point.
   Each bullet should be a single, short, factual point. Try to format it as:
   - Patient presented with [symptom/condition]
   - Examination revealed [finding]
   - Diagnostic tests recommended: [list]
   - Risks discussed: [list]
   - Next steps: [list]

4. LAB REPORTS (labTests array - MUST be populated when documentType is 'lab_report'):
   For every lab test/biomarker found on the report, you MUST extract and populate an item in the labTests array. Do NOT leave this empty if the document is a lab report.
   For each test, extract:
   - name: Name of the test/biomarker (e.g., "Hemoglobin", "Total Cholesterol"). If not clearly readable, write exactly "Not Found".
   - confidenceLevel: Estimated reading confidence, e.g., "95% confident".
   - value: The measured result value (e.g., "14.5", "Positive", "120"). If not clearly readable, write exactly "Not Found".
   - unit: The measurement unit (e.g., "g/dL", "mg/dL", "%"). If not clearly readable, write exactly "Not Found".
   - normalRange: The reference interval / normal range shown on the report (e.g., "12.0 - 16.0", "< 200"). If not clearly readable, write exactly "Not Found".
   - status: Based on the result:
     * 'green' if the value is within the normal/reference range (Normal / Healthy).
     * 'yellow' if the value is slightly outside the normal range, marked low/high, or represents a caution state.
     * 'red' if the value is significantly outside the normal range, or marked critical/urgent, high, or low.
     * If the report doesn't have reference ranges or you are unsure, default to 'green'.
   - explanation: Clear explanation in the selected language (${selectedLanguage}) of what this biomarker is and what a high/low or normal value means.
   - explanationSimplified: Very simple child-friendly explanation of what this biomarker does using fun and easy-to-understand analogies.

   Do NOT skip any tests. Even if a field like unit or normalRange is missing on the scan, still include the test and put "Not Found" for that specific field.

5. SAFETY SAFEGUARDS & ACTION WARNINGS (risksAndInteractions and risksAndInteractionsSimplified):
   List any risks, follow-up actions, or precautions mentioned in the document as short bullet points.

6. MEDICATION EXTRACTION (APPLIES TO ALL DOCUMENT TYPES):
   - When a Prescription, Consultation Note, Lab Report, or any clinical document is scanned, detect and extract ALL medicines mentioned anywhere in the document into the medicines array.
   - For each medicine, extract:
     - name: Medicine Name. If it cannot be read clearly, use exactly "Not Found".
     - dosage: Dosage instruction (e.g., "1 tablet", "5ml", "2 drops"). If it cannot be read clearly or is missing, use exactly "Not Found".
     - timing: Timing/Frequency instruction (e.g., "Morning", "Night", "Before meals", "8:00 AM"). If it cannot be read clearly or is missing, use exactly "Not Found".
   - If any of these fields (name, dosage, or timing) cannot be read clearly from the scan, use exactly "Not Found" for that specific field only — DO NOT skip the medicine entry entirely.

IMPORTANT RULES:
- Never invent or auto-fill missing data. Use "Not Found" for any field you cannot confidently read.
- Keep all output in simple, non-technical language wherever possible.
- Do not output long paragraphs anywhere — use bullet points throughout, except for the document type description or titles.
- The output MUST be a single, valid, complete JSON object matching the schema exactly.
- All JSON string values must be on a single line with NO literal raw newline characters. Escape any newline as '\\n'.
- Escape all internal double quotes inside string values as '\\"'.
- LANGUAGE RULES:
  * Extract factual details (medicine 'name', lab test 'name', 'value', 'unit', 'normalRange') in a language-neutral way. Keep drug names, test names, numbers, and units exactly as they are written in the original clinical document (typically standard English/clinical terminology).
  * Translate and generate human-readable explanations, summaries, and simplified terms (like 'title', 'purpose', 'purposeSimplified', 'dosageSimplified', 'timingSimplified', 'explanation', 'explanationSimplified', 'generalSummary', 'generalSummarySimplified', 'risksAndInteractions', 'risksAndInteractionsSimplified', and any 'additionalNotes') in ${selectedLanguage}.
  * English keys must remain unchanged.`;

    const responseSchema = {
      type: Type.OBJECT,
      properties: {
        documentType: {
          type: Type.STRING,
          description: "Type of document analyzed. Must be one of 'prescription', 'lab_report', 'consultation_note', or 'unknown'.",
        },
        title: {
          type: Type.STRING,
          description: "A friendly, descriptive title in the selected language, e.g., 'Antibiotic Prescription' or 'Blood Test Report'."
        },
        date: {
          type: Type.STRING,
          description: "The date of the document, if visible (e.g., 'YYYY-MM-DD' or as written). Return 'Not Found' if not visible or not found."
        },
        patientName: {
          type: Type.STRING,
          description: "The patient's name. Extract ONLY if clearly legible and unambiguous. If garbled, contains random symbols, or you are not confident, return exactly 'Not Found'."
        },
        decodedBy: {
          type: Type.STRING,
          description: "Must be exactly 'MedClear Gemini Vision v1.5'."
        },
        summaryConfidence: {
          type: Type.STRING,
          description: "Estimated summary confidence percentage based on image clarity, e.g., '94%'."
        },
        medicines: {
          type: Type.ARRAY,
          description: "List of all medicines detected in the document (applicable to prescriptions, consultation notes, or any other document containing medication instructions). Empty array if none.",
          items: {
            type: Type.OBJECT,
            properties: {
              name: {
                type: Type.STRING,
                description: "Corrected and legible name of the medicine. If not visible or found, return exactly 'Not Found'."
              },
              confidenceLevel: {
                type: Type.STRING,
                description: "Estimated OCR reading confidence for this medicine name (e.g., '95% confident')."
              },
              purpose: {
                type: Type.STRING,
                description: "Description of what this medicine is commonly used for in adult terms, translated into the selected language."
              },
              purposeSimplified: {
                type: Type.STRING,
                description: "Extremely simple child-friendly explanation, translated into the selected language."
              },
              dosage: {
                type: Type.STRING,
                description: "Dosage instructions in plain language. If not found, return exactly 'Not Found'."
              },
              dosageSimplified: {
                type: Type.STRING,
                description: "Dosage instructions simplified for a 10-year-old."
              },
              timing: {
                type: Type.STRING,
                description: "Timing instructions. If not found, return exactly 'Not Found'."
              },
              timingSimplified: {
                type: Type.STRING,
                description: "Timing instructions simplified for a 10-year-old."
              },
              status: {
                type: Type.STRING,
                description: "Color-coded risk tag for this medicine. Use 'green', 'yellow', or 'red'."
              },
              additionalNotes: {
                type: Type.STRING,
                description: "Any extra standard safety warnings or storage tips, translated into the selected language."
              }
            },
            required: ["name", "confidenceLevel", "purpose", "purposeSimplified", "dosage", "dosageSimplified", "timing", "timingSimplified", "status"]
          }
        },
        labTests: {
          type: Type.ARRAY,
          description: "List of lab tests and biomarkers if the document is a medical report. Empty array if none.",
          items: {
            type: Type.OBJECT,
            properties: {
              name: {
                type: Type.STRING,
                description: "Name of the test or biomarker (e.g., 'Hemoglobin', 'HbA1c', 'TSH'). If not visible or found, return exactly 'Not Found'."
              },
              confidenceLevel: {
                type: Type.STRING,
                description: "Estimated OCR reading confidence for this test name/value (e.g., '98% confident')."
              },
              value: {
                type: Type.STRING,
                description: "The patient's test value as written in the report (e.g., '14.5' or 'Positive'). If not visible, return exactly 'Not Found'."
              },
              unit: {
                type: Type.STRING,
                description: "The measurement unit (e.g., 'g/dL', 'mg/dL'). If not visible or found, return exactly 'Not Found'."
              },
              normalRange: {
                type: Type.STRING,
                description: "The standard reference range or threshold for normal results (e.g., '12.0 - 16.0'). If not visible or found, return exactly 'Not Found'."
              },
              status: {
                type: Type.STRING,
                description: "Color-coded status. Use 'green', 'yellow', or 'red'."
              },
              explanation: {
                type: Type.STRING,
                description: "Explanation of what this test represents, translated into the selected language."
              },
              explanationSimplified: {
                type: Type.STRING,
                description: "Extremely simple child-friendly explanation, translated into the selected language."
              }
            },
            required: ["name", "confidenceLevel", "value", "unit", "normalRange", "status", "explanation", "explanationSimplified"]
          }
        },
        risksAndInteractions: {
          type: Type.ARRAY,
          description: "List of potential risky combinations, follow-up actions, precautions, or warnings in the selected language. Empty array if none.",
          items: {
            type: Type.STRING
          }
        },
        risksAndInteractionsSimplified: {
          type: Type.ARRAY,
          description: "List of potential risky combinations, follow-up actions, precautions, or warnings translated into extremely simple language for a 10-year-old. Empty array if none.",
          items: {
            type: Type.STRING
          }
        },
        generalSummary: {
          type: Type.STRING,
          description: "Compassionate, educational summary of the overall document as separate bullet points, translated into the selected language."
        },
        generalSummarySimplified: {
          type: Type.STRING,
          description: "An overall summary in very simple, reassuring terms for a 10-year-old as separate bullet points, translated into the selected language."
        }
      },
      required: [
        "documentType",
        "title",
        "date",
        "patientName",
        "decodedBy",
        "summaryConfidence",
        "generalSummary",
        "generalSummarySimplified"
      ]
    };

    const isStream = req.body.stream === true;

    if (isStream) {
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");

      try {
        const responseStream = await generateContentStreamWithRetry(
          ai,
          {
            parts: [
              imagePart,
              { text: promptText }
            ]
          },
          {
            maxOutputTokens: 4096,
            responseMimeType: "application/json",
            responseSchema,
          }
        );

        for await (const chunk of responseStream) {
          if (chunk.text) {
            res.write(`data: ${JSON.stringify({ text: chunk.text })}\n\n`);
          }
        }
        res.write("data: [DONE]\n\n");
        return res.end();
      } catch (streamErr: any) {
        console.error("Streaming decode error:", streamErr);
        res.write(`data: ${JSON.stringify({ error: streamErr.message || "Streaming analysis failed." })}\n\n`);
        return res.end();
      }
    }

    const response = await generateContentWithRetry(
      ai,
      {
        parts: [
          imagePart,
          { text: promptText }
        ]
      },
      {
        maxOutputTokens: 4096,
        responseMimeType: "application/json",
        responseSchema,
      }
    );

    let parsedData;
    try {
      parsedData = cleanAndParseJSON(response.text || "");
    } catch (e: any) {
      console.error("Failed to parse Gemini response JSON. Raw text was:", response.text);
      throw new Error(`Clinical analyzer returned invalid structured data (JSON parse error: ${e.message}).`);
    }

    return res.json({ success: true, data: parsedData });

  } catch (error: any) {
    console.error("Decode error:", error);
    let errorMsg = error.message || "An error occurred while decoding the image.";
    if (errorMsg.includes("GEMINI_API_KEY")) {
      errorMsg = "Gemini API key is not configured or invalid. Please check the Settings > Secrets tab.";
    }
    return res.status(500).json({ success: false, error: errorMsg });
  }
}
