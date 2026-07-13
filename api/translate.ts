import { getGeminiClient, generateContentWithRetry, cleanAndParseJSON } from "./_utils";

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
