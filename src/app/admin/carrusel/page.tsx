"use client";
// src/app/admin/carrusel/page.tsx
import { useState, useEffect } from "react";
import { Trash2, Plus, GripVertical, ImageIcon, UploadCloud, X, Check } from "lucide-react";
import Image from "next/image";
import ImageCropperModal from "@/components/admin/ImageCropperModal";
import FormPanel from "@/components/admin/FormPanel";
import { useConfirm } from "@/components/ui/feedback/useConfirm";
import { notify } from "@/components/ui/feedback/notify";
import { fill } from "@/lib/utils";
import { useTranslation } from "@/i18n";

interface CarouselImage { id: string; url: string; alt: string | null; sortOrder: number; }

export default function CarruselPage() {
  const { t } = useTranslation();
  const [images, setImages] = useState<CarouselImage[]>([]);
  const [newUrl, setNewUrl] = useState("");
  const [newAlt, setNewAlt] = useState("");
  const [adding, setAdding] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  // Named askFirst: a bare confirm( reads as the browser box (tests/no-native-dialogs-guard.test.ts).
  const { confirm: askFirst, confirmDialog } = useConfirm();

  const fetchImages = async () => {
    const res = await fetch(`/api/carousel?t=${Date.now()}`);
    setImages(await res.json());
  };

  useEffect(() => { fetchImages(); }, []);

  const uploadFromComputer = async (file: File) => {
    setUploading(true);
    setUploadError("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("kind", "carousel");
      const res = await fetch("/api/upload/cloudinary", { method: "POST", body: form });
      const text = await res.text();
      const data = text ? JSON.parse(text) : null;
      if (!res.ok) throw new Error(data?.error ?? t.crm.carousel.uploadError);
      setNewUrl(data.url);
    } catch (e: any) {
      setUploadError(e?.message ?? t.crm.carousel.uploadError);
    } finally {
      setUploading(false);
    }
  };

  const addImage = async () => {
    if (!newUrl.trim()) return;
    setAdding(true);
    try {
      const res = await fetch("/api/carousel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: newUrl.trim(), alt: newAlt.trim() || null }),
      });
      const newImg = await res.json();
      if (res.ok) {
        setImages((prev) => [...prev, newImg]);
        setShowAddForm(false);
      }
    } finally {
      setNewUrl("");
      setNewAlt("");
      setAdding(false);
      fetchImages();
    }
  };

  // Deleting asks first (danger): api/carousel/[id] DELETE erases the row and the stored file.
  const requestDeleteImage = async (img: CarouselImage) => {
    const name = img.alt?.trim();
    const confirmed = await askFirst({
      title: name ? fill(t.confirmUi.deleteNamedTitle, { name }) : t.confirmUi.deleteImageTitle,
      description: t.crm.carousel.deleteConsequence,
      confirmLabel: t.confirmUi.deleteImageAction,
      tone: "danger",
      action: async () => {
        const res = await fetch(`/api/carousel/${img.id}`, { method: "DELETE" });
        if (!res.ok) throw await res.json().catch(() => ({}));
      },
    });
    if (!confirmed) return;
    notify.success(t.confirmUi.deletedImage);
    await fetchImages();
  };

  // Drag & drop reorder
  const handleDragStart = (id: string) => setDragging(id);
  const handleDragOver = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!dragging || dragging === targetId) return;
    const from = images.findIndex((i) => i.id === dragging);
    const to = images.findIndex((i) => i.id === targetId);
    const reordered = [...images];
    const [moved] = reordered.splice(from, 1);
    reordered.splice(to, 0, moved);
    setImages(reordered);
  };
  const handleDrop = async () => {
    setDragging(null);
    await fetch("/api/carousel", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order: images.map((img, i) => ({ id: img.id, sortOrder: i })) }),
    });
  };

  return (
    <>
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-8 gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white flex items-center gap-2.5">
            <ImageIcon className="text-primary" size={26} />
            {t.crm.carousel.title}
          </h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">{t.crm.carousel.subtitle}</p>
        </div>
        {!showAddForm && (
          <button 
            onClick={() => setShowAddForm(true)}
            className="btn-primary inline-flex items-center gap-2 min-h-11 sm:min-h-0 shrink-0"
          >
            <Plus size={18} aria-hidden="true" /> {t.crm.carousel.newBanner}
          </button>
        )}
      </div>

      {/* Agregar nueva imagen */}
      {showAddForm && (
        <FormPanel icon={<Plus size={18} className="text-primary" />} title={t.crm.carousel.addTitle} onClose={() => setShowAddForm(false)}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
             {/* Left: Dropzone */}
             <div className="space-y-4">
                <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">
                  {t.crm.carousel.fileLabel}
                </label>
                
                <label className={`aspect-[12/5] flex flex-col items-center justify-center border-2 border-dashed rounded-xl cursor-pointer transition-all group overflow-hidden relative ${
                  uploading 
                    ? "border-primary/40 bg-gray-50 dark:bg-gray-900 cursor-wait" 
                    : "border-gray-200 dark:border-gray-800 hover:border-primary/50 hover:bg-primary/5 shadow-sm"
                }`}>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setPendingFile(f);
                      e.currentTarget.value = "";
                    }}
                    disabled={uploading}
                  />
                  
                  {newUrl ? (
                    <>
                      <img src={newUrl} alt="Preview" className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <div className="text-white text-xs font-semibold flex items-center gap-2 px-3 py-1.5 bg-black/50 rounded-full border border-white/20">
                           <UploadCloud size={14} /> {t.crm.carousel.replace}
                        </div>
                      </div>
                    </>
                  ) : uploading ? (
                    <div className="flex flex-col items-center gap-3">
                      <div className="w-10 h-10 border-4 border-primary border-t-transparent rounded-full animate-spin" />
                      <span className="text-xs font-semibold text-primary animate-pulse">{t.crm.carousel.uploading}</span>
                    </div>
                  ) : (
                    <>
                      <div className="w-14 h-14 rounded-full bg-gray-50 dark:bg-gray-900 flex items-center justify-center mb-3 transition-transform">
                        <UploadCloud size={24} className="text-gray-400 group-hover:text-primary" />
                      </div>
                      <span className="text-sm font-semibold text-gray-500 group-hover:text-primary">{t.crm.carousel.clickUpload}</span>
                      <p className="text-xs text-gray-400 mt-1 font-semibold">{t.crm.carousel.tip}</p>
                    </>
                  )}
                </label>
                
                {uploadError && (
                  <div className="p-3 bg-[color:var(--feedback-danger-soft)] rounded-xl border border-[color:var(--feedback-danger-soft)] flex items-center gap-2">
                    <X size={14} className="text-[color:var(--feedback-danger)]" />
                    <span className="text-xs text-[color:var(--feedback-danger)] font-medium">{uploadError}</span>
                  </div>
                )}
             </div>

             {/* Right: Metadata */}
             <div className="space-y-6">
                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">{t.crm.carousel.urlLabel}</label>
                  <input
                    value={newUrl}
                    onChange={(e) => setNewUrl(e.target.value)}
                    className="input bg-white dark:bg-gray-900 border-gray-200 transition-all font-mono text-xs"
                    placeholder="https://..."
                  />
                  <p className="text-xs text-gray-400">{t.crm.carousel.urlHint}</p>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">{t.crm.carousel.altLabel}</label>
                  <input
                    value={newAlt}
                    onChange={(e) => setNewAlt(e.target.value)}
                    className="input bg-white dark:bg-gray-900 border-gray-200 transition-all"
                  />
                  <p className="text-xs text-gray-400">{t.crm.carousel.altHint}</p>
                </div>

                <div className="pt-4 flex gap-3">
                  <button 
                    onClick={addImage} 
                    disabled={!newUrl.trim() || adding} 
                    className="btn-primary flex-[2] h-12 whitespace-nowrap flex items-center justify-center gap-2 font-semibold "
                  >
                    {adding ? (
                      <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    ) : <Check size={18} />}
                    {adding ? t.crm.carousel.addingBtn : t.crm.carousel.confirmBtn}
                  </button>
                  <button 
                    onClick={() => setShowAddForm(false)}
                    className="btn-ghost flex-1 h-12 text-gray-500 font-semibold"
                  >
                    {t.crm.carousel.cancelBtn}
                  </button>
                </div>
             </div>
          </div>
        </FormPanel>
      )}

      {/* Images list */}
      <div>
        <div className="flex items-center justify-between mb-6">
          <h2 className="font-semibold text-gray-900 dark:text-white flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center">
              <ImageIcon size={18} className="text-gray-500" />
            </div>
            {t.crm.carousel.listTitle} ({images.length})
          </h2>
          {images.length > 0 && (
            <span className="text-xs font-semibold text-primary bg-gray-100 dark:bg-gray-800 px-3 py-1 rounded-full border border-gray-200 dark:border-gray-800">
              {t.crm.carousel.dragReorder}
            </span>
          )}
        </div>

        {images.length === 0 ? (
          <div className="card text-center py-10 text-gray-400">
            <ImageIcon size={40} className="mx-auto mb-3 opacity-40" />
            <p>{t.crm.carousel.empty}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {images.map((img, index) => (
              <div
                key={img.id}
                draggable
                onDragStart={() => handleDragStart(img.id)}
                onDragOver={(e) => handleDragOver(e, img.id)}
                onDrop={handleDrop}
                className={`card flex items-center gap-4 p-3 cursor-grab active:cursor-grabbing transition-all ${dragging === img.id ? "opacity-50 scale-95" : ""}`}
              >
                <GripVertical size={18} className="text-gray-300 flex-shrink-0" />
                <span className="text-xs text-gray-400 w-5 flex-shrink-0 text-center">{index + 1}</span>
                <div className="relative w-32 h-16 bg-gray-100 rounded-xl overflow-hidden flex-shrink-0 border border-gray-200 ring-2 ring-white shadow-sm">
                  <Image src={img.url} alt={img.alt ?? ""} fill sizes="128px" className="object-cover" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{img.alt ?? t.crm.carousel.noAlt}</p>
                  <p className="text-xs text-gray-400 truncate font-mono mt-0.5">{img.url}</p>
                </div>
                <button
                  onClick={() => void requestDeleteImage(img)}
                  aria-label={t.confirmUi.deleteImageAction}
                  className="p-2 rounded-lg hover:bg-[color:var(--feedback-danger-soft)] text-gray-400 hover:text-[color:var(--feedback-danger)] transition-colors flex-shrink-0"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {pendingFile && (
        <ImageCropperModal
          file={pendingFile}
          title={t.crm.carousel.cropTitle}
          aspect={1200 / 500}
          onCancel={() => setPendingFile(null)}
          onConfirm={(cropped) => {
            setPendingFile(null);
            uploadFromComputer(cropped);
          }}
        />
      )}
      {confirmDialog}
    </>
  );
}
