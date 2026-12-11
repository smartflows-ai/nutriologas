"use client";
// Shared spaces of the business (chairs, a room, a nursing area). A service that uses one only counts against its
// places and is refused by an exclusive visit at that time. Optional: with no space the service takes the whole hour.
import { useState } from "react";
import { ChevronDown, Layers, Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslation } from "@/i18n";
import { translateApiError } from "@/i18n/validation";
import type { SpaceOption } from "@/components/admin/products/space-types";

const FIELD = "input bg-gray-50 dark:bg-gray-900 border-gray-200 dark:border-gray-800";

interface Props {
  spaces: SpaceOption[];
  onChanged: () => void;
}

export default function SpacesCard({ spaces, onChanged }: Props) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [places, setPlaces] = useState("1");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setEditingId(null);
    setName("");
    setPlaces("1");
    setError("");
  };

  const startEdit = (space: SpaceOption) => {
    setEditingId(space.id);
    setName(space.name);
    setPlaces(String(space.places));
    setError("");
  };

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(editingId ? `/api/spaces/${editingId}` : "/api/spaces", {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, places: Number(places) }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(translateApiError(t, body?.error) ?? t.productsAdmin.saveError);
        return;
      }
      reset();
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const remove = async (space: SpaceOption) => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/spaces/${space.id}`, { method: "DELETE" });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(translateApiError(t, body?.error) ?? t.productsAdmin.saveError);
        return;
      }
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mb-6 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 min-h-11 text-left"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
          <Layers size={18} className="text-primary" aria-hidden="true" />
          {t.productsAdmin.spacesTitle}
          <span className="text-xs font-normal text-gray-500">({spaces.length})</span>
        </span>
        <ChevronDown size={18} className={`text-gray-500 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>

      {expanded && (
        <div className="px-4 pb-4 space-y-3">
          <p className="text-xs text-gray-500 dark:text-gray-400">{t.productsAdmin.spacesDesc}</p>

          {spaces.length === 0 && <p className="text-sm text-gray-500">{t.productsAdmin.spacesEmpty}</p>}

          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {spaces.map((space) => (
              <li key={space.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{space.name}</p>
                  <p className="text-xs text-gray-500">
                    {t.productsAdmin.spacePlacesLabel}: {space.places}
                    {space.services > 0 && <> · {space.services === 1 ? t.productsAdmin.spaceUsedByOne : t.productsAdmin.spaceUsedBy.replace("{count}", String(space.services))}</>}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => startEdit(space)}
                    aria-label={t.productsAdmin.spaceEdit}
                    className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 hover:text-primary transition-colors"
                  >
                    <Pencil size={16} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={busy || space.services > 0}
                    onClick={() => remove(space)}
                    aria-label={t.productsAdmin.spaceDelete}
                    title={space.services > 0 ? t.apiErrors.spaceInUse : undefined}
                    className="p-2 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 hover:text-red-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <div className="flex flex-col sm:flex-row sm:items-end gap-2">
            <div className="flex-1 min-w-0">
              <label htmlFor="space-name" className="block text-xs font-semibold text-gray-700 dark:text-gray-200 mb-1">{t.productsAdmin.spaceNameLabel}</label>
              <input id="space-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder={t.productsAdmin.spaceNamePlaceholder} className={FIELD} />
            </div>
            <div className="sm:w-28">
              <label htmlFor="space-places" className="block text-xs font-semibold text-gray-700 dark:text-gray-200 mb-1">{t.productsAdmin.spacePlacesLabel}</label>
              <input id="space-places" type="number" min={1} max={20} value={places} onChange={(e) => setPlaces(e.target.value)} className={FIELD} />
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={save} disabled={busy || !name.trim()} className="btn-primary inline-flex items-center gap-2 min-h-11 sm:min-h-0 disabled:opacity-50">
                {editingId ? t.productsAdmin.spaceSave : (<><Plus size={16} aria-hidden="true" />{t.productsAdmin.spaceAdd}</>)}
              </button>
              {editingId && (
                <button type="button" onClick={reset} className="btn-secondary min-h-11 sm:min-h-0">{t.productsAdmin.spaceCancel}</button>
              )}
            </div>
          </div>

          {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
        </div>
      )}
    </section>
  );
}
