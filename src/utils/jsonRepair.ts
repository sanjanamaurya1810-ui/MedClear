/**
 * Bulletproof streaming JSON repair utility
 * Syntactically repairs partially generated JSON strings in real-time.
 */
export function cleanAndParsePartialJSON(rawText: string): any {
  let text = rawText.trim();
  
  // Strip any markdown block wrappers if present (e.g. ```json ... ```)
  if (text.startsWith("```")) {
    const nextNewline = text.indexOf("\n");
    if (nextNewline !== -1) {
      text = text.substring(nextNewline + 1);
    } else {
      text = text.substring(3);
    }
  }
  if (text.endsWith("```")) {
    text = text.substring(0, text.length - 3);
  }
  text = text.trim();

  if (!text) return null;

  let insideString = false;
  let escapeActive = false;
  const stack: string[] = [];

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (insideString) {
      if (escapeActive) {
        escapeActive = false;
      } else if (char === "\\") {
        escapeActive = true;
      } else if (char === '"') {
        insideString = false;
      }
    } else {
      if (char === '"') {
        insideString = true;
      } else if (char === "{" || char === "[") {
        stack.push(char);
      } else if (char === "}" || char === "]") {
        if (stack.length > 0) {
          stack.pop();
        }
      }
    }
  }

  // Pre-process trailing commas/colons before applying the repair suffix
  let cleanedText = text;
  if (!insideString) {
    let temp = cleanedText.trim();
    while (temp.endsWith(",") || temp.endsWith(":")) {
      temp = temp.slice(0, -1).trim();
    }
    // If we stripped trailing punctuation, recalculate the stack for high accuracy
    if (temp !== cleanedText) {
      cleanedText = temp;
      stack.length = 0; // Reset stack
      for (let i = 0; i < cleanedText.length; i++) {
        const char = cleanedText[i];
        if (insideString) {
          if (escapeActive) {
            escapeActive = false;
          } else if (char === "\\") {
            escapeActive = true;
          } else if (char === '"') {
            insideString = false;
          }
        } else {
          if (char === '"') {
            insideString = true;
          } else if (char === "{" || char === "[") {
            stack.push(char);
          } else if (char === "}" || char === "]") {
            if (stack.length > 0) {
              stack.pop();
            }
          }
        }
      }
    }
  }

  // Build the repaired suffix
  let repairSuffix = "";
  if (insideString) {
    repairSuffix += '"'; // close open string
  }

  // Close remaining items on the stack in reverse order
  for (let i = stack.length - 1; i >= 0; i--) {
    const openChar = stack[i];
    if (openChar === "{") {
      repairSuffix += "}";
    } else if (openChar === "[") {
      repairSuffix += "]";
    }
  }

  const repairedText = cleanedText + repairSuffix;

  try {
    return JSON.parse(repairedText);
  } catch (err) {
    // Fallback: incrementally prune back from trailing commas/colons if parsing still fails
    let cleaned = repairedText.trim();
    if (cleaned.endsWith(",") || cleaned.endsWith(":") || cleaned.endsWith("[")) {
      cleaned = cleaned.slice(0, -1);
    }
    try {
      return JSON.parse(cleaned);
    } catch (_) {
      // Last-resort fallback: only try to slice at specific punctuation characters, with a maximum of 15 attempts
      // to guarantee zero UI thread lockups
      let attempts = 0;
      const maxAttempts = 15;
      for (let len = repairedText.length - 1; len > 0; len--) {
        const char = repairedText[len];
        if (char === "}" || char === "]" || char === "," || char === "\n" || char === '"') {
          attempts++;
          if (attempts > maxAttempts) {
            break;
          }
          try {
            return JSON.parse(repairedText.slice(0, len + 1));
          } catch (_) {}
          try {
            return JSON.parse(repairedText.slice(0, len) + "}");
          } catch (_) {}
        }
      }
    }
    return null;
  }
}
