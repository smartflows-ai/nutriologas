"use client";
// src/app/admin/negocio/page.tsx
import { useState, useEffect, useRef } from "react";
import {
  Building2,
  Globe,
  Lock,
  ExternalLink,
  Upload,
  Trash2,
  Check,
  AlertCircle,
  AlertTriangle,
  Loader2,
  Phone,
  Bot,
  Sparkles,
  Clock,
  MapPin,
  Plus,
  Palette,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useTranslation } from "@/i18n";
import { buildFullPhone, splitFullPhone, DEFAULT_DIAL_CODE, PHONE_COUNTRIES, defaultDialCodeForZone } from "@/lib/phone";
import { translateApiError } from "@/i18n/validation";
import { ownerNameIsFilled } from "@/lib/owner-name";
import AddressSearch from "@/components/shared/AddressSearch";
import CalendarCancelSettings from "@/components/admin/apps/CalendarCancelSettings";
import { BUSINESS_COLORS_SECTION_ID } from "@/lib/business-colors-link";
import { DEFAULT_TIME_ZONE } from "@/lib/clinic-time";
import { minorsPolicyOf, type MinorsPolicy } from "@/lib/minors-policy";
import { fill } from "@/lib/utils";
import { timeZoneLabel, timeZoneOptionsFor } from "@/lib/time-zones";
import { TimeZoneMismatchNotice, TimeZoneShiftReview, useZoneShift } from "@/components/admin/business/TimeZoneReview";
import PasswordFields, {
  EMPTY_PASSWORD_VALUES,
  isPasswordFormTouched,
  type PasswordFormValues,
} from "@/components/admin/PasswordFields";
import { changePasswordSchema } from "@/lib/validations";
import { translateValidation } from "@/i18n/validation";
import type { BusinessLocation } from "@/lib/location";
import { needsMapPoint } from "@/lib/address-point";
import {
  BusinessHours,
  DEFAULT_BUSINESS_HOURS,
  DayHours,
  Weekday,
  parseBusinessHours,
} from "@/lib/business-hours";

// Monday first, as most businesses read a week.
const DAY_ORDER: Weekday[] = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const DEFAULT_BLOCK: DayHours = { start: "09:00", end: "18:00" };
const MAX_BLOCKS = 4; // keep in sync with MAX_BLOCKS_PER_DAY in src/lib/business-hours.ts

// A block needs both times and a closing time after the opening time.
const isInvalidBlock = (block: DayHours) => !block.start || !block.end || block.start >= block.end;

// Blocks of one day must not share time; compared in time order.
const blocksOverlap = (blocks: DayHours[]) => {
  const sorted = [...blocks].sort((a, b) => (a.start < b.start ? -1 : 1));
  return sorted.some((block, i) => i > 0 && sorted[i - 1].end > block.start);
};

// A new block starts where the last one ends and lasts an hour, so it does not overlap by default.
const nextBlock = (blocks: DayHours[]): DayHours => {
  const last = blocks[blocks.length - 1];
  if (!last) return DEFAULT_BLOCK;
  const [h, m] = last.end.split(":").map(Number);
  const endMinutes = Math.min(h * 60 + m + 60, 23 * 60 + 59);
  const end = `${String(Math.floor(endMinutes / 60)).padStart(2, "0")}:${String(endMinutes % 60).padStart(2, "0")}`;
  return { start: last.end, end };
};

