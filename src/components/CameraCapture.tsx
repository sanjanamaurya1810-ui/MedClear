import React, { useState, useRef, useEffect } from "react";
import { Camera, Upload, RefreshCw, AlertCircle, Sparkles, Image as ImageIcon } from "lucide-react";
import { t } from "../lib/translations";

interface CameraCaptureProps {
  onImageSelected: (base64Image: string) => void;
  onLoadDemo: (type: "prescription" | "lab_report") => void;
  isProcessing: boolean;
  language: string;
}

export function CameraCapture({ onImageSelected, onLoadDemo, isProcessing, language }: CameraCaptureProps) {
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Clean up stream on unmount
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    setIsCameraActive(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err: any) {
      console.error("Camera access error:", err);
      setCameraError(t(language, "Unable to access camera. Please upload an image file instead or allow camera permissions."));
      setIsCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    setIsCameraActive(false);
  };

  const capturePhoto = () => {
    if (videoRef.current) {
      const video = videoRef.current;
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
        onImageSelected(dataUrl);
        stopCamera();
      }
    }
  };

  // Drag and drop handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const processFile = (file: File) => {
    if (!file.type.startsWith("image/")) {
      alert(t(language, "Please upload an image file (PNG, JPG, or WEBP)."));
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      if (e.target?.result && typeof e.target.result === "string") {
        onImageSelected(e.target.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  return (
    <div id="capture-container" className="space-y-6">
      {/* Upload & Camera Area */}
      {!isCameraActive ? (
        <div
          id="upload-dropzone"
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`relative border-2 border-dashed rounded-2xl p-8 md:p-12 text-center cursor-pointer transition-all duration-300 flex flex-col items-center justify-center min-h-[300px] ${
            dragActive 
              ? "border-emerald-500 bg-emerald-50/50 scale-[1.01]" 
              : "border-slate-200 dark:border-slate-800 hover:border-emerald-400 dark:hover:border-emerald-500/50 hover:bg-slate-50/50 dark:hover:bg-slate-800/20 bg-white dark:bg-slate-900"
          }`}
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept="image/*"
            className="hidden"
            id="file-input-element"
            disabled={isProcessing}
          />
          
          <div className="bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 p-4 rounded-full mb-4 shadow-inner">
            <Upload className="h-8 w-8" id="upload-icon-element" />
          </div>

          <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-1">
            {t(language, "Upload Prescription or Report")}
          </h3>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mb-6 leading-relaxed">
            {t(language, "Drag and drop your image here, or browse files from your device.")}
          </p>

          <div className="flex flex-col sm:flex-row gap-3 w-full max-w-xs justify-center" onClick={(e) => e.stopPropagation()}>
            <button
              id="browse-btn"
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-medium shadow-sm transition-colors text-sm cursor-pointer"
              disabled={isProcessing}
            >
              <ImageIcon className="h-4 w-4" /> {t(language, "Browse Files")}
            </button>
            <button
              id="camera-btn"
              type="button"
              onClick={startCamera}
              className="flex items-center justify-center gap-2 px-5 py-2.5 bg-slate-800 hover:bg-slate-900 dark:bg-slate-750 dark:hover:bg-slate-700 text-white rounded-xl font-medium shadow-sm transition-colors text-sm cursor-pointer"
              disabled={isProcessing}
            >
              <Camera className="h-4 w-4" /> {t(language, "Open Camera")}
            </button>
          </div>

          {cameraError && (
            <div className="mt-4 flex items-center gap-2 text-xs text-amber-600 bg-amber-50 dark:bg-amber-950/20 px-3 py-2 rounded-lg">
              <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />
              <span>{cameraError}</span>
            </div>
          )}
        </div>
      ) : (
        /* Active Video Stream */
        <div id="camera-viewport-container" className="relative rounded-2xl overflow-hidden bg-black aspect-video flex flex-col justify-between shadow-lg max-w-xl mx-auto border-4 border-slate-900">
          <video
            id="camera-video-player"
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover"
          />
          
          {/* Overlay Grid lines */}
          <div className="absolute inset-0 border border-white/10 pointer-events-none flex flex-col justify-between">
            <div className="h-1/3 border-b border-white/10 w-full" />
            <div className="h-1/3 border-b border-white/10 w-full" />
          </div>

          <div className="absolute bottom-0 inset-x-0 p-4 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-center justify-between gap-4">
            <button
              id="close-camera-btn"
              type="button"
              onClick={stopCamera}
              className="px-4 py-2 bg-white/20 hover:bg-white/30 text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              {t(language, "Cancel")}
            </button>
            
            <button
              id="shutter-btn"
              type="button"
              onClick={capturePhoto}
              className="p-4 bg-emerald-500 hover:bg-emerald-600 text-white rounded-full transition-all scale-110 active:scale-95 shadow-md flex items-center justify-center border-4 border-white cursor-pointer"
            >
              <Camera className="h-6 w-6" />
            </button>
            
            <div className="w-[60px]" /> {/* Spacer */}
          </div>
        </div>
      )}

      {/* Demo Section */}
      <div id="demo-scenarios-panel" className="bg-slate-50 dark:bg-slate-900/40 border border-slate-100 dark:border-slate-800/80 rounded-2xl p-5">
        <div className="flex items-center gap-2 mb-3">
          <Sparkles className="h-4 w-4 text-amber-500" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t(language, "No real medical scan on hand?")}
          </h4>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4 leading-relaxed">
          {t(language, "Instantly try a pre-loaded clinical report or handwritten doctor's prescription to see how MedClear visualizes, corrects, and explains complex terminology.")}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            id="demo-prescription-btn"
            type="button"
            onClick={() => onLoadDemo("prescription")}
            className="flex flex-col items-start p-3 bg-white dark:bg-slate-900 hover:bg-emerald-50/30 dark:hover:bg-emerald-950/10 border border-slate-200 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-500/40 rounded-xl transition-all text-left shadow-xs cursor-pointer group"
            disabled={isProcessing}
          >
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200 group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
              {t(language, "Rx Prescription Scan")}
            </span>
            <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
              {t(language, "Handwritten allergy & blood pressure prescription")}
            </span>
          </button>
          <button
            id="demo-lab-btn"
            type="button"
            onClick={() => onLoadDemo("lab_report")}
            className="flex flex-col items-start p-3 bg-white dark:bg-slate-900 hover:bg-emerald-50/30 dark:hover:bg-emerald-950/10 border border-slate-200 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-500/40 rounded-xl transition-all text-left shadow-xs cursor-pointer group"
            disabled={isProcessing}
          >
            <span className="text-xs font-bold text-slate-800 dark:text-slate-200 group-hover:text-emerald-600 dark:group-hover:text-emerald-400">
              {t(language, "Lab Biomarker Report")}
            </span>
            <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
              {t(language, "CBC Panel with out-of-range cholesterol & iron values")}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
