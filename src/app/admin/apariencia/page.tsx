"use client";
// src/app/admin/apariencia/page.tsx
import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { themeSchema, type ThemeInput } from "@/lib/validations";
import { translateValidation } from "@/i18n/validation";
import { Palette, Moon, Sun, Monitor } from "lucide-react";
import { useTheme } from "next-themes";
import { useTranslation } from "@/i18n";
import { themeColorVars } from "@/lib/theme-vars";
import { useAction } from "@/components/ui/feedback/useAction";
import InlineStatus from "@/components/ui/feedback/InlineStatus";

export default function AparienciaPage() {
  const { t } = useTranslation();
  const { theme, setTheme, systemTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [preview, setPreview] = useState({ primaryColor: "#16a34a", secondaryColor: "#15803d", accentColor: "#4ade80", fontFamily: "Inter, sans-serif" });

  const { register, handleSubmit, watch, reset, setValue, formState: { errors } } = useForm<ThemeInput>({
    resolver: zodResolver(themeSchema),
    defaultValues: preview,
  });

  const values = watch();

  useEffect(() => {
    setMounted(true);
    fetch("/api/theme").then(r => r.json()).then(data => { reset(data); setPreview(data); });
  }, [reset]);

  // Live preview
  useEffect(() => {
    const preview = themeColorVars({ primaryColor: values.primaryColor, secondaryColor: values.secondaryColor, accentColor: values.accentColor });
    if (values.primaryColor) {
      document.documentElement.style.setProperty("--color-primary", preview["--color-primary"]);
      document.documentElement.style.setProperty("--color-primary-rgb", preview["--color-primary-rgb"]);
      document.documentElement.style.setProperty("--on-primary", preview["--on-primary"]);
    }
    if (values.secondaryColor) {
      document.documentElement.style.setProperty("--color-secondary", preview["--color-secondary"]);
      document.documentElement.style.setProperty("--color-secondary-rgb", preview["--color-secondary-rgb"]);
    }
    if (values.accentColor) {
      document.documentElement.style.setProperty("--color-accent", preview["--color-accent"]);
      document.documentElement.style.setProperty("--color-accent-rgb", preview["--color-accent-rgb"]);
    }
    if (values.fontFamily) document.documentElement.style.setProperty("--font-family-base", values.fontFamily);
  }, [values]);

  // "Saved" only after the server said yes; one save at a time (useAction + InlineStatus).
  const save = useAction(async (data: ThemeInput) => {
    const res = await fetch("/api/theme", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    // The API's error code ({ error }) is thrown as is; useAction translates it.
    if (!res.ok) throw await res.json().catch(() => ({}));
  });
  const onSubmit = (data: ThemeInput) => void save.run(data);

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white flex items-center gap-2.5">
          <Palette className="text-primary" size={26} />
          {t.crm.appearance.title}
        </h1>
        <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">{t.crm.appearance.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Color form */}
        <form onSubmit={handleSubmit(onSubmit)} className="card space-y-6">
          <div className="flex items-center gap-3 mb-2">
            <Palette size={22} className="text-primary" />
            <h2 className="font-semibold text-gray-900 dark:text-white">{t.crm.appearance.themeColors}</h2>
          </div>

          {[
            { name: "primaryColor" as const, label: t.crm.appearance.primary, hint: t.crm.appearance.primaryHint },
            { name: "secondaryColor" as const, label: t.crm.appearance.secondary, hint: t.crm.appearance.secondaryHint },
            { name: "accentColor" as const, label: t.crm.appearance.accent, hint: t.crm.appearance.accentHint },
          ].map((field) => (
            <div key={field.name} className="p-4 bg-gray-50 dark:bg-gray-900/50 rounded-xl border border-gray-100 dark:border-gray-800 transition-all hover:border-primary/20 hover:shadow-gray-200/20 group">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <label className="block text-sm font-semibold text-gray-900 dark:text-white text-[11px]">{field.label}</label>
                  <p className="text-xs text-gray-500 font-medium leading-tight">{field.hint}</p>
                </div>
              </div>
              
              <div className="relative group/input flex items-center">
                {/* Clickable Swatch Prefix */}
                <div className="absolute left-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg border border-gray-100 dark:border-gray-800 shadow-sm cursor-pointer transition-all overflow-hidden"
                     style={{ backgroundColor: values[field.name] || "#000000" }}
                     onClick={() => (document.getElementById(`picker-${field.name}`) as HTMLInputElement)?.click()}
                >
                  <input 
                    id={`picker-${field.name}`}
                    type="color" 
                    value={values[field.name] || "#000000"}
                    onChange={(e) => setValue(field.name, e.target.value, { shouldValidate: true, shouldDirty: true })}
                    className="opacity-0 absolute inset-0 cursor-pointer w-full h-full scale-150" 
                  />
                </div>
                
                <input 
                  {...register(field.name)} 
                  type="text" 
                  className="input pl-12 pr-4 py-3 bg-white dark:bg-gray-950 border-gray-200 dark:border-gray-800 font-mono text-sm font-semibold focus:ring-primary/10 transition-all shadow-inner " 
                  placeholder="#000000" 
                  onChange={(e) => {
                    const val = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
                    setValue(field.name, val, { shouldValidate: true, shouldDirty: true });
                  }}
                  value={values[field.name] || ""}
                />
              </div>
              {errors[field.name] && <p className="text-[color:var(--feedback-danger)] text-xs mt-2 font-medium bg-[color:var(--feedback-danger-soft)] px-2 py-1 rounded inline-block">{translateValidation(t, errors[field.name]?.message)}</p>}
            </div>
          ))}

          <div className="p-5 bg-gray-50 dark:bg-gray-900/50 rounded-xl border border-gray-100 dark:border-gray-800">
            <label className="block text-sm font-semibold text-gray-900 dark:text-white mb-1.5 flex items-center gap-2">
              <div className="w-1.5 h-4 bg-primary rounded-full" /> {t.crm.appearance.typography}
            </label>
            <p className="text-xs text-gray-400 mb-4 font-medium italic">{t.crm.appearance.typographyHint}</p>
            <select 
              {...register("fontFamily")} 
              className="input w-full bg-white dark:bg-gray-950 border-gray-200 dark:border-gray-800 cursor-pointer text-sm font-medium"
            >
              <option value="Inter, sans-serif">{t.adminUi.fontInter}</option>
              <option value="'Playfair Display', serif">{t.adminUi.fontPlayfair}</option>
              <option value="Roboto, sans-serif">{t.adminUi.fontRoboto}</option>
              <option value="'Montserrat', sans-serif">{t.adminUi.fontMontserrat}</option>
              <option value="'Comic Sans MS', cursive">{t.adminUi.fontComic}</option>
            </select>
          </div>

          <button type="submit" disabled={save.busy} className="btn-primary w-full flex items-center justify-center gap-2 py-4 mt-4 font-semibold rounded-xl transition-all disabled:opacity-50">
            {t.crm.appearance.applyBtn}
          </button>
          {/* The button takes the card's width, so the status goes right under it, on its right side. */}
          <div className="flex justify-end min-h-5">
            <InlineStatus state={save.inline} message={save.error} />
          </div>
        </form>

        {/* Global toggles and Preview */}
        <div className="flex flex-col gap-6">
          {/* Dark Mode Toggle */}
          <div className="card border-gray-100 dark:border-gray-800 shadow-gray-200/20">
            <h2 className="font-semibold text-gray-900 dark:text-gray-100 mb-1 flex items-center gap-2">
              <Sun size={18} className="text-amber-500" /> {t.crm.appearance.colorScheme}
            </h2>
            <p className="text-xs text-gray-500 font-medium mb-6">{t.crm.appearance.schemeHint}</p>
            {mounted && (
              <div className="grid grid-cols-3 gap-4">
                {[
                  { id: "light", label: t.crm.appearance.modes.light, icon: Sun },
                  { id: "dark", label: t.crm.appearance.modes.dark, icon: Moon },
                  { id: "system", label: t.crm.appearance.modes.system, icon: Monitor },
                ].map((mode) => {
                  const Icon = mode.icon;
                  return (
                    <button
                      key={mode.id}
                      onClick={() => setTheme(mode.id)}
                      className={`flex flex-col items-center gap-2.5 p-5 rounded-xl border-2 transition-all ${theme === mode.id ? "border-primary bg-gray-50 dark:bg-gray-900 text-primary shadow-inner" : "border-gray-100 dark:border-gray-800 text-gray-400 hover:border-gray-200 dark:hover:border-gray-700"}`}
                    >
                      <Icon size={24} />
                      <span className="text-[11px] font-semibold ">{mode.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Preview */}
          <div className="card">
            <h2 className="font-semibold text-gray-900 dark:text-gray-100 mb-4">{t.crm.appearance.previewTitle}</h2>
            <div className="space-y-4 p-4 border border-gray-100 dark:border-gray-800 rounded-xl bg-gray-50 dark:bg-gray-900/50">
            {/* Simulated navbar */}
            <div 
              className="bg-white dark:bg-gray-900 border-b border-gray-200 rounded-xl px-4 py-3 flex items-center justify-between shadow-sm"
              style={{ fontFamily: values.fontFamily }}
            >
              <span className="font-semibold text-sm" style={{ color: values.primaryColor }}>{t.crm.appearance.preview.clinic}</span>
              <div className="flex gap-3 text-xs">
                <span className="text-gray-600 dark:text-gray-400">{t.crm.appearance.preview.products}</span>
                <span className="px-3 py-1 rounded-full text-white text-xs" style={{ background: values.primaryColor }}>{t.crm.appearance.preview.enter}</span>
              </div>
            </div>

            {/* Simulated product card */}
            <div 
              className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 overflow-hidden shadow-sm"
              style={{ fontFamily: values.fontFamily }}
            >
              <div className="h-24 rounded-t-xl" style={{ background: values.accentColor + "40" }} />
              <div className="p-3">
                <p className="font-semibold text-sm text-gray-900 dark:text-white">{t.crm.appearance.preview.plan}</p>
                <p className="font-semibold mt-1 text-lg" style={{ color: values.primaryColor }}>$1,200</p>
                <button className="mt-2 w-full text-white text-xs py-2 rounded-lg font-medium transition-all " style={{ background: values.primaryColor, boxShadow: `0 4px 14px 0 ${values.primaryColor}50` }}>
                  {t.crm.appearance.preview.addCart}
                </button>
              </div>
            </div>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
}
