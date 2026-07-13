import React from "react";
import { DecodedReport } from "../types";
import { History, FileText, Trash2, Calendar, Pill, Activity } from "lucide-react";
import { t } from "../lib/translations";

interface HistoryItem {
  id: string;
  timestamp: string;
  report: DecodedReport;
  rawReport?: DecodedReport;
  image: string;
}

interface HistorySidebarProps {
  history: HistoryItem[];
  onSelect: (item: HistoryItem) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  currentId: string | null;
  language: string;
}

export function HistorySidebar({ history, onSelect, onDelete, onClearAll, currentId, language }: HistorySidebarProps) {
  if (history.length === 0) {
    return (
      <div id="history-sidebar-empty" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 text-center shadow-sm">
        <div className="text-slate-300 dark:text-slate-700 mb-2 flex justify-center">
          <History className="h-6 w-6" />
        </div>
        <h4 className="text-xs font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
          {t(language, "No Recent Scans")}
        </h4>
        <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 max-w-xs mx-auto leading-relaxed">
          {t(language, "Your scanned prescriptions and lab reports will appear here for quick access later.")}
        </p>
      </div>
    );
  }

  return (
    <div id="history-sidebar-container" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
        <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
          <History className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          <h3 className="text-xs font-bold uppercase tracking-wider">
            {t(language, "Saved Reports")} ({history.length})
          </h3>
        </div>
        <button
          id="clear-all-history-btn"
          type="button"
          onClick={onClearAll}
          className="text-[10px] text-slate-400 hover:text-rose-600 dark:text-slate-500 dark:hover:text-rose-400 font-semibold transition-colors"
        >
          {t(language, "Clear All")}
        </button>
      </div>

      <div className="space-y-2 max-h-[320px] overflow-y-auto scrollbar-thin pr-1">
        {history.map((item) => {
          const isSelected = item.id === currentId;
          const isRx = item.report.documentType === "prescription";

          return (
            <div
              key={item.id}
              id={`history-item-${item.id}`}
              className={`group relative flex items-start gap-2.5 p-2.5 rounded-xl border transition-all cursor-pointer ${
                isSelected
                  ? "bg-blue-50/40 border-blue-300 dark:bg-blue-950/20 dark:border-blue-800 text-blue-950 dark:text-blue-100"
                  : "bg-slate-50/50 hover:bg-slate-50 dark:bg-slate-800/20 dark:hover:bg-slate-800/40 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-blue-450"
              }`}
              onClick={() => onSelect(item)}
            >
              <div className={`p-1.5 rounded-lg flex-shrink-0 mt-0.5 ${
                isRx ? "bg-amber-50 text-amber-600 dark:bg-amber-950/30 dark:text-amber-400" : "bg-blue-50 text-blue-600 dark:bg-blue-950/30 dark:text-blue-400"
              }`}>
                {isRx ? <Pill className="h-3.5 w-3.5" /> : <Activity className="h-3.5 w-3.5" />}
              </div>

              <div className="flex-1 min-w-0 pr-6">
                <p className="text-xs font-bold truncate leading-tight text-slate-700 dark:text-slate-200">
                  {item.report.title || t(language, "Clinical Document")}
                </p>
                <div className="flex items-center gap-1.5 text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                  <Calendar className="h-2.5 w-2.5 flex-shrink-0" />
                  <span>{new Date(item.timestamp).toLocaleDateString()}</span>
                  {item.report.patientName && item.report.patientName !== "Not Found" && (
                    <span className="truncate max-w-[80px]">• {item.report.patientName}</span>
                  )}
                </div>
              </div>

              <button
                id={`delete-history-${item.id}`}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(item.id);
                }}
                className="absolute right-2 top-2.5 p-1 text-slate-400 dark:text-slate-550 hover:text-rose-600 dark:hover:text-rose-400 rounded-md hover:bg-rose-50/50 dark:hover:bg-rose-950/30 transition-colors opacity-0 group-hover:opacity-100"
                title={t(language, "Delete item")}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
