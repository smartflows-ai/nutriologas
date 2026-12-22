"use client";
// src/components/admin/whatsapp/SettingsTab.tsx
// The "Configuración IA" tab: the assistant's creativity and identity, the help-request settings (owner only) and the
// risk card. The same card style as the other tabs of this screen.
import type { FormEvent } from "react";
import { Bot, Check, Lightbulb, RefreshCw, Send } from "lucide-react";
import { useTranslation } from "@/i18n";
import WhatsAppRiskCard from "@/components/admin/WhatsAppRiskCard";
import HelpSettingsCard from "@/components/admin/whatsapp/HelpSettingsCard";

interface Props {
  config: any;
  setConfig: (config: any) => void;
  saving: boolean;
  handleSaveConfig: (e: FormEvent) => void;
  canAssignHelpChats: boolean;
}

export default function SettingsTab({ config, setConfig, saving, handleSaveConfig, canAssignHelpChats }: Props) {
  const { t } = useTranslation();
  return (
    <div className="w-full">
      <form onSubmit={handleSaveConfig} className="bg-white dark:bg-gray-900 p-4 sm:p-5 md:p-6 rounded-xl border border-gray-200 dark:border-gray-800 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Left Side: Parameters */}
          <div className="space-y-8">
            <div>
              <h3 className="text-base font-semibold text-gray-900 dark:text-white flex items-center gap-2 mb-1">
                <RefreshCw size={18} className="text-primary shrink-0" aria-hidden="true" /> {t.crm.whatsapp.settingsTitle}
              </h3>
              <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400 mb-5">{t.crm.whatsapp.settingsDesc}</p>

              <div className="bg-gray-50 dark:bg-gray-950 p-5 rounded-xl border border-gray-200 dark:border-gray-800">
                <div className="flex items-center justify-between mb-6">
                  <label className="text-sm font-semibold text-gray-700 dark:text-gray-300">{t.crm.whatsapp.tempLabel}</label>
                  <span className="border border-primary text-primary px-3 py-1 rounded-full text-xs font-semibold">
                    {config.waTemperature}
                  </span>
                </div>
                <input
                  type="range" min="0" max="1" step="0.1"
                  value={config.waTemperature}
                  onChange={(e) => setConfig({ ...config, waTemperature: parseFloat(e.target.value) })}
                  className="w-full h-2 bg-gray-200 dark:bg-gray-800 rounded-lg appearance-none cursor-pointer accent-primary mb-2"
                />
                <div className="flex justify-between text-xs text-gray-400 font-semibold ">
                  <span>{t.crm.whatsapp.conservative}</span>
                  <span>{t.crm.whatsapp.creative}</span>
                </div>
              </div>
            </div>

            <div className="p-5 bg-gray-50 dark:bg-gray-950 rounded-xl border border-gray-200 dark:border-gray-800">
              <h4 className="text-sm font-semibold text-primary dark:text-primary flex items-center gap-2 mb-2">
                <Lightbulb size={16} className="text-primary" aria-hidden="true" />
                <span>{t.crm.whatsapp.tipTitle}</span>
              </h4>
              <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                {t.crm.whatsapp.tipDesc}
              </p>
            </div>
          </div>

          {/* Right Side: Identity */}
          <div className="space-y-6">
            <div>
              <h3 className="text-base font-semibold text-gray-900 dark:text-white flex items-center gap-2 mb-1">
                <Bot size={18} className="text-primary shrink-0" aria-hidden="true" /> {t.crm.whatsapp.identityTitle}
              </h3>
              <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400 mb-5">{t.crm.whatsapp.identityDesc}</p>

              <textarea
                className="w-full h-64 p-4 bg-gray-50 dark:bg-gray-950 border border-gray-200 dark:border-gray-800 rounded-xl focus:ring-4 focus:ring-primary/10 focus:border-primary outline-none text-gray-700 dark:text-gray-200 font-mono text-sm shadow-inner transition-all"
                placeholder={t.crm.whatsapp.identityPlaceholder}
                value={config.waContext || ""}
                onChange={(e) => setConfig({ ...config, waContext: e.target.value })}
              />
              <div className="mt-2 flex items-center gap-2 text-xs text-gray-400">
                <Check className="w-3 h-3 text-primary" /> {t.crm.whatsapp.identityNote}
              </div>
            </div>
          </div>
        </div>

        <div className="pt-6 border-t border-gray-100 dark:border-gray-800 flex justify-end">
          <button
            type="submit" disabled={saving}
            className="btn-primary w-full md:w-auto inline-flex items-center justify-center gap-2 min-h-11 disabled:opacity-50"
          >
            {saving ? (
              <RefreshCw className="w-5 h-5 animate-spin" />
            ) : (
              <>
                <Send className="w-5 h-5" />
                <span>{t.crm.whatsapp.saveBtn}</span>
              </>
            )}
          </button>
        </div>
      </form>

      <div className="mt-6 grid gap-6 lg:grid-cols-2 items-start">
        {canAssignHelpChats && <HelpSettingsCard />}
        <WhatsAppRiskCard />
      </div>
    </div>
  );
}
