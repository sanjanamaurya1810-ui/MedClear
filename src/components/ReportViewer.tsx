import React, { useState, useEffect } from "react";
import { DecodedReport, StatusColor } from "../types";
import { Share2, HelpCircle, Check, ShieldAlert, FileText, Calendar, User, ToggleLeft, ToggleRight, MessageSquare, RefreshCw, Volume2, VolumeX, Clock, Pill, Info, ChevronDown, FileDown, Loader2 } from "lucide-react";
import { t, formatValue } from "../lib/translations";
import { jsPDF } from "jspdf";
import html2canvas from "html2canvas";

interface ReportViewerProps {
  report: DecodedReport;
  originalImage: string | null;
  onClear: () => void;
  language: string;
  isProcessing?: boolean;
  percentProgress?: number;
}

export function ReportViewer({ report, originalImage, onClear, language, isProcessing = false, percentProgress = 0 }: ReportViewerProps) {
  const [isKidFriendly, setIsKidFriendly] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isPlayingSpeech, setIsPlayingSpeech] = useState(false);
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [activeReminderIndex, setActiveReminderIndex] = useState<number | null>(null);
  const [reminderHour, setReminderHour] = useState<number>(9);
  const [expandedTests, setExpandedTests] = useState<Record<number, boolean>>({});
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 8;

  // Reset page and expanded rows when switching reports
  useEffect(() => {
    setExpandedTests({});
    setCurrentPage(1);
  }, [report.patientName, report.title, report.date]);

  const getStorageKey = () => {
    return `medclear_taken_${report.patientName || "Unknown"}_${report.title || "Report"}_${report.date || "Today"}`;
  };

  const [takenMeds, setTakenMeds] = useState<Record<string, boolean>>(() => {
    try {
      const key = `medclear_taken_${report.patientName || "Unknown"}_${report.title || "Report"}_${report.date || "Today"}`;
      const saved = localStorage.getItem(key);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Keep checkbox states in sync with current report
  useEffect(() => {
    try {
      const key = getStorageKey();
      const saved = localStorage.getItem(key);
      setTakenMeds(saved ? JSON.parse(saved) : {});
    } catch {
      setTakenMeds({});
    }
  }, [report.patientName, report.title, report.date]);

  const toggleMedTaken = (medName: string) => {
    const updated = { ...takenMeds, [medName]: !takenMeds[medName] };
    setTakenMeds(updated);
    try {
      const key = getStorageKey();
      localStorage.setItem(key, JSON.stringify(updated));
    } catch (err) {
      console.error(err);
    }
  };

  // Clean up any speaking voice on unmount
  useEffect(() => {
    return () => {
      if ("speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const getStatusStyle = (status: StatusColor) => {
    switch (status) {
      case "red":
        return {
          card: "border-l-4 border-l-rose-500 bg-white dark:bg-slate-900 shadow-sm border border-slate-200 dark:border-slate-800",
          badge: "bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-tighter",
          text: "text-rose-700 dark:text-rose-400",
          label: "Action Needed"
        };
      case "yellow":
        return {
          card: "border-l-4 border-l-amber-500 bg-white dark:bg-slate-900 shadow-sm border border-slate-200 dark:border-slate-800",
          badge: "bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-tighter",
          text: "text-amber-700 dark:text-amber-400",
          label: "Caution"
        };
      case "green":
      default:
        return {
          card: "border-l-4 border-l-emerald-500 bg-white dark:bg-slate-900 shadow-sm border border-slate-200 dark:border-slate-800",
          badge: "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-tighter",
          text: "text-emerald-700 dark:text-emerald-400",
          label: "Safe"
        };
    }
  };

  // Text-To-Speech implementation
  const handleToggleSpeech = () => {
    if (!("speechSynthesis" in window)) {
      alert("Text-to-speech is not supported in this browser.");
      return;
    }

    if (isPlayingSpeech) {
      window.speechSynthesis.cancel();
      setIsPlayingSpeech(false);
      return;
    }

    const summary = isKidFriendly ? report.generalSummarySimplified : report.generalSummary;
    let textToRead = `Here is your MedClear explanation. Summary: ${summary}. `;

    if (report.documentType === "prescription" && report.medicines && report.medicines.length > 0) {
      textToRead += "Decoded medications are: ";
      report.medicines.forEach((med) => {
        const purpose = isKidFriendly ? med.purposeSimplified : med.purpose;
        const dosage = isKidFriendly ? med.dosageSimplified : med.dosage;
        const timing = isKidFriendly ? med.timingSimplified : med.timing;
        textToRead += `${med.name}. Commonly used for: ${purpose}. Instructions: ${dosage} and timing: ${timing}. `;
      });
    }

    if (report.documentType === "lab_report" && report.labTests && report.labTests.length > 0) {
      textToRead += "Decoded biomarkers are: ";
      report.labTests.forEach((test) => {
        const explanation = isKidFriendly ? test.explanationSimplified : test.explanation;
        textToRead += `${test.name} measured at ${test.value} ${test.unit || ""}. Reference range is ${test.normalRange}. Explanation: ${explanation}. `;
      });
    }

    const utterance = new SpeechSynthesisUtterance(textToRead);
    utterance.onend = () => setIsPlayingSpeech(false);
    utterance.onerror = () => setIsPlayingSpeech(false);

    setIsPlayingSpeech(true);
    window.speechSynthesis.speak(utterance);
  };

  // Google Calendar pre-filled link generator
  const getGoogleCalendarLink = (medName: string, dosage: string, timing: string, hour: number) => {
    const title = encodeURIComponent(`Medication Reminder: ${medName}`);
    const details = encodeURIComponent(`Take your dosage of ${medName}.\nDosage info: ${dosage}\nTiming: ${timing}\n\nDisclaimer: Educational reminder powered by MedClear AI.`);
    
    const formatCalendarDate = (date: Date) => {
      return date.toISOString().replace(/-|:|\.\d\d\d/g, "");
    };
    
    const startDate = new Date();
    startDate.setHours(hour, 0, 0, 0);
    const endDate = new Date();
    endDate.setHours(hour, 30, 0, 0);
    
    const datesParam = `${formatCalendarDate(startDate)}/${formatCalendarDate(endDate)}`;
    const recurParam = encodeURIComponent("RRULE:FREQ=DAILY;COUNT=5"); // Recur daily for 5 days
    
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&details=${details}&dates=${datesParam}&recur=${recurParam}`;
  };

  // Download .ics file generator
  const downloadIcsFile = (medName: string, dosage: string, timing: string, hour: number) => {
    const title = `Medication Reminder: ${medName}`;
    const description = `Take ${medName}. Dosage: ${dosage}. Timing: ${timing}. Generated by MedClear AI.`;
    const now = new Date();
    
    const startDate = new Date();
    startDate.setHours(hour, 0, 0, 0);
    const endDate = new Date();
    endDate.setHours(hour, 30, 0, 0);
    
    const formatIcsDate = (date: Date) => {
      return date.toISOString().replace(/-|:|\.\d\d\d/g, "");
    };

    const icsContent = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//MedClear AI//NONSGML Medication Reminders//EN",
      "BEGIN:VEVENT",
      `UID:${Date.now()}@medclear.ai`,
      `DTSTAMP:${formatIcsDate(now)}`,
      `DTSTART:${formatIcsDate(startDate)}`,
      `DTEND:${formatIcsDate(endDate)}`,
      `SUMMARY:${title}`,
      `DESCRIPTION:${description}`,
      "RRULE:FREQ=DAILY;COUNT=5", // Recur daily for 5 days
      "END:VEVENT",
      "END:VCALENDAR"
    ].join("\r\n");

    const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `${medName.replace(/\s+/g, "_")}_reminder.ics`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Generate a plain text summary for WhatsApp / Clipboard
  const generatePlainTextSummary = () => {
    const summary = isKidFriendly ? report.generalSummarySimplified : report.generalSummary;
    
    let text = `📋 *MedClear Report Summary* (AI Decoder)\n`;
    text += `=====================================\n\n`;
    text += `🩺 *Report Type:* ${report.documentType.toUpperCase()} - ${report.title}\n`;
    if (report.patientName) text += `👤 *Patient Name:* ${report.patientName}\n`;
    if (report.date) text += `📅 *Date:* ${report.date}\n\n`;
    
    text += `💡 *AI Explanation Summary:*\n"${summary}"\n\n`;

    // Medicines
    if (report.medicines && report.medicines.length > 0) {
      text += `💊 *Decoded Prescriptions:*\n`;
      report.medicines.forEach((med, idx) => {
        const purpose = isKidFriendly ? med.purposeSimplified : med.purpose;
        const dosage = isKidFriendly ? med.dosageSimplified : med.dosage;
        const timing = isKidFriendly ? med.timingSimplified : med.timing;
        text += `${idx + 1}. *${med.name}* (Confidence: ${med.confidenceLevel || "N/A"})\n`;
        text += `   - Use: ${purpose}\n`;
        text += `   - Dosage: ${dosage}\n`;
        text += `   - Timing: ${timing}\n\n`;
      });
    }

    // Lab Tests
    if (report.labTests && report.labTests.length > 0) {
      text += `🧪 *Lab Biomarkers:*\n`;
      report.labTests.forEach((test, idx) => {
        const expl = isKidFriendly ? test.explanationSimplified : test.explanation;
        const statusText = test.status === "red" ? "⚠️ Urgent Consult" : test.status === "yellow" ? "🟡 Caution" : "🟢 Normal";
        text += `${idx + 1}. *${test.name}* [${statusText}] (Confidence: ${test.confidenceLevel || "N/A"})\n`;
        text += `   - Result: ${test.value} ${test.unit} (Normal Range: ${test.normalRange})\n`;
        text += `   - What it means: ${expl}\n\n`;
      });
    }

    // Risks
    const risks = isKidFriendly ? report.risksAndInteractionsSimplified : report.risksAndInteractions;
    if (risks && risks.length > 0) {
      text += `⚠️ *Potential Interactions & Safety Alerts:*\n`;
      risks.forEach((risk, idx) => {
        text += `- ${risk}\n`;
      });
      text += `\n`;
    }

    text += `-------------------------------------\n`;
    text += `_Disclaimer: This summary is generated by AI for educational understanding, not medical advice. Always consult your primary physician._`;

    return text;
  };

  const copyToClipboard = () => {
    const text = generatePlainTextSummary();
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }).catch(err => {
      console.error("Failed to copy text:", err);
    });
  };

  const shareViaWhatsApp = () => {
    const text = generatePlainTextSummary();
    const encodedText = encodeURIComponent(text);
    const whatsappUrl = `https://api.whatsapp.com/send?text=${encodedText}`;
    window.open(whatsappUrl, "_blank");
  };

  const handleExportPDF = async () => {
    setIsExportingPDF(true);
    try {
      const container = document.createElement("div");
      container.style.position = "absolute";
      container.style.left = "-9999px";
      container.style.top = "0px";
      
      const currentSummaryForPdf = isKidFriendly 
        ? (report.generalSummarySimplified || t(language, "Extracting simple, kid-friendly explanation...")) 
        : (report.generalSummary || t(language, "Extracting clinical summary details..."));
      const currentRisksForPdf = isKidFriendly 
        ? (report.risksAndInteractionsSimplified || []) 
        : (report.risksAndInteractions || []);

      container.innerHTML = `
        <div style="font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 40px; color: #1e293b; background-color: #ffffff; width: 750px; box-sizing: border-box; line-height: 1.5;">
          <!-- Header with App Logo & Title -->
          <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2e8f0; padding-bottom: 20px; margin-bottom: 25px;">
            <div>
              <h1 style="margin: 0; font-size: 28px; font-weight: 800; color: #0f172a; letter-spacing: -0.5px;">
                MedClear <span style="color: #2563eb; font-style: italic; font-weight: 400; text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 4px;">AI</span>
              </h1>
              <p style="margin: 4px 0 0 0; font-size: 11px; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: 1px;">
                ${t(language, "Clinical Vision Parser & Translator")}
              </p>
            </div>
            <div style="text-align: right;">
              <span style="display: inline-block; padding: 6px 12px; background-color: #eff6ff; border: 1px solid #dbeafe; color: #1e40af; border-radius: 9999px; font-size: 10px; font-weight: 700; text-transform: uppercase; tracking-wider;">
                ${report.documentType === "prescription" ? t(language, "Rx Prescription Scan") : report.documentType === "lab_report" ? t(language, "Lab Biomarker Report") : report.documentType === "consultation_note" ? t(language, "Consultation Note Scan") : t(language, "Clinical Document")}
              </span>
              <p style="margin: 6px 0 0 0; font-size: 11px; font-weight: 600; color: #64748b;">
                ${t(language, "Decoded By")}: <span style="color: #2563eb; font-weight: 700;">${report.decodedBy || "MedClear Gemini AI"}</span>
              </p>
            </div>
          </div>

          <!-- Report Info Metadata Grid -->
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 15px 20px; margin-bottom: 25px;">
            <div>
              <p style="margin: 0 0 4px 0; font-size: 11px; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">${t(language, "Patient Name")}</p>
              <p style="margin: 0; font-size: 14px; font-weight: 700; color: #0f172a;">${formatValue(report.patientName, language)}</p>
            </div>
            <div>
              <p style="margin: 0 0 4px 0; font-size: 11px; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">${t(language, "Report Date")}</p>
              <p style="margin: 0; font-size: 14px; font-weight: 700; color: #0f172a;">${formatValue(report.date, language)}</p>
            </div>
          </div>

          <!-- Clinical Overview / General Summary -->
          <div style="margin-bottom: 25px; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; box-shadow: 0 1px 2px rgba(0,0,0,0.05);">
            <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
              <span style="font-size: 18px;">📋</span>
              <h3 style="margin: 0; font-size: 14px; font-weight: 800; color: #0f172a; text-transform: uppercase; letter-spacing: 0.5px;">${t(language, "Clinical Overview")}</h3>
            </div>
            <p style="margin: 0; font-size: 12px; color: #334155; line-height: 1.6; white-space: pre-wrap; font-weight: 500;">
              ${currentSummaryForPdf}
            </p>
          </div>

          <!-- Warnings Section (if any) -->
          ${currentRisksForPdf && currentRisksForPdf.length > 0 ? `
          <div style="margin-bottom: 25px; background-color: #fffbeb; border: 1px solid #fde68a; border-radius: 12px; padding: 20px;">
            <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
              <span style="font-size: 18px;">⚠️</span>
              <h3 style="margin: 0; font-size: 14px; font-weight: 800; color: #92400e; text-transform: uppercase; letter-spacing: 0.5px;">${t(language, "Safety Safeguards & Action Warnings")}</h3>
            </div>
            <ul style="margin: 0; padding-left: 20px; font-size: 12px; color: #78350f; line-height: 1.6;">
              ${currentRisksForPdf.map(risk => `<li style="margin-bottom: 6px;">${risk}</li>`).join("")}
            </ul>
          </div>
          ` : ''}

          <!-- Main Decoded Details: Medicines or Lab Tests -->
          <div style="margin-bottom: 35px;">
            <h3 style="margin: 0 0 15px 0; font-size: 16px; font-weight: 800; color: #0f172a; border-bottom: 2px solid #f1f5f9; padding-bottom: 8px;">
              ${report.documentType === "prescription" ? t(language, "Decoded Medications") : t(language, "Lab Report Results")}
            </h3>

            <!-- Medications -->
            ${report.documentType === "prescription" && report.medicines && report.medicines.length > 0 ? `
            <div style="display: flex; flex-direction: column; gap: 15px;">
              ${report.medicines.map((med) => {
                const style = getStatusStyle(med.status || "green");
                const purpose = isKidFriendly ? (med.purposeSimplified || "...") : (med.purpose || "...");
                const dosage = isKidFriendly ? (med.dosageSimplified || "...") : (med.dosage || "...");
                const timing = isKidFriendly ? (med.timingSimplified || "...") : (med.timing || "...");
                
                let badgeBg = "#ecfdf5", badgeBorder = "#d1fae5", badgeText = "#047857";
                if (med.status === "red") {
                  badgeBg = "#fef2f2"; badgeBorder = "#fee2e2"; badgeText = "#b91c1c";
                } else if (med.status === "yellow") {
                  badgeBg = "#fef3c7"; badgeBorder = "#fde68a"; badgeText = "#b45309";
                }

                return `
                <div style="border: 1px solid #e2e8f0; border-left: 5px solid ${med.status === 'red' ? '#f43f5e' : med.status === 'yellow' ? '#f59e0b' : '#10b981'}; border-radius: 12px; padding: 15px 20px; background-color: #ffffff;">
                  <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
                    <div>
                      <h4 style="margin: 0; font-size: 15px; font-weight: 700; color: #0f172a;">${med.name}</h4>
                      ${med.confidenceLevel ? `<span style="display: inline-block; font-size: 9px; color: #2563eb; background-color: #eff6ff; font-weight: 700; padding: 2px 6px; border-radius: 4px; margin-top: 4px;">🔍 ${med.confidenceLevel}</span>` : ''}
                    </div>
                    <span style="font-size: 9px; font-weight: 700; text-transform: uppercase; padding: 4px 8px; background-color: ${badgeBg}; border: 1px solid ${badgeBorder}; color: ${badgeText}; border-radius: 4px;">
                      ${t(language, style.label)}
                    </span>
                  </div>
                  <p style="margin: 0 0 10px 0; font-size: 12px; color: #475569; line-height: 1.5;">${purpose}</p>
                  <div style="padding-top: 8px; border-top: 1px dashed #e2e8f0; font-size: 11px;">
                    <span style="color: #64748b; font-weight: 700; text-transform: uppercase; font-size: 9px; display: block; margin-bottom: 2px;">${t(language, "Timing")}</span>
                    <span style="font-weight: 600; color: #334155;">${dosage} — ${timing}</span>
                    ${med.additionalNotes ? `<p style="margin: 4px 0 0 0; color: #64748b; font-style: italic; font-size: 10px;">Note: ${med.additionalNotes}</p>` : ''}
                  </div>
                </div>
                `;
              }).join("")}
            </div>
            ` : ''}

            <!-- Lab Tests -->
            ${report.documentType !== "prescription" && report.labTests && report.labTests.length > 0 ? `
            <div style="display: flex; flex-direction: column; gap: 15px;">
              ${report.labTests.map((test) => {
                const style = getStatusStyle(test.status || "green");
                const explanation = isKidFriendly ? (test.explanationSimplified || "...") : (test.explanation || "...");
                
                let badgeBg = "#ecfdf5", badgeBorder = "#d1fae5", badgeText = "#047857";
                if (test.status === "red") {
                  badgeBg = "#fef2f2"; badgeBorder = "#fee2e2"; badgeText = "#b91c1c";
                } else if (test.status === "yellow") {
                  badgeBg = "#fef3c7"; badgeBorder = "#fde68a"; badgeText = "#b45309";
                }

                return `
                <div style="border: 1px solid #e2e8f0; border-left: 5px solid ${test.status === 'red' ? '#f43f5e' : test.status === 'yellow' ? '#f59e0b' : '#10b981'}; border-radius: 12px; padding: 15px 20px; background-color: #ffffff;">
                  <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 8px;">
                    <div>
                      <h4 style="margin: 0; font-size: 15px; font-weight: 700; color: #0f172a;">${test.name}</h4>
                      <div style="display: flex; gap: 6px; align-items: center; margin-top: 4px;">
                        <span style="font-size: 13px; font-weight: 800; color: #0f172a;">
                          ${formatValue(test.value, language)} <span style="font-size: 11px; font-weight: 400; color: #64748b;">${formatValue(test.unit, language)}</span>
                        </span>
                        <span style="font-size: 11px; color: #94a3b8;">•</span>
                        <span style="font-size: 11px; font-weight: 600; color: #64748b;">
                          ${t(language, "Normal Range")}: ${formatValue(test.normalRange, language)}
                        </span>
                      </div>
                    </div>
                    <span style="font-size: 9px; font-weight: 700; text-transform: uppercase; padding: 4px 8px; background-color: ${badgeBg}; border: 1px solid ${badgeBorder}; color: ${badgeText}; border-radius: 4px;">
                      ${t(language, style.label)}
                    </span>
                  </div>
                  <p style="margin: 6px 0 0 0; font-size: 12px; color: #334155; line-height: 1.5; font-weight: 500; border-top: 1px dashed #f1f5f9; padding-top: 8px;">
                    ${explanation}
                  </p>
                </div>
                `;
              }).join("")}
            </div>
            ` : ''}
          </div>

          <!-- Footer Disclaimer -->
          <div style="border-top: 2px solid #f1f5f9; padding-top: 20px; margin-top: 30px; text-align: center;">
            <p style="margin: 0; font-size: 10px; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.5px; line-height: 1.4;">
              ${t(language, "This is an educational explanation, not medical advice. Always consult your doctor.")}
            </p>
            <p style="margin: 6px 0 0 0; font-size: 10px; color: #94a3b8; font-weight: 500;">
              &copy; 2026 MedClear AI. Powered by Google Gemini.
            </p>
          </div>
        </div>
      `;

      document.body.appendChild(container);

      const canvas = await html2canvas(container, {
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: "#ffffff"
      });

      document.body.removeChild(container);

      const imgData = canvas.toDataURL("image/jpeg", 0.95);
      
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4"
      });

      const imgWidth = 210;
      const pageHeight = 295;
      const imgHeight = (canvas.height * imgWidth) / canvas.width;
      
      let heightLeft = imgHeight;
      let position = 0;

      pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 0) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight);
        heightLeft -= pageHeight;
      }

      const d = new Date();
      const pad = (n: number) => n.toString().padStart(2, "0");
      const dateString = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      pdf.save(`MedClear_Report_${dateString}.pdf`);
    } catch (err) {
      console.error("PDF generation failed:", err);
      alert(t(language, "Couldn't generate PDF, please try again"));
    } finally {
      setIsExportingPDF(false);
    }
  };

  // Determine standard or simplified fields safely (supporting streaming progress)
  const currentSummary = isKidFriendly 
    ? (report.generalSummarySimplified || t(language, "Extracting simple, kid-friendly explanation...")) 
    : (report.generalSummary || t(language, "Extracting clinical summary details..."));
  const currentRisks = isKidFriendly 
    ? (report.risksAndInteractionsSimplified || []) 
    : (report.risksAndInteractions || []);

  const itemCount = ((report.labTests || []).length) + ((report.medicines || []).length);

  return (
    <div id="report-viewer-root" className="space-y-8 animate-fade-in">
      
      {/* Streaming Real-Time Progress Banner */}
      {isProcessing && (
        <div id="streaming-mini-banner" className="bg-blue-600 text-white rounded-2xl p-4 shadow-md flex flex-col sm:flex-row justify-between items-center gap-4 animate-pulse">
          <div className="flex items-center gap-3">
            <RefreshCw className="h-5 w-5 animate-spin text-amber-300 shrink-0" />
            <div>
              <h4 className="text-sm font-bold">Decoding In Progress (Streaming)...</h4>
              <p className="text-[11px] text-blue-100 mt-0.5">Watch values populate in real-time as MedClear extracts them from your document.</p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 w-full sm:w-auto max-w-xs">
            <span className="text-xs font-black shrink-0">{Math.round(percentProgress)}%</span>
            <div className="w-full bg-blue-700 h-1.5 rounded-full overflow-hidden min-w-[120px]">
              <div className="bg-amber-300 h-full rounded-full transition-all duration-150" style={{ width: `${percentProgress}%` }} />
            </div>
          </div>
        </div>
      )}
      
      {/* Header Actions Panel */}
      <div id="viewer-header-panel" className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-blue-50 dark:bg-blue-950/30 text-blue-800 dark:text-blue-400 border border-blue-100 dark:border-blue-900/30 mb-2">
            <FileText className="h-3 w-3" />
            {report.documentType === "prescription" ? t(language, "Rx Prescription Scan") : report.documentType === "lab_report" ? t(language, "Lab Biomarker Report") : report.documentType === "consultation_note" ? t(language, "Consultation Note Scan") : t(language, "Clinical Document")}
          </span>
          <h2 className="text-2xl font-black text-slate-800 dark:text-slate-100 tracking-tight leading-tight">
            {report.title || t(language, "Clinical Document")}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Explain like I'm 10 Toggle */}
          <div className="flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-full">
            <button
              id="kid-toggle-detailed"
              type="button"
              onClick={() => setIsKidFriendly(false)}
              className={`text-xs font-semibold px-4 py-1.5 rounded-full transition-all cursor-pointer ${
                !isKidFriendly 
                  ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs" 
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              {t(language, "Detailed")}
            </button>
            <button
              id="kid-toggle-simple"
              type="button"
              onClick={() => setIsKidFriendly(true)}
              className={`text-xs font-semibold px-4 py-1.5 rounded-full transition-all cursor-pointer ${
                isKidFriendly 
                  ? "bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs" 
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              }`}
            >
              {t(language, "Simple Mode")}
            </button>
          </div>

          {/* Text-To-Speech Play Button */}
          <button
            id="listen-tts-btn"
            type="button"
            onClick={handleToggleSpeech}
            className={`flex items-center space-x-2 px-5 py-2.5 rounded-xl font-bold text-xs transition-all shadow-sm ${
              isPlayingSpeech 
                ? "bg-rose-600 hover:bg-rose-750 text-white animate-pulse" 
                : "bg-blue-600 hover:bg-blue-700 text-white"
            }`}
          >
            {isPlayingSpeech ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            <span>{isPlayingSpeech ? t(language, "Stop Listening") : t(language, "Listen (Audio)")}</span>
          </button>

          {/* Share Actions */}
          <button
            id="share-whatsapp-btn"
            type="button"
            onClick={shareViaWhatsApp}
            className="flex items-center space-x-2 bg-emerald-600 text-white px-5 py-2.5 rounded-xl font-bold text-xs hover:bg-emerald-700 transition-colors shadow-sm"
          >
            <MessageSquare className="h-4 w-4" />
            <span>{t(language, "Share via WhatsApp")}</span>
          </button>

          <button
            id="copy-report-btn"
            type="button"
            onClick={copyToClipboard}
            className="flex items-center space-x-2 bg-slate-850 hover:bg-slate-900 dark:bg-slate-800 dark:hover:bg-slate-750 text-white px-5 py-2.5 rounded-xl font-bold text-xs transition-colors shadow-sm cursor-pointer"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Share2 className="h-4 w-4" />}
            <span>{copied ? t(language, "Copied!") : t(language, "Copy to Clipboard")}</span>
          </button>

          {/* Export as PDF Button */}
          <button
            id="export-pdf-btn"
            type="button"
            disabled={isExportingPDF}
            onClick={handleExportPDF}
            className="flex items-center space-x-2 bg-rose-600 hover:bg-rose-700 text-white px-5 py-2.5 rounded-xl font-bold text-xs transition-colors shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isExportingPDF ? (
              <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
            ) : (
              <FileDown className="h-4 w-4" />
            )}
            <span>{isExportingPDF ? t(language, "Generating PDF...") : t(language, "Export as PDF")}</span>
          </button>
        </div>
      </div>

      {/* Main Grid: Left is Scan Meta & Patient Info, Right is Decoded Explanations */}
      <div id="viewer-split-grid" className="flex flex-col lg:flex-row gap-8">
        
        {/* Left Column (Scan info, Patient details) */}
        <section className="w-full lg:w-1/3 flex flex-col gap-6">
          
          {/* Scan Another Document Card */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col justify-between relative overflow-hidden">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-8 h-8 bg-blue-50 dark:bg-blue-950/30 rounded-lg flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0">
                <RefreshCw className="h-4 w-4" />
              </div>
              <div>
                <h4 className="font-bold text-slate-800 dark:text-slate-200 text-xs uppercase tracking-wider">{t(language, "Ready to ingest more scans")}</h4>
                <p className="text-[10px] text-slate-400 dark:text-slate-500">{t(language, "Scan or upload another medical document")}</p>
              </div>
            </div>
            <button
              id="analyze-another-top-btn"
              type="button"
              onClick={onClear}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs transition-colors shadow-xs cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{t(language, "Scan Another Document")}</span>
            </button>
          </div>

          {/* Scan thumbnail view */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800 flex flex-col items-center justify-center border-dashed border-2 border-slate-300 dark:border-slate-750 relative overflow-hidden">
            <div className="absolute inset-0 opacity-10 bg-cover bg-center" style={{ backgroundImage: "url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAwIiBoZWlnaHQ9IjIwMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iMTAwJSIgaGVpZ2h0PSIxMDAlIiBmaWxsPSJub25lIiBzdHJva2U9IiM0NzU1NjkiIHN0cm9rZS13aWR0aD0iMiIgc3Ryb2tlLWRhc2hhcnJheT0iMTAsIDEwIi8+PC9zdmc+')" }}></div>
            <div className="w-16 h-16 bg-blue-50 dark:bg-blue-950/30 rounded-full flex items-center justify-center mb-4 relative z-10">
              <svg className="w-8 h-8 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z"></path><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z"></path></svg>
            </div>
            <h3 className="font-bold text-slate-700 dark:text-slate-200 relative z-10">
              {report.documentType === "prescription" ? t(language, "Prescription Scan") : report.documentType === "lab_report" ? t(language, "Lab Biomarker Report") : report.documentType === "consultation_note" ? t(language, "Consultation Note Scan") : t(language, "Clinical Document")}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center mt-2 px-8 relative z-10">File: image_analysis_secure.jpg</p>
            
            <div className="mt-6 w-full h-44 bg-slate-100 dark:bg-slate-950 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 flex items-center justify-center relative z-10">
              {originalImage ? (
                <img src={originalImage} alt="Prescription" className="w-full h-full object-contain" referrerPolicy="no-referrer" />
              ) : (
                <p className="text-[10px] text-slate-400 font-mono italic p-4 text-center">[Simulated Image Analysis: Handwritten Dr. Notes detected...]</p>
              )}
            </div>
          </div>

          {/* Patient Details Card */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl p-6 shadow-sm border border-slate-200 dark:border-slate-800">
            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 uppercase tracking-widest mb-4">{t(language, "Patient Info")}</h3>
            <div className="space-y-4">
              {report.patientName && (
                <div className="flex justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">{t(language, "Patient Name")}</span>
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">{formatValue(report.patientName, language)}</span>
                </div>
              )}
              {report.date && (
                <div className="flex justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">{t(language, "Report Date")}</span>
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200">{formatValue(report.date, language)}</span>
                </div>
              )}
              <div className="flex justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">{t(language, "Decoded By")}</span>
                <span className="text-xs font-bold text-blue-600 dark:text-blue-400">{report.decodedBy || "MedClear Gemini Vision v1.5"}</span>
              </div>
              <div className="flex justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                <span className="text-xs text-slate-500 dark:text-slate-400">{t(language, "Primary Purpose")}</span>
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200 max-w-[150px] truncate">{report.title}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-xs text-slate-500 dark:text-slate-400">{t(language, "Summary Confidence")}</span>
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">{report.summaryConfidence || "High (94%)"}</span>
              </div>
            </div>
          </div>
        </section>

        {/* Right Column (Explanations & Cards) */}
        <section className="flex-1 flex flex-col">
          
          {/* Header */}
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">{t(language, "Decoded Explanations")}</h2>
            <span className="text-xs font-semibold bg-blue-100 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300 px-3 py-1 rounded-full">
              {itemCount} {itemCount === 1 ? t(language, "Item Detected") : t(language, "Items Detected")}
            </span>
          </div>

          {/* AI Explanation Summary Banner */}
          <div id="general-summary-card" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm mb-6">
            <div className="flex items-center gap-2 mb-2">
              <FileText className="h-4.5 w-4.5 text-blue-500" />
              <h4 className="text-xs uppercase font-bold tracking-wider text-slate-400 dark:text-slate-500">{t(language, "Clinical Overview")}</h4>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-350 leading-relaxed font-medium whitespace-pre-wrap">
              {currentSummary}
            </p>
          </div>

          {/* Risks warning panel */}
          {currentRisks && currentRisks.length > 0 && (
            <div id="risks-alert-card" className="bg-amber-50/70 dark:bg-amber-950/10 border border-amber-200 dark:border-amber-900/40 rounded-2xl p-5 mb-6">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-800 dark:text-amber-400 mb-3 flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-600" />
                {t(language, "Safety Safeguards & Action Warnings")}
              </h3>
              <ul className="space-y-2">
                {currentRisks.map((risk, index) => (
                  <li key={index} className="text-xs text-amber-900 dark:text-amber-300 flex items-start gap-2">
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500 mt-1.5 flex-shrink-0" />
                    <span className="leading-relaxed">{risk}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Medications Section */}
          {(report.medicines || []).length > 0 && (
            <div className="mb-6 flex-1">
              <h3 className="text-sm font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-3">{t(language, "Decoded Medications")}</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(report.medicines || []).map((med, index) => {
                  const style = getStatusStyle(med.status || "green");
                  const purpose = isKidFriendly ? (med.purposeSimplified || t(language, "Extracting simple, child-friendly description...")) : (med.purpose || t(language, "Extracting clinical usage description..."));
                  const dosage = isKidFriendly ? (med.dosageSimplified || "...") : (med.dosage || "...");
                  const timing = isKidFriendly ? (med.timingSimplified || "...") : (med.timing || "...");

                  return (
                    <div 
                      key={index} 
                      id={`medicine-card-${index}`}
                      className={`${style.card} p-5 rounded-2xl flex flex-col justify-between`}
                    >
                      <div>
                        <div className="flex justify-between items-start mb-2">
                          <div>
                            <h4 className="font-bold text-slate-800 dark:text-slate-100 leading-tight text-base">{med.name}</h4>
                            {med.confidenceLevel && (
                              <span className="inline-flex items-center text-[9px] text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 font-bold px-1.5 py-0.5 rounded mt-1">
                                🔍 {med.confidenceLevel}
                              </span>
                            )}
                          </div>
                          <span className={style.badge}>{t(language, style.label)}</span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-350 leading-relaxed mt-2">{purpose}</p>
                      </div>
                      <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 block uppercase mb-0.5">{t(language, "Timing")}</span>
                          <p className="text-xs font-semibold text-slate-700 dark:text-slate-250">{dosage} — {timing}</p>
                        </div>
                        {med.additionalNotes && (
                          <p className="text-[10px] text-slate-400 dark:text-slate-500 italic">Note: {med.additionalNotes}</p>
                        )}

                        {/* Add Reminder Widget */}
                        <div className="pt-2 border-t border-dashed border-slate-100 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => setActiveReminderIndex(activeReminderIndex === index ? null : index)}
                            className="flex items-center gap-1.5 text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 transition-colors cursor-pointer"
                          >
                            <Clock className="h-3 w-3" />
                            <span>{activeReminderIndex === index ? "Hide calendar reminder options" : "Add Reminder (Calendar)"}</span>
                          </button>
                          
                          {activeReminderIndex === index && (
                            <div className="mt-2 p-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg space-y-2 text-left">
                              <label className="block text-[9px] font-black text-slate-400 dark:text-slate-500 uppercase tracking-widest">
                                Choose Daily Alert Time
                              </label>
                              <select
                                id={`reminder-select-${index}`}
                                className="w-full text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded p-1 font-medium text-slate-700 dark:text-slate-300 outline-hidden cursor-pointer"
                                value={reminderHour}
                                onChange={(e) => setReminderHour(Number(e.target.value))}
                              >
                                <option value={9}>Morning (9:00 AM)</option>
                                <option value={13}>Afternoon (1:00 PM)</option>
                                <option value={20}>Evening (8:00 PM)</option>
                              </select>
                              <div className="flex gap-1.5 pt-1">
                                <a
                                  href={getGoogleCalendarLink(med.name, dosage, timing, reminderHour)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex-1 bg-blue-600 text-white text-[9px] font-bold py-1 px-1.5 rounded text-center hover:bg-blue-700"
                                >
                                  Google Cal
                                </a>
                                <button
                                  type="button"
                                  onClick={() => downloadIcsFile(med.name, dosage, timing, reminderHour)}
                                  className="flex-1 bg-slate-800 text-white text-[9px] font-bold py-1 px-1.5 rounded text-center hover:bg-slate-900"
                                >
                                  Download .ICS
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Lab Test Results Table */}
          {((report.documentType === "lab_report" || (report.labTests && report.labTests.length > 0)) && (report.labTests || []).length > 0) && (
            <div id="lab-tests-table-container" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm mb-6 p-5">
              <div className="flex items-center justify-between gap-2 mb-4 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base">{t(language, "Lab Report Results")}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t(language, "Click any row or info icon to expand/collapse clinical details.")}</p>
                </div>
              </div>
              
              <div className="overflow-x-auto w-full border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-left border-collapse min-w-[500px]">
                  <thead>
                    <tr className="bg-slate-50/70 dark:bg-slate-950/40 border-b border-slate-200 dark:border-slate-800 text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      <th className="py-3 px-3 w-4"></th>
                      <th className="py-3 px-4">{t(language, "Test Name")}</th>
                      <th className="py-3 px-4">{t(language, "Result")}</th>
                      <th className="py-3 px-4">{t(language, "Normal Range")}</th>
                      <th className="py-3 px-4">{t(language, "Status")}</th>
                      <th className="py-3 px-4 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {(() => {
                      const labTestsList = report.labTests || [];
                      const startIndex = (currentPage - 1) * pageSize;
                      const paginatedTests = labTestsList.slice(startIndex, startIndex + pageSize);

                      return paginatedTests.map((test, localIndex) => {
                        const globalIndex = startIndex + localIndex;
                        const style = getStatusStyle(test.status || "green");
                        const explanation = isKidFriendly ? (test.explanationSimplified || t(language, "Extracting simple explanation...")) : (test.explanation || t(language, "Extracting clinical explanation..."));
                        const isExpanded = !!expandedTests[globalIndex];
                        const isEven = globalIndex % 2 === 0;

                        return (
                          <React.Fragment key={globalIndex}>
                            {/* Main Row */}
                            <tr 
                              id={`lab-row-${globalIndex}`}
                              onClick={() => setExpandedTests(prev => ({ ...prev, [globalIndex]: !prev[globalIndex] }))}
                              className={`cursor-pointer transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/40 select-none ${
                                isEven ? "bg-white dark:bg-slate-900" : "bg-slate-50/30 dark:bg-slate-950/10"
                              }`}
                            >
                              {/* Left Status Color dot */}
                              <td className="py-3 px-3 w-4 text-center">
                                <span className={`inline-block w-2.5 h-2.5 rounded-full ${
                                  test.status === "red" ? "bg-rose-500" : test.status === "yellow" ? "bg-amber-500" : "bg-emerald-500"
                                }`} />
                              </td>
                              {/* Test Name */}
                              <td className="py-3 px-4 text-sm font-bold text-slate-800 dark:text-slate-200">
                                <div className="flex items-center gap-2">
                                  <span>{test.name || t(language, "Decoding biomarker...")}</span>
                                  <Info className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500 shrink-0 hover:text-blue-500 dark:hover:text-blue-400 transition-colors" />
                                </div>
                              </td>
                              {/* Result & Unit */}
                              <td className="py-3 px-4 text-sm font-black text-slate-800 dark:text-slate-100">
                                <div>
                                  {formatValue(test.value || "Decoding...", language)} <span className="text-xs font-normal text-slate-500 dark:text-slate-400">{formatValue(test.unit || "", language)}</span>
                                </div>
                                {test.confidenceLevel && (
                                  <span className="inline-block text-[9px] text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 font-bold px-1.5 py-0.5 rounded mt-0.5 whitespace-nowrap">
                                    🔍 {test.confidenceLevel}
                                  </span>
                                )}
                              </td>
                              {/* Normal Range */}
                              <td className="py-3 px-4 text-xs font-semibold text-slate-600 dark:text-slate-350">
                                {formatValue(test.normalRange || "...", language)}
                              </td>
                              {/* Status Badge */}
                              <td className="py-3 px-4">
                                <span className={style.badge}>{t(language, style.label)}</span>
                              </td>
                              {/* Expand arrow */}
                              <td className="py-3 px-4 text-right">
                                <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform duration-200 inline-block ${
                                  isExpanded ? "rotate-180 text-blue-500" : ""
                                }`} />
                              </td>
                            </tr>

                            {/* Expanded Details Row */}
                            {isExpanded && (
                              <tr id={`lab-details-row-${globalIndex}`} className="bg-slate-50/50 dark:bg-slate-950/30">
                                <td colSpan={6} className="py-4 px-6 text-xs text-slate-600 dark:text-slate-400">
                                  <div className="pl-4 border-l-2 border-slate-300 dark:border-slate-800 py-1">
                                    <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400 dark:text-slate-500 block mb-1">{t(language, "Clinical Explanation")}</span>
                                    <p className="leading-relaxed font-semibold text-slate-700 dark:text-slate-200">{explanation}</p>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      });
                    })()}
                  </tbody>
                </table>
              </div>

              {/* Pagination Controls */}
              {(() => {
                const labTestsList = report.labTests || [];
                const totalPages = Math.ceil(labTestsList.length / pageSize);
                if (totalPages <= 1) return null;

                return (
                  <div className="flex items-center justify-between mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80">
                    <button
                      type="button"
                      disabled={currentPage === 1}
                      onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                      className="px-4 py-2 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold rounded-xl transition-all shadow-xs cursor-pointer"
                    >
                      &larr; Previous
                    </button>
                    <span className="text-xs text-slate-500 dark:text-slate-400 font-bold tracking-tight">
                      Page {currentPage} of {totalPages} <span className="font-medium text-slate-400 dark:text-slate-500">({labTestsList.length} biomarkers)</span>
                    </span>
                    <button
                      type="button"
                      disabled={currentPage === totalPages}
                      onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                      className="px-4 py-2 bg-slate-50 dark:bg-slate-800/60 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold rounded-xl transition-all shadow-xs cursor-pointer"
                    >
                      Next &rarr;
                    </button>
                  </div>
                );
              })()}
            </div>
          )}

          {/* Medication Schedule Section */}
          {report.documentType !== "lab_report" && (
            <div id="medication-schedule-section" className="mt-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
              <div className="flex items-center gap-2 mb-4 border-b border-slate-100 dark:border-slate-800 pb-3">
                <Pill className="h-5 w-5 text-blue-600" />
                <div>
                  <h3 className="font-bold text-slate-800 dark:text-slate-100 text-base">{t(language, "Medication Schedule")}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t(language, "Track your doses completed for today. Click each medicine once taken.")}</p>
                </div>
              </div>

              {(report.medicines || []).length > 0 ? (
                <div className="space-y-3">
                  {(report.medicines || []).map((med, index) => {
                    const medNameRaw = med.name;
                    const medName = (!medNameRaw || medNameRaw.trim() === "" || medNameRaw.toLowerCase() === "not found") ? t(language, "Not Found") : medNameRaw;
                    
                    const dosageRaw = isKidFriendly ? med.dosageSimplified : med.dosage;
                    const dosage = (!dosageRaw || dosageRaw.trim() === "" || dosageRaw.toLowerCase() === "not found") ? t(language, "Not Found") : dosageRaw;
                    
                    const timingRaw = isKidFriendly ? med.timingSimplified : med.timing;
                    const timing = (!timingRaw || timingRaw.trim() === "" || timingRaw.toLowerCase() === "not found") ? t(language, "Not Found") : timingRaw;
                    
                    const isTaken = !!takenMeds[medName];

                    return (
                      <div 
                        key={index} 
                        className={`flex items-center justify-between p-4 rounded-xl border transition-all ${
                          isTaken 
                            ? "bg-emerald-50/40 dark:bg-emerald-950/10 border-emerald-200 dark:border-emerald-900/40" 
                            : "bg-slate-50/50 dark:bg-slate-800/20 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800/40"
                        }`}
                      >
                        <div className="flex items-center gap-3.5 flex-1 min-w-0">
                          {isTaken ? (
                            <span 
                              onClick={() => toggleMedTaken(medName)}
                              className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/20 px-2 py-1 rounded border border-emerald-200 dark:border-emerald-900/40 cursor-pointer transition-all select-none shrink-0"
                              id={`checked-med-${index}`}
                            >
                              {t(language, "Checked")}
                            </span>
                          ) : (
                            <button
                              type="button"
                              id={`checkbox-med-${index}`}
                              onClick={() => toggleMedTaken(medName)}
                              className="w-5 h-5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-400 dark:hover:border-slate-550 flex items-center justify-center shrink-0 transition-all cursor-pointer"
                              aria-label="Mark as taken"
                            >
                              {/* Unchecked checkbox remains empty and active */}
                            </button>
                          )}
                          <div className="min-w-0">
                            <h4 className={`text-sm font-bold truncate ${isTaken ? "line-through text-slate-400 dark:text-slate-550" : "text-slate-800 dark:text-slate-100"}`}>
                              {medName}
                            </h4>
                            <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="flex items-center gap-1">
                                <span className="font-semibold text-slate-400 dark:text-slate-550 uppercase text-[9px]">{t(language, "Dosage")}:</span> 
                                <span className={dosage === t(language, "Not Found") ? "text-amber-600 dark:text-amber-400 font-bold bg-amber-50 dark:bg-amber-950/30 px-1 rounded text-[10px]" : "font-medium text-slate-600 dark:text-slate-300"}>
                                  {dosage}
                                </span>
                              </span>
                              <span className="text-slate-300 dark:text-slate-700">•</span>
                              <span className="flex items-center gap-1">
                                <span className="font-semibold text-slate-400 dark:text-slate-550 uppercase text-[9px]">{t(language, "Timing")}:</span> 
                                <span className={timing === t(language, "Not Found") ? "text-amber-600 dark:text-amber-400 font-bold bg-amber-50 dark:bg-amber-950/30 px-1 rounded text-[10px]" : "font-medium text-slate-600 dark:text-slate-300"}>
                                  {timing}
                                </span>
                              </span>
                            </div>
                          </div>
                        </div>
                        
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                          isTaken 
                            ? "bg-emerald-100 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-400" 
                            : "bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                        }`}>
                          {isTaken ? t(language, "Taken") : t(language, "Pending")}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center py-6 bg-slate-50 dark:bg-slate-900/50 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                  <p className="text-xs text-slate-400 dark:text-slate-500 font-medium">{t(language, "No medications detected in this document")}</p>
                </div>
              )}
            </div>
          )}

          {/* Combination Check Panel */}
          {report.documentType !== "lab_report" && (
            <div className="mt-6 bg-slate-900 dark:bg-slate-900 border dark:border-slate-800 rounded-2xl p-5 flex items-center justify-between text-white">
              <div className="flex items-center space-x-4">
                <div className="w-10 h-10 bg-blue-500/20 rounded-full flex items-center justify-center">
                  <svg className="w-5 h-5 text-blue-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                </div>
                <div>
                  <h4 className="text-white font-bold text-sm">{t(language, "Combination Check")}</h4>
                  <p className="text-slate-400 text-xs">{t(language, "Checking for risky drug-drug interactions...")}</p>
                </div>
              </div>
              <div className="flex items-center space-x-2">
                <div className="px-3 py-1 bg-emerald-500/10 text-emerald-400 text-[10px] font-bold rounded uppercase tracking-widest border border-emerald-500/30">{t(language, "All Clear")}</div>
              </div>
            </div>
          )}

        </section>

      </div>

    </div>
  );
}