export default function BusinessProfilePage() {
  const { t, lang } = useTranslation();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Password section: saved with the page's one Save button. null until the server says if a password exists.
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [passwordValues, setPasswordValues] = useState<PasswordFormValues>(EMPTY_PASSWORD_VALUES);
  const [showPasswords, setShowPasswords] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/tenants/account/password")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { hasPassword: boolean } | null) => {
        if (!cancelled && data) setHasPassword(data.hasPassword);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Tenant state
  const [slug, setSlug] = useState("");
  const [customDomain, setCustomDomain] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [dialCode, setDialCode] = useState(DEFAULT_DIAL_CODE);
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [businessInfo, setBusinessInfo] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  // A logo URL that does not load shows the empty-logo placeholder instead of broken alt text.
  const [logoFailed, setLogoFailed] = useState(false);
  useEffect(() => { setLogoFailed(false); }, [logoUrl]);
  const [ownerName, setOwnerName] = useState("");
  const [hasPhysicalLocation, setHasPhysicalLocation] = useState(false);
  // How the business sees patients; with "BOTH" the bot and the booking page ask each visit.
  const [serviceModes, setServiceModes] = useState<"IN_PERSON" | "ONLINE" | "BOTH">("IN_PERSON");
  // Whether the business books minors (#177); shown only to a business that books visits.
  const [minorsPolicy, setMinorsPolicy] = useState<MinorsPolicy>("ALLOWED");
  const [isBookingEnabled, setIsBookingEnabled] = useState(false);
  // Business time zone (ticket #111): detected from the address on save, or chosen here.
  const [timeZone, setTimeZone] = useState<string>(DEFAULT_TIME_ZONE);
  const [savedTimeZone, setSavedTimeZone] = useState<string>(DEFAULT_TIME_ZONE);
  const [timeZoneNotice, setTimeZoneNotice] = useState<string | null>(null);
  // Ticket #127: visits that will read another hour on the picked zone, and the owner's acceptance of it.
  const zoneShift = useZoneShift(savedTimeZone, timeZone);
  const [zoneShiftConfirmed, setZoneShiftConfirmed] = useState(false);
  const [location, setLocation] = useState<BusinessLocation | null>(null);
  const [hours, setHours] = useState<BusinessHours>(DEFAULT_BUSINESS_HOURS);

  // Apps, the agenda and the old ?cancelSettings=1 link open "Colores de citas" (owner D7): the page draws its sections
  // only once it has loaded, so the browser's own jump to the anchor has nothing to reach; it is done here once.
  useEffect(() => {
    if (loading || window.location.hash !== `#${BUSINESS_COLORS_SECTION_ID}`) return;
    document.getElementById(BUSINESS_COLORS_SECTION_ID)?.scrollIntoView({ block: "start" });
  }, [loading]);

  // Store initial saved values to display as reference and placeholders
  const [initialData, setInitialData] = useState<{
    name: string;
    whatsappNumber: string;
    businessInfo: string;
    logoUrl: string;
  }>({ name: "", whatsappNumber: "", businessInfo: "", logoUrl: "" });

  useEffect(() => {
    async function loadBusinessData() {
      try {
        setLoading(true);
        const res = await fetch("/api/tenants/business");
        if (!res.ok) throw new Error("Failed to load business profile");
        const data = await res.json();
        const tenantData = data.tenant || data;

        const currentSlug = tenantData.slug || "";
        const currentCustomDomain = tenantData.customDomain || null;
        const currentName = tenantData.name || "";
        const currentWhatsapp = tenantData.whatsappNumber || "";
        const currentInfo = tenantData.businessInfo || "";
        const currentLogo = tenantData.logoUrl || "";

        setSlug(currentSlug);
        setCustomDomain(currentCustomDomain);
        setName(currentName);
        const { dial, local } = splitFullPhone(currentWhatsapp);
        // A saved number keeps its dial code; with none, start from the country of the business zone (ticket #120).
        setDialCode(currentWhatsapp ? dial : defaultDialCodeForZone(tenantData.timeZone));
        setWhatsappNumber(local);
        setBusinessInfo(currentInfo);
        setLogoUrl(currentLogo);
        setHours(parseBusinessHours(data.businessHours));
        setOwnerName(tenantData.ownerName || "");
        setHasPhysicalLocation(Boolean(tenantData.hasPhysicalLocation));
        if (tenantData.serviceModes) setServiceModes(tenantData.serviceModes);
        setMinorsPolicy(minorsPolicyOf(tenantData.minorsPolicy));
        setIsBookingEnabled(Boolean(tenantData.isBookingEnabled));
        if (tenantData.timeZone) {
          setTimeZone(tenantData.timeZone);
          setSavedTimeZone(tenantData.timeZone);
        }
        setLocation(
          tenantData.address
            ? {
                address: tenantData.address,
                placeId: tenantData.placeId,
                latitude: tenantData.latitude,
                longitude: tenantData.longitude,
              }
            : null
        );

        setInitialData({
          name: currentName,
          whatsappNumber: currentWhatsapp,
          businessInfo: currentInfo,
          logoUrl: currentLogo,
        });
      } catch (err) {
        console.error("Error loading business profile:", err);
        setError(t.businessUi.loadError);
      } finally {
        setLoading(false);
      }
    }
    loadBusinessData();
  }, []);

  // Compute live storefront link (dev vs prod friendly)
  const storefrontUrl = typeof window !== "undefined"
    ? window.location.hostname.includes("localhost")
      ? `http://${slug}.localhost:3000`
      : `https://${customDomain || `${slug}.newaigent.com`}`
    : `https://${slug}.newaigent.com`;

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setError(t.businessUi.fileTooLarge);
      return;
    }

    try {
      setUploadingLogo(true);
      setError(null);
      const formData = new FormData();
      formData.append("file", file);
      formData.append("kind", "logo");

      const res = await fetch("/api/upload/cloudinary", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || t.businessUi.logoUploadError);
      }

      const data = await res.json();
      setLogoUrl(data.url);
    } catch (err: any) {
      console.error("Logo upload error:", err);
      setError(err.message || t.businessUi.imageUploadError);
    } finally {
      setUploadingLogo(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemoveLogo = () => {
    setLogoUrl("");
  };

  const setBlocks = (weekday: Weekday, blocks: DayHours[]) => {
    setHours((prev) => ({ ...prev, [weekday]: blocks }));
  };

  const updateBlock = (weekday: Weekday, index: number, patch: Partial<DayHours>) => {
    setBlocks(weekday, hours[weekday].map((block, i) => (i === index ? { ...block, ...patch } : block)));
  };

  const removeBlock = (weekday: Weekday, index: number) => {
    setBlocks(weekday, hours[weekday].filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(t.crm.business.nameLabel);
      return;
    }

    const fullWhatsapp = buildFullPhone(dialCode, whatsappNumber);
    if (!/^\+\d{8,15}$/.test(fullWhatsapp)) {
      setError(t.crm.business.whatsappRequired);
      return;
    }

    // The address the customers read is required (the point is not: #206). Same 5 characters the server asks for.
    if (hasPhysicalLocation && (location?.address.trim().length ?? 0) < 5) {
      setError(t.locationUi.addressTextMissing);
      return;
    }

    if (DAY_ORDER.some((weekday) => hours[weekday].some(isInvalidBlock))) {
      setError(t.crm.business.hoursInvalidRange);
      return;
    }
    if (DAY_ORDER.some((weekday) => blocksOverlap(hours[weekday]))) {
      setError(t.crm.business.hoursOverlap);
      return;
    }
    // Ticket #127: a new zone that moves booked visits on the clock waits for the owner's tick (the server checks too).
    if (timeZone !== savedTimeZone && (zoneShift.loading || (zoneShift.count > 0 && !zoneShiftConfirmed))) {
      setError(translateApiError(t, "time_zone_shift_unconfirmed") ?? t.crm.business.saveError);
      return;
    }

    // The password section is checked before anything is saved, so a bad password saves nothing.
    const passwordTouched = isPasswordFormTouched(passwordValues);
    if (passwordTouched) {
      if (hasPassword === null) {
        setError(t.crm.business.saveError);
        return;
      }
      const parsed = changePasswordSchema.safeParse({
        currentPassword: hasPassword ? passwordValues.currentPassword : undefined,
        newPassword: passwordValues.newPassword,
        confirmPassword: passwordValues.confirmPassword,
      });
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        setError(translateValidation(t, issue.message) ?? issue.message);
        return;
      }
      if (hasPassword && !passwordValues.currentPassword) {
        setError(translateApiError(t, "current_password_required") ?? t.crm.business.saveError);
        return;
      }
    }

    try {
      setSaving(true);
      setError(null);

      if (passwordTouched) {
        const passwordRes = await fetch("/api/tenants/account/password", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            currentPassword: hasPassword ? passwordValues.currentPassword : undefined,
            newPassword: passwordValues.newPassword,
            confirmPassword: passwordValues.confirmPassword,
          }),
        });
        if (!passwordRes.ok) {
          const data = await passwordRes.json().catch(() => ({}));
          throw new Error(translateApiError(t, data.error) || t.crm.business.saveError);
        }
        // Cleared as soon as the password is stored, so a later failure in the business save cannot re-send it.
        setPasswordValues(EMPTY_PASSWORD_VALUES);
        setHasPassword(true);
      }

      const res = await fetch("/api/tenants/business", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          whatsappNumber: fullWhatsapp,
          businessInfo: businessInfo.trim(),
          logoUrl: logoUrl.trim() || null,
          businessHours: hours,
          ownerName: ownerName.trim(),
          hasPhysicalLocation,
          serviceModes,
          minorsPolicy,
          timeZone,
          confirmZoneShift: zoneShiftConfirmed,
          address: hasPhysicalLocation ? location?.address : null,
          placeId: hasPhysicalLocation ? location?.placeId ?? null : null,
          latitude: hasPhysicalLocation ? location?.latitude ?? null : null,
          longitude: hasPhysicalLocation ? location?.longitude ?? null : null,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(translateApiError(t, data.error) || t.crm.business.saveError);
      }
      const savedData = await res.json().catch(() => ({}));
      if (typeof savedData.timeZone === "string") {
        setTimeZone(savedData.timeZone);
        setSavedTimeZone(savedData.timeZone);
      }
      setZoneShiftConfirmed(false);
      setTimeZoneNotice(
        savedData.timeZoneDetection === "detected"
          ? fill(t.locationUi.timeZoneDetected, { zona: timeZoneLabel(savedData.timeZone, lang) })
          : savedData.timeZoneDetection === "failed"
            ? t.locationUi.timeZoneDetectFailed
            : null,
      );

      setInitialData({
        name: name.trim(),
        whatsappNumber: fullWhatsapp,
        businessInfo: businessInfo.trim(),
        logoUrl: logoUrl.trim(),
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
      // The admin layout (sidebar name and logo, and the settings other CRM pages read, such as how the business
      // sees patients) is loaded on the server: refresh it so they show what was just saved without a page reload.
      router.refresh();
    } catch (err: any) {
      console.error("Error saving business profile:", err);
      setError(err.message || t.crm.business.saveError);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-3">
        <Loader2 className="animate-spin text-primary" size={32} />
        <p className="text-sm text-gray-500 dark:text-gray-400">{t.businessUi.loading}</p>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white flex items-center gap-2.5">
          <Building2 className="text-primary" size={26} />
          {t.crm.business.title}
        </h1>
        <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">
          {t.crm.business.subtitle}
        </p>
      </div>

      {/* Domain Info Card (Read-only) */}
      <div className="mb-8 p-5 bg-gray-50 dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 bg-gray-100 dark:bg-gray-800 rounded-xl text-primary mt-0.5">
              <Globe size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
                  {t.crm.business.domainCardTitle}
                </h2>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300">
                  <Lock size={11} />
                  {t.crm.business.domainLockedBadge}
                </span>
              </div>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {t.crm.business.domainCardDesc}
              </p>
              <div className="mt-2.5 inline-flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg text-sm font-mono text-gray-800 dark:text-gray-200">
                <span>{slug ? `${slug}.newaigent.com` : "..."}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center self-start sm:self-center">
            <a
              href={storefrontUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-medium text-primary bg-gray-100 dark:bg-gray-800 hover:bg-primary/20 dark:bg-gray-800 dark:hover:bg-primary/30 transition-colors"
            >
              <span>{t.crm.business.visitSite}</span>
              <ExternalLink size={14} />
            </a>
          </div>
        </div>
        <p className="text-[11px] text-gray-400 dark:text-gray-500 mt-3 pt-3 border-t border-gray-200/60 dark:border-gray-800 flex items-center gap-1.5">
          <Lock size={12} className="shrink-0" />
          {t.crm.business.domainLockedNote}
        </p>
      </div>

      {/* Main Profile Form */}
      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Brand Section Card */}
        <div className="p-6 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm space-y-6">
          <div className="flex items-center gap-2.5 pb-4 border-b border-gray-100 dark:border-gray-800">
            <Sparkles size={20} className="text-primary" />
            <div>
              <h2 className="font-semibold text-gray-900 dark:text-white text-base">
                {t.crm.business.brandSection}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {t.crm.business.brandSectionDesc}
              </p>
            </div>
          </div>

          {/* Logo Field */}
          <div className="space-y-3">
            <label className="block text-sm font-medium text-gray-900 dark:text-white">
              {t.crm.business.logoLabel}
            </label>

            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              {/* Preview Circle / Box */}
              <div className="relative w-24 h-24 rounded-xl border-2 border-dashed border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 flex items-center justify-center overflow-hidden shrink-0 group">
                {logoUrl && !logoFailed ? (
                  <div className="relative w-full h-full p-2 flex items-center justify-center">
                    <img
                      src={logoUrl}
                      alt={t.businessUi.logoPreviewAlt}
                      onError={() => setLogoFailed(true)}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center text-gray-400 dark:text-gray-500">
                    <Building2 size={30} className="stroke-[1.5]" />
                    <span className="text-xs mt-1 font-medium">{t.businessUi.noLogo}</span>
                  </div>
                )}
                {uploadingLogo && (
                  <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                    <Loader2 size={24} className="animate-spin text-white" />
                  </div>
                )}
              </div>

              {/* Upload actions */}
              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  onChange={handleLogoUpload}
                  className="hidden"
                  id="logo-upload-input"
                  disabled={uploadingLogo}
                />
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploadingLogo}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold text-gray-700 dark:text-gray-200 bg-gray-100 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700 transition-colors disabled:opacity-50"
                  >
                    <Upload size={14} />
                    {uploadingLogo ? t.crm.business.uploading : t.crm.business.uploadLogo}
                  </button>

                  {logoUrl && (
                    <button
                      type="button"
                      onClick={handleRemoveLogo}
                      disabled={uploadingLogo}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/30 transition-colors"
                    >
                      <Trash2 size={14} />
                      {t.crm.business.removeLogo}
                    </button>
                  )}
                </div>
                <p className="text-xs text-gray-400 dark:text-gray-500 leading-relaxed">
                  {t.crm.business.logoHint}
                </p>
              </div>
            </div>
          </div>

          {/* Business Name Field */}
          <div className="space-y-1.5 pt-2">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-medium text-gray-900 dark:text-white">
                {t.crm.business.nameLabel}
              </label>
              {initialData.name && (
                <span className="text-xs text-gray-400 dark:text-gray-500 font-normal">
                  {t.crm.business.currentValue} <span className="font-medium text-gray-700 dark:text-gray-300">{initialData.name}</span>
                </span>
              )}
            </div>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={initialData.name || t.crm.business.namePlaceholder}
              required
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all text-sm"
            />
          </div>
        </div>

        {/* Contact Section Card */}
        <div className="p-6 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5 pb-4 border-b border-gray-100 dark:border-gray-800">
            <Phone size={20} className="text-primary" />
            <div>
              <h2 className="font-semibold text-gray-900 dark:text-white text-base">
                {t.crm.business.contactSection}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {t.crm.business.contactSectionDesc}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-medium text-gray-900 dark:text-white">
                {t.crm.business.whatsappLabel}
              </label>
              {initialData.whatsappNumber && (
                <span className="text-xs text-gray-400 dark:text-gray-500 font-normal">
                  {t.crm.business.currentValue} <span className="font-medium text-gray-700 dark:text-gray-300">{initialData.whatsappNumber}</span>
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <select
                value={dialCode}
                onChange={(e) => setDialCode(e.target.value)}
                aria-label={t.crm.business.countryCode}
                className="w-28 shrink-0 px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all text-sm"
              >
                {PHONE_COUNTRIES.map((c) => (
                  <option key={c.iso} value={c.dial}>
                    {c.iso} +{c.dial}
                  </option>
                ))}
              </select>
              <input
                type="tel"
                required
                value={whatsappNumber}
                onChange={(e) => setWhatsappNumber(e.target.value)}
                placeholder={t.crm.business.whatsappPlaceholder}
                className="min-w-0 w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all text-sm"
              />
            </div>
            <p className="text-xs text-gray-400 dark:text-gray-500">
              {t.crm.business.whatsappHint}
            </p>
          </div>
        </div>

        {/* Security: password change, saved with the Save button below */}
        <PasswordFields
          hasPassword={hasPassword}
          values={passwordValues}
          showPasswords={showPasswords}
          onChange={(field, value) => setPasswordValues((prev) => ({ ...prev, [field]: value }))}
          onToggleShow={() => setShowPasswords((v) => !v)}
        />

        {/* AI Knowledge & Description Card */}
        <div className="p-6 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5 pb-4 border-b border-gray-100 dark:border-gray-800">
            <Bot size={20} className="text-primary" />
            <div>
              <h2 className="font-semibold text-gray-900 dark:text-white text-base">
                {t.crm.business.infoSection}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {t.crm.business.infoSectionDesc}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-sm font-medium text-gray-900 dark:text-white">
                {t.crm.business.infoLabel}
              </label>
              {initialData.businessInfo && (
                <span className="text-xs text-gray-400 dark:text-gray-500 font-normal truncate max-w-[280px]">
                  {t.crm.business.currentValue} <span className="font-medium text-gray-700 dark:text-gray-300">{initialData.businessInfo}</span>
                </span>
              )}
            </div>
            <textarea
              rows={4}
              value={businessInfo}
              onChange={(e) => setBusinessInfo(e.target.value)}
              placeholder={initialData.businessInfo || t.crm.business.infoPlaceholder}
              className="w-full px-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all text-sm resize-y"
            />
            <p className="text-xs text-gray-400 dark:text-gray-500">
              {t.crm.business.infoHint}
            </p>
          </div>
        </div>

        {/* Owner and physical location (address picked with Google Maps) */}
        <div className="p-6 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 space-y-4">
          <div className="flex items-center gap-2.5 pb-4 border-b border-gray-100 dark:border-gray-800">
            <MapPin size={20} className="text-primary" />
            <div>
              <h2 className="font-semibold text-gray-900 dark:text-white text-base">
                {t.locationUi.sectionTitle}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {t.locationUi.sectionDesc}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="owner-name" className="block text-sm font-medium text-gray-900 dark:text-white">
              {t.locationUi.ownerNameLabel} <span className="text-red-500" aria-hidden="true">*</span>
            </label>
            <input
              id="owner-name"
              type="text"
              required
              aria-required="true"
              aria-invalid={!ownerNameIsFilled(ownerName)}
              aria-describedby={ownerNameIsFilled(ownerName) ? undefined : "owner-name-required"}
              value={ownerName}
              maxLength={80}
              onChange={(e) => setOwnerName(e.target.value)}
              placeholder={t.locationUi.ownerNamePlaceholder}
              className="w-full px-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all text-sm"
            />
            {!ownerNameIsFilled(ownerName) && (
              <p id="owner-name-required" className="text-xs text-red-600 dark:text-red-400">{t.locationUi.ownerNameRequired}</p>
            )}
          </div>

          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={hasPhysicalLocation}
              onChange={(e) => setHasPhysicalLocation(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-primary focus:ring-primary"
            />
            <span>
              <span className="block text-sm font-medium text-gray-900 dark:text-white">
                {t.locationUi.physicalLocationLabel}
              </span>
              <span className="block text-xs text-gray-500 dark:text-gray-400">
                {t.locationUi.physicalLocationHint}
              </span>
            </span>
          </label>

          {hasPhysicalLocation && (
            <div className="space-y-1.5">
              <span className="block text-sm font-medium text-gray-900 dark:text-white">
                {t.locationUi.addressLabel}
              </span>
              {/* Not blocking: without a point, "Cómo llegar" sends the text and the map picks the place (#206). */}
              {needsMapPoint({ hasPhysicalLocation, location }) && (
                <div role="status" className="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/50 p-3">
                  <p className="flex items-start gap-2 text-xs text-gray-700 dark:text-gray-300">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                    <span>{t.locationUi.mapPointMissing}</span>
                  </p>
                </div>
              )}
              <AddressSearch
                separatePoint
                value={location}
                onChange={(next) => {
                  setLocation(next);
                  // The zone Google gives for the picked place (ticket #111) is proposed right away; saving keeps it.
                  if (next?.timeZone) {
                    setTimeZone(next.timeZone);
                    setZoneShiftConfirmed(false);
                    setTimeZoneNotice(fill(t.locationUi.timeZoneProposed, { zona: timeZoneLabel(next.timeZone, lang) }));
                  }
                }}
              />
            </div>
          )}

          <div className="space-y-2">
            <label htmlFor="service-modes" className="text-sm font-medium text-gray-900 dark:text-white block">
              {t.locationUi.serviceModesLabel}
            </label>
            <p className="text-xs text-gray-500 dark:text-gray-400">{t.locationUi.serviceModesHint}</p>
            <select
              id="service-modes"
              value={serviceModes}
              onChange={(e) => setServiceModes(e.target.value as "IN_PERSON" | "ONLINE" | "BOTH")}
              className="select-themed w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all text-sm"
            >
              <option value="IN_PERSON">{t.locationUi.serviceModesInPerson}</option>
              <option value="ONLINE">{t.locationUi.serviceModesOnline}</option>
              <option value="BOTH">{t.locationUi.serviceModesBoth}</option>
            </select>
            {serviceModes !== "ONLINE" && !hasPhysicalLocation && (
              <p className="text-xs text-gray-500 dark:text-gray-400">{t.locationUi.serviceModesNeedsAddress}</p>
            )}
          </div>

          {isBookingEnabled && (
            <div className="space-y-2">
              <label htmlFor="minors-policy" className="text-sm font-medium text-gray-900 dark:text-white block">
                {t.locationUi.minorsPolicyLabel}
              </label>
              <p className="text-xs text-gray-500 dark:text-gray-400">{t.locationUi.minorsPolicyHint}</p>
              <select
                id="minors-policy"
                value={minorsPolicy}
                onChange={(e) => setMinorsPolicy(minorsPolicyOf(e.target.value))}
                className="select-themed w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all text-sm"
              >
                <option value="ALLOWED">{t.locationUi.minorsPolicyAllowed}</option>
                <option value="WITH_COMPANION">{t.locationUi.minorsPolicyWithCompanion}</option>
                <option value="NOT_SERVED">{t.locationUi.minorsPolicyNotServed}</option>
              </select>
            </div>
          )}

          <div className="space-y-2">
            <label htmlFor="time-zone" className="text-sm font-medium text-gray-900 dark:text-white block">
              {t.locationUi.timeZoneLabel}
            </label>
            <p className="text-xs text-gray-500 dark:text-gray-400">{t.locationUi.timeZoneHint}</p>
            <select
              id="time-zone"
              value={timeZone}
              onChange={(e) => {
                setTimeZone(e.target.value);
                setTimeZoneNotice(null);
                setZoneShiftConfirmed(false);
              }}
              className="select-themed w-full px-3 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all text-sm"
            >
              {timeZoneOptionsFor(timeZone).map((option) => (
                <option key={option.value} value={option.value}>
                  {option.owner[lang === "en" ? "en" : "es"]}
                </option>
              ))}
            </select>
            {timeZone !== savedTimeZone && (
              <p className="text-xs text-gray-500 dark:text-gray-400">{t.locationUi.timeZoneChangeNotice}</p>
            )}
            {timeZoneNotice && <p role="status" className="text-xs text-gray-600 dark:text-gray-300">{timeZoneNotice}</p>}
            <TimeZoneShiftReview shift={zoneShift} confirmed={zoneShiftConfirmed} onConfirmedChange={setZoneShiftConfirmed} />
            <TimeZoneMismatchNotice
              savedZone={savedTimeZone}
              selectedZone={timeZone}
              onUseAddressZone={(zone) => {
                setTimeZone(zone);
                setTimeZoneNotice(null);
                setZoneShiftConfirmed(false);
              }}
            />
          </div>
        </div>

        {/* Business hours: one weekly schedule for the storefront and the WhatsApp bot */}
        <div className="p-6 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm space-y-4">
          <div className="flex items-center gap-2.5 pb-4 border-b border-gray-100 dark:border-gray-800">
            <Clock size={20} className="text-primary" />
            <div>
              <h2 className="font-semibold text-gray-900 dark:text-white text-base">
                {t.crm.business.hoursSection}
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {t.crm.business.hoursSectionDesc}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {DAY_ORDER.map((weekday) => {
              const blocks = hours[weekday];
              const dayName = t.crm.business.hoursDays[weekday];
              const isOpen = blocks.length > 0;
              return (
                <div key={weekday} className="flex flex-wrap items-start gap-3">
                  <label className="flex items-center gap-2 w-36 pt-2 text-sm font-medium text-gray-900 dark:text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isOpen}
                      onChange={() => setBlocks(weekday, isOpen ? [] : [DEFAULT_BLOCK])}
                      className="w-4 h-4 accent-primary rounded cursor-pointer"
                    />
                    {dayName}
                  </label>

                  {isOpen ? (
                    <div className="flex-1 min-w-[16rem] space-y-2">
                      {blocks.map((block, index) => (
                        <div key={index} className="flex flex-wrap items-center gap-2">
                          <input
                            type="time"
                            aria-label={`${dayName}: ${t.crm.business.hoursFrom} ${index + 1}`}
                            value={block.start}
                            onChange={(e) => updateBlock(weekday, index, { start: e.target.value })}
                            className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary"
                          />
                          <span className="text-xs text-gray-400 dark:text-gray-500">{t.crm.business.hoursTo}</span>
                          <input
                            type="time"
                            aria-label={`${dayName}: ${t.crm.business.hoursTo} ${index + 1}`}
                            value={block.end}
                            onChange={(e) => updateBlock(weekday, index, { end: e.target.value })}
                            className="px-3 py-2 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary"
                          />
                          {blocks.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeBlock(weekday, index)}
                              aria-label={`${dayName}: ${t.crm.business.hoursRemoveBlock} ${index + 1}`}
                              className="p-2 rounded-lg text-gray-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                          {isInvalidBlock(block) && (
                            <span className="text-xs text-red-600 dark:text-red-400">{t.crm.business.hoursInvalidRange}</span>
                          )}
                        </div>
                      ))}
                      {blocks.length < MAX_BLOCKS && (
                        <button
                          type="button"
                          onClick={() => setBlocks(weekday, [...blocks, nextBlock(blocks)])}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline cursor-pointer"
                        >
                          <Plus size={14} />
                          {t.crm.business.hoursAddBlock}
                        </button>
                      )}
                    </div>
                  ) : (
                    <span className="pt-2 text-xs text-gray-400 dark:text-gray-500">{t.crm.business.hoursClosed}</span>
                  )}
                </div>
              );
            })}
          </div>

          <p className="text-xs text-gray-400 dark:text-gray-500">
            {t.crm.business.hoursHint}
          </p>
        </div>

        {/* Feedback alert (Error) */}
        {error && (
          <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex items-center gap-3 text-red-700 dark:text-red-300 text-sm">
            <AlertCircle size={18} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Action bar */}
        <div className="flex items-center justify-between pt-4">
          <div className="flex items-center gap-2">
            {saved && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary bg-primary/10 px-3 py-1.5 rounded-lg border border-primary/30">
                <Check size={14} />
                {t.crm.business.savedSuccess}
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={saving || uploadingLogo || !ownerNameIsFilled(ownerName)}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl text-sm font-semibold text-[color:var(--on-primary)] bg-primary hover:bg-primary/90 focus:outline-hidden focus:ring-2 focus:ring-primary/30 transition-all disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            {saving ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>{t.crm.business.savingBtn}</span>
              </>
            ) : (
              <>
                <Check size={16} />
                <span>{t.crm.business.saveBtn}</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Colores de citas (plan colores-cita-espejo, part D; owner D5, D7): outside the form, because every choice saves
          at once and the page's Save button does not touch it. ADMIN only, like the whole page; the routes check it. */}
      <section
        id={BUSINESS_COLORS_SECTION_ID}
        aria-labelledby="business-colors-title"
        className="mt-8 scroll-mt-20 md:scroll-mt-6 p-4 sm:p-6 bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm space-y-5"
      >
        <div className="flex items-center gap-2.5 pb-4 border-b border-gray-100 dark:border-gray-800">
          <Palette size={20} className="text-primary shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <h2 id="business-colors-title" className="font-semibold text-gray-900 dark:text-white text-base">
              {t.crm.business.colorsSection}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">{t.crm.business.colorsSectionDesc}</p>
          </div>
        </div>
        <CalendarCancelSettings />
      </section>
    </div>
  );
}
