"use client";
import { useState, useEffect } from "react";
import { Trash2, Plus, GripVertical, Check, Pencil, Eye, EyeOff, HelpCircle } from "lucide-react";
import { useTranslation } from "@/i18n";
import FormPanel from "@/components/admin/FormPanel";
import { useConfirm } from "@/components/ui/feedback/useConfirm";
import { notify } from "@/components/ui/feedback/notify";
import { fill } from "@/lib/utils";

interface FAQ {
  id: string;
  question: string;
  answer: string;
  sortOrder: number;
  isActive: boolean;
}

export default function FAQPage() {
  const { t } = useTranslation();
  const [faqs, setFaqs] = useState<FAQ[]>([]);
  const [newQuestion, setNewQuestion] = useState("");
  const [newAnswer, setNewAnswer] = useState("");
  const [adding, setAdding] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editQuestion, setEditQuestion] = useState("");
  const [editAnswer, setEditAnswer] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  // Named askFirst: a bare confirm( reads as the browser box (tests/no-native-dialogs-guard.test.ts).
  const { confirm: askFirst, confirmDialog } = useConfirm();

  const fetchFaqs = async () => {
    const res = await fetch(`/api/faqs?t=${Date.now()}`);
    if (res.ok) setFaqs(await res.json());
  };

  useEffect(() => { fetchFaqs(); }, []);

  const addFaq = async () => {
    if (!newQuestion.trim() || !newAnswer.trim()) return;
    setAdding(true);
    try {
      const res = await fetch("/api/faqs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: newQuestion.trim(), answer: newAnswer.trim() }),
      });
      if (res.ok) {
        const newFaq = await res.json();
        setFaqs((prev) => [...prev, newFaq]);
        setNewQuestion("");
        setNewAnswer("");
        setShowAddForm(false);
      }
    } finally {
      setAdding(false);
    }
  };

  // Deleting asks first (danger): api/faqs/[id] DELETE erases the row, so the WhatsApp assistant stops using it.
  const requestDeleteFaq = async (faq: FAQ) => {
    const confirmed = await askFirst({
      title: fill(t.confirmUi.deleteNamedTitle, { name: faq.question }),
      description: t.crm.faq.deleteConsequence,
      confirmLabel: t.confirmUi.deleteFaqAction,
      tone: "danger",
      action: async () => {
        const res = await fetch(`/api/faqs/${faq.id}`, { method: "DELETE" });
        if (!res.ok) throw await res.json().catch(() => ({}));
      },
    });
    if (!confirmed) return;
    notify.success(fill(t.confirmUi.deletedNamed, { name: faq.question }));
    await fetchFaqs();
  };

  const toggleActive = async (faq: FAQ) => {
    await fetch(`/api/faqs/${faq.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...faq, isActive: !faq.isActive }),
    });
    setFaqs((prev) => prev.map((f) => (f.id === faq.id ? { ...f, isActive: !f.isActive } : f)));
  };

  const startEditing = (faq: FAQ) => {
    setEditingId(faq.id);
    setEditQuestion(faq.question);
    setEditAnswer(faq.answer);
  };

  const saveEdit = async () => {
    if (!editingId) return;
    setSavingEdit(true);
    try {
      await fetch(`/api/faqs/${editingId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: editQuestion.trim(), answer: editAnswer.trim() }),
      });
      setFaqs((prev) =>
        prev.map((f) =>
          f.id === editingId ? { ...f, question: editQuestion.trim(), answer: editAnswer.trim() } : f
        )
      );
      setEditingId(null);
    } finally {
      setSavingEdit(false);
    }
  };

  // Drag & drop reorder
  const handleDragStart = (id: string) => setDragging(id);
  const handleDragOver = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!dragging || dragging === targetId) return;
    const from = faqs.findIndex((i) => i.id === dragging);
    const to = faqs.findIndex((i) => i.id === targetId);
    if (from === -1 || to === -1) return;
    const reordered = [...faqs];
    const [moved] = reordered.splice(from, 1);
    reordered.splice(to, 0, moved);
    setFaqs(reordered);
  };
  const handleDrop = async () => {
    setDragging(null);
    await fetch("/api/faqs", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ order: faqs.map((f, i) => ({ id: f.id, sortOrder: i })) }),
    });
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between mb-8 gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white flex items-center gap-2.5">
            <HelpCircle className="text-primary" size={26} />
            {t.crm.faq.title}
          </h1>
          <p className="text-gray-500 dark:text-gray-400 text-sm mt-1">{t.crm.faq.subtitle}</p>
        </div>
        {!showAddForm && (
          <button 
            onClick={() => setShowAddForm(true)}
            className="btn-primary inline-flex items-center gap-2 min-h-11 sm:min-h-0 shrink-0"
          >
            <Plus size={18} aria-hidden="true" /> {t.crm.faq.newQuestionBtn}
          </button>
        )}
      </div>

      {/* Agregar FAQ */}
      {showAddForm && (
        <FormPanel icon={<Plus size={18} className="text-primary" />} title={t.crm.faq.addTitle} onClose={() => setShowAddForm(false)}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">{t.crm.faq.questionLabel}</label>
              <textarea
                value={newQuestion}
                onChange={(e) => setNewQuestion(e.target.value)}
                className="input min-h-[120px] resize-none bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 focus:ring-2 focus:ring-primary/20 transition-all text-sm"
                placeholder={t.crm.faq.questionPlaceholder}
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-semibold text-gray-700 dark:text-gray-200">{t.crm.faq.answerLabel}</label>
              <textarea
                value={newAnswer}
                onChange={(e) => setNewAnswer(e.target.value)}
                className="input min-h-[120px] resize-none bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 focus:ring-2 focus:ring-primary/20 transition-all text-sm"
                placeholder={t.crm.faq.answerPlaceholder}
              />
            </div>
          </div>
          
          <div className="flex gap-3">
             <button
              onClick={addFaq}
              disabled={!newQuestion.trim() || !newAnswer.trim() || adding}
              className="btn-primary flex items-center justify-center gap-2 px-6 h-11 font-semibold "
            >
              {adding ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : <Check size={18} />}
              {adding ? t.crm.faq.savingBtn : t.crm.faq.saveBtn}
            </button>
            <button
              onClick={() => setShowAddForm(false)}
              className="btn-ghost px-6 h-11 font-semibold text-gray-500"
            >
              {t.crm.faq.cancelBtn}
            </button>
          </div>
        </FormPanel>
      )}

      {/* Lista de FAQs */}
      <div>
        <h2 className="font-semibold text-gray-900 dark:text-white mb-6 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gray-100 dark:bg-gray-800 flex items-center justify-center">
            <Check size={18} className="text-gray-500" />
          </div>
          {t.crm.faq.listTitle} ({faqs.length})
          <span className="text-xs font-semibold text-primary bg-gray-100 dark:bg-gray-800 px-2.5 py-1 rounded-full border border-gray-200 dark:border-gray-800">
            {t.crm.faq.dragReorder}
          </span>
        </h2>

        {faqs.length === 0 ? (
          <div className="card text-center py-10 text-gray-400">
            <p className="text-sm">{t.crm.faq.empty}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {faqs.map((faq, index) => (
              <div
                key={faq.id}
                draggable
                onDragStart={() => handleDragStart(faq.id)}
                onDragOver={(e) => handleDragOver(e, faq.id)}
                onDrop={handleDrop}
                className={`card flex gap-4 p-4 cursor-grab active:cursor-grabbing transition-all ${
                  dragging === faq.id ? "opacity-50 scale-95" : ""
                }`}
              >
                <div className="flex items-center pt-1">
                  <GripVertical size={18} className="text-gray-300 flex-shrink-0" />
                  <span className="text-xs text-gray-400 w-5 flex-shrink-0 text-center">{index + 1}</span>
                </div>
                
                <div className="flex-1 min-w-0">
                  {editingId === faq.id ? (
                    <div className="space-y-3">
                      <div>
                        <textarea
                          value={editQuestion}
                          onChange={(e) => setEditQuestion(e.target.value)}
                          className="input text-sm font-medium mb-2 min-h-[80px] resize-none"
                        />
                        <textarea
                          value={editAnswer}
                          onChange={(e) => setEditAnswer(e.target.value)}
                          className="input text-sm min-h-[80px] resize-none"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button onClick={saveEdit} disabled={savingEdit} className="btn-primary py-1.5 px-3 text-xs flex items-center gap-1 w-max">
                          <Check size={14} /> {t.crm.faq.editSave}
                        </button>
                        <button onClick={() => setEditingId(null)} className="btn-ghost py-1.5 px-3 text-xs w-max">
                          {t.crm.faq.cancelBtn}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <p className={`text-sm font-semibold ${!faq.isActive ? "text-gray-400 line-through" : "text-gray-900 dark:text-white"}`}>
                          {faq.question}
                        </p>
                        <span className={`badge text-xs ${faq.isActive ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>
                          {faq.isActive ? t.crm.faq.visible : t.crm.faq.hidden}
                        </span>
                      </div>
                      <p className={`text-sm whitespace-pre-wrap ${!faq.isActive ? "text-gray-400" : "text-gray-600 dark:text-gray-400"}`}>
                        {faq.answer}
                      </p>
                    </div>
                  )}
                </div>

                {editingId !== faq.id && (
                  <div className="flex flex-col gap-1 flex-shrink-0 justify-start">
                    <button
                      onClick={() => toggleActive(faq)}
                      title={faq.isActive ? t.adminUi.faqHide : t.adminUi.faqShow}
                      className="p-2 rounded-lg hover:bg-gray-100 text-gray-500 hover:text-primary transition-colors flex justify-center"
                    >
                      {faq.isActive ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                    <button
                      onClick={() => startEditing(faq)}
                      title={t.adminUi.faqEdit}
                      className="p-2 rounded-lg hover:bg-gray-100 text-gray-500 hover:text-primary transition-colors flex justify-center"
                    >
                      <Pencil size={16} />
                    </button>
                    <button
                      onClick={() => void requestDeleteFaq(faq)}
                      title={t.adminUi.faqDelete}
                      aria-label={t.confirmUi.deleteFaqAction}
                      className="p-2 rounded-lg hover:bg-[color:var(--feedback-danger-soft)] text-gray-500 hover:text-[color:var(--feedback-danger)] transition-colors flex justify-center"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {confirmDialog}
    </div>
  );
}
