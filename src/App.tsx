import React, { useState, useEffect, useRef } from "react";
import { Disclaimer } from "./components/Disclaimer";
import { CameraCapture } from "./components/CameraCapture";
import { ReportViewer } from "./components/ReportViewer";
import { HistorySidebar } from "./components/HistorySidebar";
import { DecodedReport } from "./types";
import { cleanAndParsePartialJSON } from "./utils/jsonRepair";
import { DEMO_PRESCRIPTION, DEMO_LAB_REPORT } from "./data/demoData";
import { Activity, Pill, History, Shield, RefreshCw, Loader2, Sparkles, AlertCircle, Sun, Moon } from "lucide-react";
import { t } from "./lib/translations";

interface HistoryItem {
  id: string;
  timestamp: string;
  report: DecodedReport;
  image: string;
}

// Client-side image compression and resizing helper
const resizeImage = (base64Str: string, maxWidth = 1024): Promise<string> => {
  return new Promise((resolve) => {
    const img = new Image();
    img.src = base64Str;
    img.onload = () => {
      // Defer execution using setTimeout to let UI repaint and render loader/spinner smoothly first
      setTimeout(() => {
        const canvas = document.createElement("canvas");
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round(height * (maxWidth / width));
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          // Compress to JPEG format with 70% quality to maximize response speed
          resolve(canvas.toDataURL("image/jpeg", 0.70));
        } else {
          resolve(base64Str);
        }
      }, 50);
    };
    img.onerror = () => {
      resolve(base64Str);
    };
  });
};

export default function App() {
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const [currentReport, setCurrentReport] = useState<DecodedReport | null>(null);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [language, setLanguage] = useState("English");
  
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem("medclear_dark_mode");
      if (saved !== null) {
        return saved === "true";
      }
    } catch {}
    return false;
  });

  useEffect(() => {
    try {
      if (isDarkMode) {
        document.documentElement.classList.add("dark");
        localStorage.setItem("medclear_dark_mode", "true");
      } else {
        document.documentElement.classList.remove("dark");
        localStorage.setItem("medclear_dark_mode", "false");
      }
    } catch (err) {
      console.error("Failed to update dark mode state:", err);
    }
  }, [isDarkMode]);

  const [isProcessing, setIsProcessing] = useState(false);
  const [percentProgress, setPercentProgress] = useState(0);
  const [lastBase64Image, setLastBase64Image] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  // Smoothly increment percentProgress during processing to keep users engaged and informed
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isProcessing) {
      setPercentProgress(0);
      interval = setInterval(() => {
        setPercentProgress((prev) => {
          if (prev < 30) {
            return prev + 4; // Starts fast to show instant activity
          } else if (prev < 65) {
            return prev + 2; // Stays steady
          } else if (prev < 85) {
            return prev + 1; // Eases down
          } else if (prev < 95) {
            return prev + 0.4; // Creeps up during deep clinical checks
          } else if (prev < 99) {
            return prev + 0.08; // Very fine details
          }
          return prev;
        });
      }, 120);
    } else {
      setPercentProgress(0);
    }
    return () => clearInterval(interval);
  }, [isProcessing]);

  const getDynamicLoadingMessage = (percent: number) => {
    const rounded = Math.round(percent);
    if (rounded < 15) return t(language, "Reading document layout & text areas...");
    if (rounded < 35) return t(language, "Extracting patient identifiers & diagnostic date markers...");
    if (rounded < 55) return t(language, "Decoding medical clinical tests, values, and parameters...");
    if (rounded < 75) return t(language, "Correlating values with standard healthy laboratory ranges...");
    if (rounded < 90) return t(language, "Generating kid-friendly analogies and intuitive explanations...");
    if (rounded < 96) return t(language, "Assembling safety guidelines and medical risk warnings...");
    return t(language, "Finalizing beautiful interactive dashboard layout...");
  };

  // Load history on mount
  useEffect(() => {
    const cached = localStorage.getItem("medclear_history");
    if (cached) {
      try {
        setHistory(JSON.parse(cached));
      } catch (err) {
        console.error("Failed to parse cached history:", err);
      }
    }
  }, []);

  // Save scan and keep only the last 5 scans in cache
  const saveToHistory = (report: DecodedReport, image: string) => {
    const newItem: HistoryItem = {
      id: Date.now().toString(),
      timestamp: new Date().toISOString(),
      report,
      image
    };
    const updated = [newItem, ...history].slice(0, 5);
    setHistory(updated);
    localStorage.setItem("medclear_history", JSON.stringify(updated));
    setCurrentId(newItem.id);
  };

  const handleSelectHistory = (item: HistoryItem) => {
    setSelectedImage(item.image);
    setCurrentReport(item.report);
    setCurrentId(item.id);
    setError(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDeleteHistory = (id: string) => {
    const updated = history.filter(item => item.id !== id);
    setHistory(updated);
    localStorage.setItem("medclear_history", JSON.stringify(updated));
    if (currentId === id) {
      handleClear();
    }
  };

  const handleClearHistory = () => {
    if (window.confirm("Are you sure you want to clear your local scan history? This cannot be undone.")) {
      setHistory([]);
      localStorage.removeItem("medclear_history");
      handleClear();
    }
  };

  const handleImageSelected = async (base64Image: string) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    setIsProcessing(true);
    setError(null);
    setLastBase64Image(base64Image);
    setCurrentReport(null); // Clear previous report for a fresh streaming start

    let isTimeout = false;
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const timeoutId = setTimeout(() => {
      isTimeout = true;
      controller.abort();
    }, 45000); // Set a reasonable 45s timeout as retries on streaming might take slightly longer

    try {
      // Compress client-side to maximum of 1024px width before upload
      const compressedImage = await resizeImage(base64Image);
      setSelectedImage(compressedImage);

      const response = await fetch("/api/decode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: compressedImage, language, stream: true }),
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`Server returned HTTP error ${response.status}`);
      }

      const contentType = response.headers.get("content-type");
      if (contentType && contentType.includes("text/event-stream")) {
        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error("Unable to read streaming response body.");
        }

        const decoder = new TextDecoder();
        let buffer = "";
        let accumulatedJSON = "";
        
        // Throttle updates during streaming to avoid excessive React re-renders and CPU lockups
        let lastUpdateTime = 0;
        const UPDATE_INTERVAL_MS = 250; 

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() || ""; // Keep the last partial line in buffer

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) continue;
            if (trimmed.startsWith("data: ")) {
              const dataContent = trimmed.substring(6).trim();
              if (dataContent === "[DONE]") {
                break;
              }
              try {
                const parsedChunk = JSON.parse(dataContent);
                if (parsedChunk.error) {
                  throw new Error(parsedChunk.error);
                }
                if (parsedChunk.text) {
                  accumulatedJSON += parsedChunk.text;
                  const now = Date.now();
                  if (now - lastUpdateTime > UPDATE_INTERVAL_MS) {
                    const partialReport = cleanAndParsePartialJSON(accumulatedJSON);
                    if (partialReport) {
                      setCurrentReport(partialReport);
                      lastUpdateTime = now;
                    }
                  }
                }
              } catch (e: any) {
                if (e.message && e.message.includes("Streaming analysis failed")) {
                  throw e;
                }
                // Ignore transient partial JSON chunk parse failures
              }
            }
          }
        }

        // Final complete parsing verification
        const finalReport = cleanAndParsePartialJSON(accumulatedJSON);
        if (finalReport && finalReport.documentType) {
          setCurrentReport(finalReport);
          saveToHistory(finalReport, compressedImage);
        } else {
          throw new Error("Failed to extract complete diagnostic report details. Please try scanning again.");
        }
      } else {
        // Fallback for standard JSON response if any
        const resData = await response.json();
        if (!response.ok || !resData.success) {
          throw new Error(resData?.error || "Failed to decode the medical document.");
        }
        setCurrentReport(resData.data);
        saveToHistory(resData.data, compressedImage);
      }
    } catch (err: any) {
      console.error(err);
      
      const isAbort = err.name === 'AbortError' || 
                      err.message?.includes('aborted') || 
                      err.message?.includes('abort') ||
                      err.message?.includes('Aborted');

      if (isAbort) {
        if (isTimeout) {
          setError("The analysis took too long (exceeded 45s timeout). This usually happens due to temporary high model demand. Please try scanning again.");
        } else {
          console.log("Request was cancelled cleanly.");
        }
      } else {
        setError(err.message || "An unexpected network or model error occurred. Please try again.");
      }
      setSelectedImage(null);
    } finally {
      setIsProcessing(false);
      clearTimeout(timeoutId);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  const handleLoadDemo = (type: "prescription" | "lab_report") => {
    setError(null);
    setIsProcessing(true);
    
    // Create a realistic colored placeholder for the demo thumbnail
    const canvas = document.createElement("canvas");
    canvas.width = 400;
    canvas.height = 500;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      // Draw background
      ctx.fillStyle = type === "prescription" ? "#fffdf5" : "#f0fdf4";
      ctx.fillRect(0, 0, 400, 500);
      
      // Draw header
      ctx.fillStyle = "#1e293b";
      ctx.font = "bold 20px sans-serif";
      ctx.fillText(type === "prescription" ? "℞ MEDICAL CLINIC" : "LAB HEALTH INC.", 30, 60);
      
      // Draw mock handwriting lines
      ctx.strokeStyle = type === "prescription" ? "#1d4ed8" : "#475569";
      ctx.lineWidth = 2;
      for (let i = 120; i < 400; i += 40) {
        ctx.beginPath();
        ctx.moveTo(30, i);
        ctx.lineTo(350, i);
        ctx.stroke();
      }
    }
    const placeholderUrl = canvas.toDataURL();

    // Load instantly without artificial delay
    const demoData = type === "prescription" ? DEMO_PRESCRIPTION : DEMO_LAB_REPORT;
    setCurrentReport(demoData);
    setSelectedImage(placeholderUrl);
    saveToHistory(demoData, placeholderUrl);
    setIsProcessing(false);
  };

  const handleClear = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setSelectedImage(null);
    setCurrentReport(null);
    setCurrentId(null);
    setError(null);
    setIsProcessing(false);
  };

  const handleLanguageChange = async (newLang: string) => {
    setLanguage(newLang);
    
    // If there is currently an active report, let's translate it dynamically!
    if (currentReport) {
      setIsProcessing(true);
      setError(null);
      try {
        const response = await fetch("/api/translate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ report: currentReport, language: newLang })
        });
        
        let resData: any;
        const contentType = response.headers.get("content-type");
        if (contentType && contentType.includes("application/json")) {
          resData = await response.json();
        } else {
          const textResponse = await response.text();
          throw new Error(`Server returned non-JSON response: ${textResponse.slice(0, 300)}`);
        }
        
        if (resData && resData.success && resData.data) {
          setCurrentReport(resData.data);
          // Also update the active history item if applicable
          if (currentId) {
            setHistory(prev => prev.map(item => {
              if (item.id === currentId) {
                return { ...item, report: resData.data };
              }
              return item;
            }));
          }
        } else {
          throw new Error(resData?.error || "Translation returned an empty result.");
        }
      } catch (err: any) {
        console.error("Translation error:", err);
        setError(`Translation not available: ${err.message || "Unknown error"}`);
      } finally {
        setIsProcessing(false);
      }
    }
  };

  return (
    <div className="min-h-screen bg-[#F0F4F8] dark:bg-slate-950 font-sans text-slate-800 dark:text-slate-100 transition-colors duration-300" id="medclear-app">
      
      {/* Upper premium alert bar */}
      <div className="bg-amber-50 dark:bg-amber-950/20 border-b border-amber-200 dark:border-amber-900/30 py-2.5 px-6 flex justify-center items-center shrink-0">
        <svg className="w-4 h-4 text-amber-600 dark:text-amber-500 mr-2 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"></path></svg>
        <p className="text-[11px] font-bold text-amber-800 dark:text-amber-400 uppercase tracking-wider text-center">{t(language, "This is an educational explanation, not medical advice. Always consult your doctor.")}</p>
      </div>

      {/* Header Panel */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-8 py-4 flex flex-col md:flex-row justify-between items-center shrink-0 shadow-sm transition-colors duration-300" id="app-header">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center shadow-md shadow-blue-500/20">
            <svg className="w-6 h-6 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"></path></svg>
          </div>
          <div>
            <h1 className="text-2xl font-black text-slate-800 dark:text-slate-100 tracking-tight">
              MedClear <span className="text-blue-600 dark:text-blue-400 font-normal underline decoration-2 underline-offset-4 italic">AI</span>
            </h1>
            <p className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold tracking-wider uppercase mt-0.5">{t(language, "Clinical Vision Parser & Translator")}</p>
          </div>
        </div>
        <div className="flex flex-col md:flex-row items-center gap-3 mt-4 md:mt-0">
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-full text-xs font-semibold text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1.5 px-3 py-1 bg-white dark:bg-slate-900 rounded-full text-blue-600 dark:text-blue-400 shadow-xs border border-slate-100 dark:border-slate-800">
              <Pill className="h-3 w-3 text-amber-500" /> {t(language, "Prescriptions")}
            </span>
            <span className="flex items-center gap-1.5 px-3 py-1">
              <Activity className="h-3 w-3 text-blue-500" /> {t(language, "Lab Reports")}
            </span>
          </div>

          {/* Target Language Dropdown */}
          <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-full px-3 py-1 text-xs font-semibold text-slate-600 dark:text-slate-300 shadow-xs">
            <span className="text-slate-400 dark:text-slate-500">🌐 {t(language, "Translate")}:</span>
            <select
              id="language-select-dropdown"
              value={language}
              onChange={(e) => handleLanguageChange(e.target.value)}
              className="bg-transparent border-none text-slate-700 dark:text-slate-300 font-bold focus:outline-hidden cursor-pointer"
            >
              <option value="English" className="dark:bg-slate-900 dark:text-slate-200">English</option>
              <option value="Hindi" className="dark:bg-slate-900 dark:text-slate-200">हिंदी (Hindi)</option>
              <option value="Tamil" className="dark:bg-slate-900 dark:text-slate-200">தமிழ் (Tamil)</option>
              <option value="Telugu" className="dark:bg-slate-900 dark:text-slate-200">తెలుగు (Telugu)</option>
              <option value="Bengali" className="dark:bg-slate-900 dark:text-slate-200">বাংলা (Bengali)</option>
            </select>
          </div>

          {/* Light/Dark Mode Toggle */}
          <button
            id="theme-toggle-btn"
            type="button"
            onClick={() => setIsDarkMode(!isDarkMode)}
            className="flex items-center justify-center p-2 rounded-full border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-xs transition-colors cursor-pointer"
            aria-label="Toggle Theme"
          >
            {isDarkMode ? <Sun className="h-4.5 w-4.5 text-amber-400" /> : <Moon className="h-4.5 w-4.5 text-slate-600 animate-pulse" />}
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="max-w-7xl mx-auto px-4 md:px-8 py-6 md:py-8">
        
        {/* Global Action Failures */}
        {error && (
          <div id="global-error-panel" className="bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/40 p-5 rounded-2xl flex items-start gap-3.5 my-4 shadow-sm animate-fade-in">
            <AlertCircle className="h-5 w-5 text-rose-600 dark:text-rose-450 mt-0.5 flex-shrink-0" />
            <div className="flex-1">
              <h4 className="text-sm font-bold text-rose-800 dark:text-rose-400">{t(language, "Scan Analysis Error")}</h4>
              <p className="text-xs text-rose-600 dark:text-rose-450 mt-1 leading-relaxed font-medium">
                {error}
              </p>
              <div className="flex flex-wrap items-center gap-3 mt-3">
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="text-xs font-bold text-rose-700 dark:text-rose-400 hover:text-rose-900 dark:hover:text-rose-300 underline transition-colors cursor-pointer"
                >
                  {t(language, "Dismiss Error")}
                </button>
                {lastBase64Image && (
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      handleImageSelected(lastBase64Image);
                    }}
                    className="inline-flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow-xs transition-all"
                  >
                    <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                    {t(language, "Retry Scan")}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
        {/* AI Loading state overlay */}
        {isProcessing && !currentReport && (
          <div id="ai-loading-workspace" className="my-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 md:p-12 text-center shadow-md max-w-xl mx-auto flex flex-col items-center justify-center space-y-6 animate-fade-in">
            <div className="relative">
              {/* Spinning Ring */}
              <div className="h-16 w-16 rounded-full border-4 border-slate-100 dark:border-slate-800 border-t-blue-600 animate-spin" />
              <div className="absolute inset-0 flex items-center justify-center">
                <Sparkles className="h-6 w-6 text-amber-500 animate-pulse" />
              </div>
            </div>
            
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400 text-xs font-bold px-3 py-1 rounded-full animate-pulse">
                <span>{t(language, "Clinical Decoder Active")}</span>
                <span className="w-1.5 h-1.5 bg-blue-600 rounded-full animate-ping" />
              </div>
              <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 animate-pulse">{t(language, "MedClear AI is Deciphering")}</h3>
              <p className="text-sm text-slate-600 dark:text-slate-350 max-w-sm mx-auto leading-relaxed h-12 flex items-center justify-center font-semibold italic transition-all duration-300">
                "{getDynamicLoadingMessage(percentProgress)}"
              </p>
            </div>

            <div className="w-full space-y-2">
              <div className="flex justify-between items-center text-xs font-bold text-slate-400 dark:text-slate-500 max-w-xs mx-auto">
                <span>{t(language, "DECODING PROGRESS")}</span>
                <span className="text-blue-600 dark:text-blue-400 font-extrabold">{Math.round(percentProgress)}%</span>
              </div>
              <div className="w-full bg-slate-100 dark:bg-slate-850 h-2 rounded-full overflow-hidden max-w-xs mx-auto">
                <div 
                  className="bg-blue-600 h-full rounded-full transition-all duration-150" 
                  style={{ width: `${percentProgress}%` }}
                />
              </div>
            </div>

            <p className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold tracking-wide">{t(language, "Please keep this tab active. Real-time extraction typically takes 8-12 seconds.")}</p>
          </div>
        )}

        {/* Core Layout: Toggle between scan dashboard and results viewer */}
        {(currentReport || (isProcessing && currentReport)) ? (
          /* Render active report details (supports live streaming too) */
          <ReportViewer
            report={currentReport}
            originalImage={selectedImage}
            onClear={handleClear}
            language={language}
            isProcessing={isProcessing}
            percentProgress={percentProgress}
          />
        ) : !isProcessing && (
          /* Empty state: Select file, Capture camera, or View past History */
          <div id="app-landing-grid" className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            
            {/* Scan Capture Zone */}
            <div className="lg:col-span-2 space-y-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 md:p-8 shadow-sm">
                <div className="mb-6">
                  <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">{t(language, "Scan & Translate")}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {t(language, "MedClear reads messy doctor's handwriting or structured lab lists, instantly producing child-friendly card breakdowns.")}
                  </p>
                </div>

                <CameraCapture
                  onImageSelected={handleImageSelected}
                  onLoadDemo={handleLoadDemo}
                  isProcessing={isProcessing}
                  language={language}
                />
              </div>
            </div>

            {/* Sidebar: Scan History and Features info */}
            <div className="space-y-6">
              
              {/* Save History Panel */}
              <HistorySidebar
                history={history}
                onSelect={handleSelectHistory}
                onDelete={handleDeleteHistory}
                onClearAll={handleClearHistory}
                currentId={currentId}
                language={language}
              />

              {/* Features & Safe-Use Guide Card */}
              <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-sm relative overflow-hidden">
                <div className="absolute right-0 bottom-0 opacity-10 transform translate-x-4 translate-y-4">
                  <Shield className="h-40 w-40" />
                </div>
                <h3 className="text-sm font-bold uppercase tracking-wider text-emerald-400 mb-4">
                  {t(language, "How MedClear Works")}
                </h3>
                <ul className="space-y-4 text-xs text-slate-300">
                  <li className="flex items-start gap-2.5">
                    <span className="p-1 bg-slate-800 text-emerald-400 rounded-md font-bold text-[10px] leading-none flex-shrink-0">1</span>
                    <div>
                      <strong className="text-slate-100">{t(language, "Handwriting Deciphering:")}</strong>
                      <p className="mt-0.5 leading-relaxed text-[11px]">{t(language, "Corrects minor typographical slips and abbreviations from hasty medical handwriting.")}</p>
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="p-1 bg-slate-800 text-emerald-400 rounded-md font-bold text-[10px] leading-none flex-shrink-0">2</span>
                    <div>
                      <strong className="text-slate-100">{t(language, "Biomarker Assessment:")}</strong>
                      <p className="mt-0.5 leading-relaxed text-[11px]">{t(language, "Flags high/low lab results and relates chemical concepts to simple bodily functions.")}</p>
                    </div>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="p-1 bg-slate-800 text-emerald-400 rounded-md font-bold text-[10px] leading-none flex-shrink-0">3</span>
                    <div>
                      <strong className="text-slate-100">{t(language, "Explain Like I'm 10:")}</strong>
                      <p className="mt-0.5 leading-relaxed text-[11px]">{t(language, "Bridges frightening diagnoses or technical drug combinations with familiar childhood analogies.")}</p>
                    </div>
                  </li>
                </ul>
              </div>

            </div>

          </div>
        )}

      </main>

      {/* Footer */}
      <footer className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-8 text-center text-xs text-slate-400 dark:text-slate-500 mt-16 transition-colors duration-300" id="app-footer">
        <p>{t(language, "© 2026 MedClear AI. Powered by Google Gemini 3.5 Flash.")}</p>
        <p className="mt-1">{t(language, "For educational use only. Keep children safe & seek real medical guidance.")}</p>
      </footer>

    </div>
  );
}
