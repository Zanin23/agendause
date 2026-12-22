import { useEffect, useMemo, useRef, useState } from "react";
import { confirmDialog } from "@/components/ConfirmDialog";
import { StickyNote, Plus, Trash2, Pencil, Save, X, Building2, CalendarDays, PlusCircle, Search, Feather, Paperclip, FileText, Image as ImageIcon, Download, Loader2, ListChecks, Camera, PenLine, Eraser } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { AppHeader } from "@/components/AppHeader";
import { BackButton } from "@/components/BackButton";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";

type Note = {
  id: string;
  user_id: string;
  company: string | null;
  note_date: string;
  content: string;
  created_at: string;
};

type Attachment = {
  id: string;
  note_id: string;
  user_id: string;
  file_name: string;
  mime_type: string | null;
  size_bytes: number | null;
  storage_path: string;
  created_at: string;
};

const formatBytes = (n?: number | null) => {
  if (!n && n !== 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
};
const isImage = (mime?: string | null) => !!mime && mime.startsWith("image/");
const CHECKLIST_ITEM = /^([☐☑])\s?(.*)$/;
const appendChecklistItem = (
  value: string,
  setValue: (value: string) => void,
  textareaRef: { current: HTMLTextAreaElement | null },
) => {
  const nextValue = `${value}${value && !value.endsWith("\n") ? "\n" : ""}☐ `;
  setValue(nextValue);
  requestAnimationFrame(() => {
    textareaRef.current?.focus();
    textareaRef.current?.setSelectionRange(nextValue.length, nextValue.length);
  });
};

const todayStr = () => new Date().toISOString().slice(0, 10);

// Alterna a animação do card principal a cada 3 horas
const useComposerVariant = () => {
  const compute = () => Math.floor(Date.now() / (1000 * 60 * 60 * 3)) % 2;
  const [variant, setVariant] = useState<number>(compute);
  useEffect(() => {
    const id = setInterval(() => setVariant(compute()), 60 * 1000);
    return () => clearInterval(id);
  }, []);
  return variant;
};

const MONTHS_PT = ["jan","fev","mar","abr","mai","jun","jul","ago","set","out","nov","dez"];
const WEEKDAYS_PT = ["domingo","segunda","terça","quarta","quinta","sexta","sábado"];

const parseLocalDate = (d: string) => {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(y, m - 1, day);
};
const formatDateLong = (d: string) => {
  const dt = parseLocalDate(d);
  return `${WEEKDAYS_PT[dt.getDay()]}, ${dt.getDate()} de ${MONTHS_PT[dt.getMonth()]} de ${dt.getFullYear()}`;
};
const formatTime = (iso: string) => {
  const dt = new Date(iso);
  return dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
};
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

const Notes = () => {
  const { user } = useAuth();
  const composerVariant = useComposerVariant();
  const contentTextareaRef = useRef<HTMLTextAreaElement>(null);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);
  const handwritingCanvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);
  const [notes, setNotes] = useState<Note[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [uploadingFor, setUploadingFor] = useState<string | null>(null);
  const [companies, setCompanies] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedCompany, setSelectedCompany] = useState<string>("");
  const [freeNotesMode, setFreeNotesMode] = useState(false);
  const [handwritingOpen, setHandwritingOpen] = useState(false);
  const [companyInput, setCompanyInput] = useState("");
  const [noteDate, setNoteDate] = useState(todayStr());
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");
  const [editDate, setEditDate] = useState("");

  const [filter, setFilter] = useState("");

  const [addCompanyOpen, setAddCompanyOpen] = useState(false);
  const [newCompanyName, setNewCompanyName] = useState("");

  const load = async () => {
    setLoading(true);
    const [notesRes, trainingsRes, attRes] = await Promise.all([
      supabase.from("company_notes").select("*").order("note_date", { ascending: false }).order("created_at", { ascending: false }),
      supabase.from("trainings").select("client").not("client", "is", null),
      supabase.from("note_attachments" as any).select("*").order("created_at", { ascending: true }),
    ]);
    if (notesRes.error) toast.error(notesRes.error.message);
    const list = (notesRes.data ?? []) as Note[];
    setNotes(list);
    setAttachments(((attRes as any)?.data ?? []) as Attachment[]);
    const setNames = new Set<string>();
    list.forEach((n) => n.company && setNames.add(n.company));
    (trainingsRes.data ?? []).forEach((t: any) => t.client && setNames.add(t.client));
    setCompanies(Array.from(setNames).sort((a, b) => a.localeCompare(b, "pt-BR")));
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!handwritingOpen || !handwritingCanvasRef.current) return;
    const canvas = handwritingCanvasRef.current;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "#172033";
    context.lineWidth = 7;
    context.lineCap = "round";
    context.lineJoin = "round";
  }, [handwritingOpen]);

  const getCanvasPoint = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * (canvas.width / bounds.width),
      y: (event.clientY - bounds.top) * (canvas.height / bounds.height),
    };
  };

  const beginHandwriting = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const context = event.currentTarget.getContext("2d");
    if (!context) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = getCanvasPoint(event);
    context.beginPath();
    context.moveTo(point.x, point.y);
    isDrawingRef.current = true;
  };

  const drawHandwriting = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const context = event.currentTarget.getContext("2d");
    if (!context) return;
    const point = getCanvasPoint(event);
    context.lineTo(point.x, point.y);
    context.stroke();
  };

  const finishHandwriting = () => {
    isDrawingRef.current = false;
  };

  const clearHandwriting = () => {
    const canvas = handwritingCanvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
  };

  const addHandwritingToNote = () => {
    const canvas = handwritingCanvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return toast.error("Não foi possível criar a imagem da anotação.");
      const file = new File([blob], `anotacao-manual-${Date.now()}.png`, { type: "image/png" });
      setPendingFiles((current) => [...current, file]);
      setHandwritingOpen(false);
      toast.success("Anotação manuscrita anexada");
    }, "image/png");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const company = freeNotesMode ? null : (selectedCompany || companyInput).trim() || null;
    if (!freeNotesMode && !company) return toast.error("Selecione ou informe uma empresa");
    if (!content.trim() && pendingFiles.length === 0)
      return toast.error("Escreva uma anotação, faça um desenho ou anexe um arquivo");
    setSaving(true);
    const { data: inserted, error } = await supabase.from("company_notes").insert(({
      user_id: user.id,
      company,
      note_date: noteDate,
      content: content.trim(),
    }) as any).select("*").single();
    if (error) {
      setSaving(false);
      return toast.error(error.message);
    }
    if (pendingFiles.length > 0 && inserted) {
      await uploadFilesForNote((inserted as any).id, pendingFiles);
    }
    setSaving(false);
    toast.success("Anotação adicionada");
    setContent("");
    setCompanyInput("");
    setPendingFiles([]);
    if (!freeNotesMode && !selectedCompany && company) setSelectedCompany(company);
    load();
  };

  const uploadFilesForNote = async (noteId: string, files: File[]) => {
    if (!user) return;
    for (const file of files) {
      const safe = file.name.replace(/[^a-zA-Z0-9._-]+/g, "_");
      const path = `${user.id}/${noteId}/${Date.now()}-${safe}`;
      const up = await supabase.storage.from("note-attachments").upload(path, file, {
        contentType: file.type || undefined,
        upsert: false,
      });
      if (up.error) {
        toast.error(`Falha ao enviar ${file.name}: ${up.error.message}`);
        continue;
      }
      const ins = await supabase.from("note_attachments" as any).insert({
        note_id: noteId,
        user_id: user.id,
        file_name: file.name,
        mime_type: file.type || null,
        size_bytes: file.size,
        storage_path: path,
      } as any);
      if (ins.error) toast.error(ins.error.message);
    }
  };

  const addFilesToExistingNote = async (noteId: string, files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingFor(noteId);
    await uploadFilesForNote(noteId, Array.from(files));
    setUploadingFor(null);
    load();
  };

  const openAttachment = async (att: Attachment) => {
    const { data, error } = await supabase.storage
      .from("note-attachments")
      .createSignedUrl(att.storage_path, 60 * 10, isImage(att.mime_type) ? undefined : { download: att.file_name });
    if (error || !data) return toast.error(error?.message || "Não foi possível gerar o link");
    window.open(data.signedUrl, "_blank");
  };

  const removeAttachment = async (att: Attachment) => {
    if (!await confirmDialog(`Remover o anexo "${att.file_name}"?`)) return;
    await supabase.storage.from("note-attachments").remove([att.storage_path]);
    const { error } = await supabase.from("note_attachments" as any).delete().eq("id", att.id);
    if (error) return toast.error(error.message);
    setAttachments((p) => p.filter((a) => a.id !== att.id));
  };

  const remove = async (id: string) => {
    if (!await confirmDialog("Remover esta anotação?")) return;
    const noteAtts = attachments.filter((a) => a.note_id === id);
    if (noteAtts.length > 0) {
      await supabase.storage.from("note-attachments").remove(noteAtts.map((a) => a.storage_path));
    }
    const { error } = await supabase.from("company_notes").delete().eq("id", id);
    if (error) return toast.error(error.message);
    setNotes((p) => p.filter((n) => n.id !== id));
    setAttachments((p) => p.filter((a) => a.note_id !== id));
  };

  const startEdit = (n: Note) => {
    setEditingId(n.id);
    setEditContent(n.content);
    setEditDate(n.note_date);
  };

  const saveEdit = async (id: string) => {
    const { error } = await supabase
      .from("company_notes")
      .update({ content: editContent.trim(), note_date: editDate })
      .eq("id", id);
    if (error) return toast.error(error.message);
    setEditingId(null);
    load();
  };

  const toggleChecklistItem = async (note: Note, lineIndex: number) => {
    const lines = note.content.split("\n");
    const match = lines[lineIndex]?.match(CHECKLIST_ITEM);
    if (!match) return;
    lines[lineIndex] = `${match[1] === "☐" ? "☑" : "☐"} ${match[2]}`;
    const updatedContent = lines.join("\n");
    setNotes((current) => current.map((item) => item.id === note.id ? { ...item, content: updatedContent } : item));
    const { error } = await supabase.from("company_notes").update({ content: updatedContent }).eq("id", note.id);
    if (error) {
      setNotes((current) => current.map((item) => item.id === note.id ? { ...item, content: note.content } : item));
      toast.error(error.message);
    }
  };

  const filteredCompanies = useMemo(() => {
    const f = filter.trim().toLowerCase();
    if (!f) return companies;
    return companies.filter((c) => c.toLowerCase().includes(f));
  }, [companies, filter]);

  const addCompany = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCompanyName.trim();
    if (!name) return toast.error("Informe o nome da empresa");
    if (companies.some((c) => c.toLowerCase() === name.toLowerCase())) {
      const existing = companies.find((c) => c.toLowerCase() === name.toLowerCase())!;
      setSelectedCompany(existing);
      setAddCompanyOpen(false);
      setNewCompanyName("");
      toast.info("Empresa já existente, selecionada na lista");
      return;
    }
    setCompanies((prev) => [...prev, name].sort((a, b) => a.localeCompare(b, "pt-BR")));
    setSelectedCompany(name);
    setAddCompanyOpen(false);
    setNewCompanyName("");
    toast.success("Empresa adicionada. Registre a primeira anotação ao lado.");
  };

  const visibleNotes = useMemo(() => {
    if (freeNotesMode) return notes.filter((n) => n.company === null);
    if (!selectedCompany) return [];
    return notes.filter((n) => n.company === selectedCompany);
  }, [notes, selectedCompany, freeNotesMode]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, Note[]>();
    visibleNotes.forEach((n) => {
      const arr = map.get(n.note_date) ?? [];
      arr.push(n);
      map.set(n.note_date, arr);
    });
    return Array.from(map.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [visibleNotes]);

  return (
    <div className="min-h-screen bg-background">
      <SEO title="Anotações" description="Registre anotações por empresa ou crie notas livres com texto, desenho e fotos." path="/anotacoes" />
      <AppHeader />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        <div className="flex items-center gap-2 mb-6">
          <BackButton to="/" />
        </div>

        {/* Vintage editorial header */}
        <header className="mb-10">
          <div className="flex items-center gap-3 text-[11px] tracking-[0.32em] uppercase text-primary/80 mb-3">
            <span className="h-px w-10 bg-primary/50" />
            <Feather className="h-3.5 w-3.5" />
            <span>Caderno de Campo</span>
          </div>
          <h1 className="font-display text-5xl sm:text-6xl leading-[1.05] tracking-tight">
            Anotações <em className="italic text-primary">por empresa</em>
          </h1>
          <p className="mt-3 text-sm text-muted-foreground max-w-xl">
            Um diário para registrar o que importa de cada cliente — escolha a empresa,
            anote o dia e deixe a memória do atendimento por escrito.
          </p>
          <hr className="vintage-rule mt-6" />
        </header>

        <div className="grid min-w-0 grid-cols-1 gap-8 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)] lg:gap-10">
          {/* Sidebar empresas — directory style */}
          <aside className="min-w-0 space-y-4 lg:sticky lg:top-6 lg:self-start">
            <div className="flex items-center justify-between">
              <span className="text-[11px] tracking-[0.28em] uppercase text-muted-foreground">
                Diretório
              </span>
              <Dialog open={addCompanyOpen} onOpenChange={setAddCompanyOpen}>
                <DialogTrigger asChild>
                  <button
                    type="button"
                    title="Adicionar empresa"
                    className="inline-flex items-center gap-1.5 text-[11px] tracking-[0.18em] uppercase text-primary hover:text-primary/80 transition-colors"
                  >
                    <PlusCircle className="h-3.5 w-3.5" /> Nova
                  </button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Adicionar empresa</DialogTitle>
                  </DialogHeader>
                  <form onSubmit={addCompany} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="note-new-company">Nome da empresa</Label>
                      <Input
                        id="note-new-company"
                        autoFocus
                        value={newCompanyName}
                        onChange={(e) => setNewCompanyName(e.target.value)}
                        placeholder="Ex.: Agropecuária 2 Irmãos"
                      />
                    </div>
                    <DialogFooter>
                      <Button type="button" variant="ghost" onClick={() => setAddCompanyOpen(false)}>
                        Cancelar
                      </Button>
                      <Button type="submit">
                        <Plus className="h-4 w-4" /> Adicionar
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            </div>

            {/* Vintage search */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                aria-label="Buscar empresa"
                placeholder="Buscar empresa…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="pl-9 h-10 bg-transparent border-x-0 border-t-0 border-b border-border rounded-none focus-visible:ring-0 focus-visible:border-primary"
              />
            </div>

            <ul className="max-h-[60vh] min-w-0 overflow-y-auto -mx-2 pr-1">
              <li>
                <button
                  type="button"
                  onClick={() => { setFreeNotesMode(true); setSelectedCompany(""); }}
                  className={`group min-w-0 w-full text-left px-2 py-2.5 flex items-center gap-3 border-b border-border/50 transition-colors ${freeNotesMode ? "text-primary" : "hover:text-foreground text-muted-foreground"}`}
                >
                  <span className={`flex h-8 w-8 items-center justify-center rounded-md shrink-0 ${freeNotesMode ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground group-hover:bg-primary/15 group-hover:text-primary"}`}>
                    <StickyNote className="h-4 w-4" />
                  </span>
                  <span className="flex-1 min-w-0 truncate text-sm font-medium">Anotações livres</span>
                  <span className="shrink-0 text-xs tracking-widest uppercase text-muted-foreground/70">
                    {String(notes.filter((n) => !n.company).length).padStart(2, "0")}
                  </span>
                </button>
              </li>
              {filteredCompanies.length === 0 && (
                <li className="px-2 py-3 text-sm text-muted-foreground italic">
                  Nenhuma empresa ainda.
                </li>
              )}
              {filteredCompanies.map((c) => {
                const count = notes.filter((n) => n.company === c).length;
                const active = !freeNotesMode && selectedCompany === c;
                return (
                  <li key={c}>
                    <button
                      onClick={() => { setFreeNotesMode(false); setSelectedCompany(c); }}
                      className={`group min-w-0 w-full text-left px-2 py-2.5 flex items-center gap-3 border-b border-border/50 transition-colors ${
                        active ? "text-primary" : "hover:text-foreground text-muted-foreground"
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 items-center justify-center rounded-md text-xs font-semibold tracking-wider shrink-0 transition-colors ${
                          active
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-muted-foreground group-hover:bg-primary/15 group-hover:text-primary"
                        }`}
                      >
                        {initials(c) || <Building2 className="h-3.5 w-3.5" />}
                      </span>
                      <span className="flex-1 min-w-0 truncate text-sm font-medium">{c}</span>
                      <span
                        className={`shrink-0 text-xs tracking-widest uppercase ${
                          active ? "text-primary" : "text-muted-foreground/70"
                        }`}
                      >
                        {String(count).padStart(2, "0")}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>

          {/* Painel principal */}
          <section className="space-y-10 min-w-0">
            {/* Compositor */}
            <div
              className={`composer-card ${composerVariant === 1 ? "composer-card--alt" : ""} paper-surface rounded-2xl border border-border/70 p-6 sm:p-7 relative overflow-hidden`}
            >
              <span className="composer-sheen" aria-hidden="true" />
              <div className="relative flex flex-wrap items-center justify-between gap-3 mb-5">
                <div className="flex items-center gap-2 text-[11px] tracking-[0.28em] uppercase text-primary/80">
                  <Feather className="h-3.5 w-3.5 feather-float" />
                  <span className="relative">
                    Nova entrada
                    <span className="ink-underline absolute -bottom-1 left-0 right-0" aria-hidden="true" />
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant={freeNotesMode ? "default" : "outline"}
                  className="gap-1.5 rounded-full text-xs"
                  onClick={() => {
                    const nextMode = !freeNotesMode;
                    setFreeNotesMode(nextMode);
                    if (nextMode) setSelectedCompany("");
                  }}
                >
                  <StickyNote className="h-3.5 w-3.5" />
                  {freeNotesMode ? "Anotação livre selecionada" : "Criar anotação livre"}
                </Button>
              </div>

              <form onSubmit={submit} className="relative space-y-5">
                <div className={`grid min-w-0 grid-cols-1 gap-4 ${freeNotesMode ? "sm:grid-cols-1" : "sm:grid-cols-[minmax(0,1fr)_180px]"}`}>
                  {!freeNotesMode && <div className="min-w-0 space-y-1.5">
                    <Label
                      htmlFor={companies.length > 0 ? "note-company-select" : "note-company-input"}
                      className="text-[11px] tracking-[0.22em] uppercase text-muted-foreground"
                    >
                      Empresa
                    </Label>
                    {companies.length > 0 && (
                      <select
                        id="note-company-select"
                        value={selectedCompany}
                        onChange={(e) => {
                          setSelectedCompany(e.target.value);
                          setCompanyInput("");
                        }}
                        className="flex h-10 w-full min-w-0 max-w-full bg-transparent border-x-0 border-t-0 border-b border-border rounded-none px-0 text-base font-display focus-visible:outline-none focus-visible:border-primary"
                      >
                        <option value="">— Nova empresa —</option>
                        {companies.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    )}
                    {!selectedCompany && (
                      <Input
                        id="note-company-input"
                        aria-label="Nome da nova empresa"
                        placeholder="Nome da empresa"
                        value={companyInput}
                        onChange={(e) => setCompanyInput(e.target.value)}
                        className="mt-2 bg-transparent border-x-0 border-t-0 border-b rounded-none px-0 focus-visible:ring-0 focus-visible:border-primary"
                      />
                    )}
                  </div>}
                  <div className="space-y-1.5">
                    <Label htmlFor="note-date" className="text-[11px] tracking-[0.22em] uppercase text-muted-foreground">
                      Dia
                    </Label>
                    <Input
                      id="note-date"
                      type="date"
                      value={noteDate}
                      onChange={(e) => setNoteDate(e.target.value)}
                      className="bg-transparent border-x-0 border-t-0 border-b rounded-none px-0 focus-visible:ring-0 focus-visible:border-primary font-display text-base"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="note-content" className="text-[11px] tracking-[0.22em] uppercase text-muted-foreground">
                      Anotação
                    </Label>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1.5 rounded-full text-xs"
                        onClick={() => appendChecklistItem(content, setContent, contentTextareaRef)}
                      >
                        <ListChecks className="h-3.5 w-3.5" /> Checklist
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1.5 rounded-full text-xs"
                        onClick={() => setHandwritingOpen(true)}
                      >
                        <PenLine className="h-3.5 w-3.5" /> Escrever à mão
                      </Button>
                    </div>
                  </div>
                  <Textarea
                    id="note-content"
                    ref={contentTextareaRef}
                    rows={9}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder={freeNotesMode
                      ? "Escreva livremente suas ideias, lembretes e rascunhos…"
                      : "Escreva aqui o que precisa registrar sobre esta empresa neste dia…"}
                    className="min-h-[240px] resize-y bg-background/40 border-border/70 rounded-lg text-base leading-7 focus-visible:border-primary sm:min-h-[280px]"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 flex-wrap">
                    <label className="inline-flex items-center gap-1.5 text-[11px] tracking-[0.22em] uppercase text-primary hover:text-primary/80 cursor-pointer transition-colors">
                      <Paperclip className="h-3.5 w-3.5" /> Anexar arquivo
                      <input
                        type="file"
                        multiple
                        aria-label="Adicionar anexos à nova anotação"
                        className="sr-only"
                        onChange={(e) => {
                          const files = e.target.files ? Array.from(e.target.files) : [];
                          setPendingFiles((p) => [...p, ...files]);
                          e.currentTarget.value = "";
                        }}
                      />
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] tracking-[0.22em] uppercase text-primary hover:text-primary/80 cursor-pointer transition-colors">
                      <Camera className="h-3.5 w-3.5" /> Foto
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        multiple
                        aria-label="Adicionar fotos à anotação"
                        className="sr-only"
                        onChange={(e) => {
                          const files = e.target.files ? Array.from(e.target.files) : [];
                          setPendingFiles((p) => [...p, ...files]);
                          e.currentTarget.value = "";
                        }}
                      />
                    </label>
                    <span className="text-[11px] italic text-muted-foreground">
                      {content.length} caracteres
                    </span>
                  </div>
                  <Button type="submit" disabled={saving} className="rounded-full px-5">
                    <Feather className="h-4 w-4" />
                    {saving ? "Salvando…" : "Registrar"}
                  </Button>
                </div>
                {pendingFiles.length > 0 && (
                  <ul className="flex flex-wrap gap-2 pt-1">
                    {pendingFiles.map((f, i) => (
                      <li
                        key={`${f.name}-${i}`}
                        className="inline-flex items-center gap-2 text-xs bg-muted/60 border border-border/60 rounded-full pl-3 pr-1 py-1"
                      >
                        {f.type.startsWith("image/") ? (
                          <ImageIcon className="h-3.5 w-3.5 text-primary" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 text-primary" />
                        )}
                        <span className="max-w-[180px] truncate">{f.name}</span>
                        <span className="text-muted-foreground">{formatBytes(f.size)}</span>
                        <button
                          type="button"
                          onClick={() => setPendingFiles((p) => p.filter((_, idx) => idx !== i))}
                          className="h-5 w-5 inline-flex items-center justify-center rounded-full hover:bg-destructive/10 text-muted-foreground hover:text-destructive"
                          aria-label={`Remover anexo pendente ${f.name}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </form>
            </div>

            <Dialog open={handwritingOpen} onOpenChange={setHandwritingOpen}>
              <DialogContent className="max-w-3xl">
                <DialogHeader>
                  <DialogTitle>Escreva ou desenhe à mão</DialogTitle>
                </DialogHeader>
                <p className="text-sm text-muted-foreground">
                  Use o mouse, caneta digital ou o dedo na tela. O desenho será salvo como imagem anexada à anotação.
                </p>
                <canvas
                  ref={handwritingCanvasRef}
                  width={1200}
                  height={440}
                  aria-label="Área para escrever ou desenhar à mão"
                  className="w-full touch-none rounded-xl border border-border bg-white shadow-inner"
                  style={{ aspectRatio: "30 / 11" }}
                  onPointerDown={beginHandwriting}
                  onPointerMove={drawHandwriting}
                  onPointerUp={finishHandwriting}
                  onPointerCancel={finishHandwriting}
                  onLostPointerCapture={finishHandwriting}
                />
                <div className="flex flex-wrap justify-between gap-2">
                  <Button type="button" variant="outline" onClick={clearHandwriting}>
                    <Eraser className="h-4 w-4" /> Limpar
                  </Button>
                  <div className="flex gap-2">
                    <Button type="button" variant="ghost" onClick={() => setHandwritingOpen(false)}>Cancelar</Button>
                    <Button type="button" onClick={addHandwritingToNote}>
                      <Save className="h-4 w-4" /> Anexar desenho
                    </Button>
                  </div>
                </div>
              </DialogContent>
            </Dialog>

            {/* Lista */}
            {!selectedCompany && !freeNotesMode ? (
              <div className="text-center py-16 px-6 border border-dashed border-border/60 rounded-2xl">
                <CalendarDays className="h-7 w-7 text-primary/60 mx-auto mb-3" />
                <p className="font-display text-2xl">Escolha uma empresa ou crie uma anotação livre</p>
                <p className="text-sm text-muted-foreground mt-1">
                  As anotações ficam organizadas por data; as livres não precisam estar ligadas a um cliente.
                </p>
              </div>
            ) : loading ? (
              <div className="text-sm italic text-muted-foreground">Carregando…</div>
            ) : groupedByDate.length === 0 ? (
              <div className="text-center py-16 px-6 border border-dashed border-border/60 rounded-2xl">
                <p className="font-display text-2xl">{freeNotesMode ? "Nenhuma anotação livre ainda" : "Nada anotado ainda"}</p>
                <p className="text-sm text-muted-foreground mt-1">
                  {freeNotesMode
                    ? "Escreva um rascunho, faça uma anotação à mão ou anexe fotos sem vincular a um cliente."
                    : <>Comece registrando a primeira observação sobre <strong className="text-foreground not-italic">{selectedCompany}</strong>.</>}
                </p>
              </div>
            ) : (
              <div className="space-y-10">
                <div className="flex min-w-0 items-baseline justify-between gap-3">
                  <h2 className="min-w-0 flex-1 break-words font-display text-2xl leading-tight sm:text-3xl">
                    {freeNotesMode ? "Anotações livres" : selectedCompany}
                  </h2>
                  <span className="shrink-0 text-[11px] tracking-[0.22em] uppercase text-muted-foreground">
                    {visibleNotes.length} {visibleNotes.length === 1 ? "entrada" : "entradas"}
                  </span>
                </div>

                {groupedByDate.map(([date, items]) => {
                  const dt = parseLocalDate(date);
                  return (
                    <div key={date} className="relative">
                      <div className="flex items-center gap-4 mb-4">
                        <span className="date-stamp">
                          <span className="day">{String(dt.getDate()).padStart(2, "0")}</span>
                          <span className="mon">{MONTHS_PT[dt.getMonth()]}</span>
                        </span>
                        <div className="min-w-0">
                          <div className="font-display text-xl leading-tight capitalize">
                            {formatDateLong(date).split(",")[0]}
                          </div>
                          <div className="text-[11px] tracking-[0.22em] uppercase text-muted-foreground">
                            {formatDateLong(date).split(", ")[1]}
                          </div>
                        </div>
                        <hr className="vintage-rule flex-1 ml-2" />
                      </div>

                      <div className="pl-[72px] space-y-3">
                        {items.map((n) => (
                          <article
                            key={n.id}
                            className="group relative rounded-xl border border-border/60 bg-card/60 hover:border-primary/40 hover:bg-card transition-colors"
                          >
                            <span className="absolute left-0 top-4 bottom-4 w-[3px] rounded-r bg-primary/0 group-hover:bg-primary/70 transition-colors" />
                            <div className="p-4 sm:p-5">
                              {editingId === n.id ? (
                                <div className="space-y-3">
                                  <Input
                                    type="date"
                                    aria-label="Data da anotação"
                                    value={editDate}
                                    onChange={(e) => setEditDate(e.target.value)}
                                  />
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="text-xs text-muted-foreground">Edite o texto ou inclua tarefas marcáveis.</span>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      className="h-8 gap-1.5 rounded-full text-xs"
                                      onClick={() => appendChecklistItem(editContent, setEditContent, editTextareaRef)}
                                    >
                                      <ListChecks className="h-3.5 w-3.5" /> Adicionar item de checklist
                                    </Button>
                                  </div>
                                  <Textarea
                                    ref={editTextareaRef}
                                    rows={9}
                                    className="min-h-[240px] resize-y text-base leading-7 sm:min-h-[280px]"
                                    aria-label="Texto da anotação"
                                    value={editContent}
                                    onChange={(e) => setEditContent(e.target.value)}
                                  />
                                  <div className="flex justify-end gap-2">
                                    <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                                      <X className="h-4 w-4" /> Cancelar
                                    </Button>
                                    <Button size="sm" onClick={() => saveEdit(n.id)}>
                                      <Save className="h-4 w-4" /> Salvar
                                    </Button>
                                  </div>
                                </div>
                              ) : (
                                <div className="flex items-start gap-3">
                                  <div className="flex-1 min-w-0">
                                    <div className="space-y-1 text-[15px] leading-relaxed text-foreground/95">
                                      {n.content.split("\n").map((line, lineIndex) => {
                                        const checklistItem = line.match(CHECKLIST_ITEM);
                                        if (!checklistItem) {
                                          return <p key={`${n.id}-line-${lineIndex}`} className="min-h-[1.5em] whitespace-pre-wrap">{line || " "}</p>;
                                        }
                                        const checked = checklistItem[1] === "☑";
                                        return (
                                          <button
                                            key={`${n.id}-check-${lineIndex}`}
                                            type="button"
                                            onClick={() => toggleChecklistItem(n, lineIndex)}
                                            disabled={user?.id !== n.user_id}
                                            aria-label={`${checked ? "Desmarcar" : "Concluir"} tarefa: ${checklistItem[2] || "sem descrição"}`}
                                            className="flex w-full items-start gap-2 rounded-md py-1 text-left enabled:hover:bg-muted/50 disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                          >
                                            <span className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border ${checked ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/50 bg-background"}`}>
                                              {checked ? "✓" : null}
                                            </span>
                                            <span className={checked ? "text-muted-foreground line-through" : ""}>
                                              {checklistItem[2] || "Nova tarefa — edite para adicionar uma descrição"}
                                            </span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                    {(() => {
                                      const noteAtts = attachments.filter((a) => a.note_id === n.id);
                                      if (noteAtts.length === 0) return null;
                                      return (
                                        <ul className="mt-3 flex flex-wrap gap-2">
                                          {noteAtts.map((a) => (
                                            <li
                                              key={a.id}
                                              className="group/att inline-flex items-center gap-2 text-xs bg-background/60 border border-border/60 rounded-lg pl-2 pr-1 py-1 hover:border-primary/50 transition-colors"
                                            >
                                              <button
                                                type="button"
                                                onClick={() => openAttachment(a)}
                                                className="inline-flex items-center gap-2 min-w-0"
                                              >
                                                {isImage(a.mime_type) ? (
                                                  <ImageIcon className="h-3.5 w-3.5 text-primary shrink-0" />
                                                ) : (
                                                  <FileText className="h-3.5 w-3.5 text-primary shrink-0" />
                                                )}
                                                <span className="max-w-[200px] truncate underline-offset-2 group-hover/att:underline">
                                                  {a.file_name}
                                                </span>
                                                {a.size_bytes ? (
                                                  <span className="text-muted-foreground">{formatBytes(a.size_bytes)}</span>
                                                ) : null}
                                                <Download className="h-3 w-3 text-muted-foreground" />
                                              </button>
                                              {user?.id === a.user_id && (
                                                <button
                                                  type="button"
                                                  onClick={() => removeAttachment(a)}
                                                  className="h-5 w-5 inline-flex items-center justify-center rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                                  aria-label={`Remover anexo ${a.file_name}`}
                                                >
                                                  <X className="h-3 w-3" />
                                                </button>
                                              )}
                                            </li>
                                          ))}
                                        </ul>
                                      );
                                    })()}
                                    <p className="mt-3 text-[11px] tracking-[0.22em] uppercase text-muted-foreground/80">
                                      Registrado às {formatTime(n.created_at)}
                                    </p>
                                  </div>
                                  {user?.id === n.user_id && (
                                    <div className="flex gap-1 shrink-0">
                                      <label
                                        className="h-8 w-8 inline-flex items-center justify-center rounded-md hover:bg-muted cursor-pointer text-muted-foreground hover:text-foreground"
                                        title="Anexar arquivo"
                                      >
                                        {uploadingFor === n.id ? (
                                          <Loader2 className="h-4 w-4 animate-spin" />
                                        ) : (
                                          <Paperclip className="h-4 w-4" />
                                        )}
                                        <input
                                          type="file"
                                          multiple
                                          aria-label={`Adicionar anexo à anotação ${n.company ? `de ${n.company}` : "livre"}`}
                                          className="sr-only"
                                          onChange={(e) => addFilesToExistingNote(n.id, e.target.files)}
                                        />
                                      </label>
                                      <Button
                                        size="icon"
                                        variant="ghost"
                                        className="h-8 w-8"
                                        onClick={() => startEdit(n)}
                                        aria-label={`Editar anotação ${n.company ? `de ${n.company}` : "livre"}, ${formatDateLong(n.note_date)}`}
                                      >
                                        <Pencil className="h-4 w-4" />
                                      </Button>
                                      <Button
                                        size="icon"
                                        variant="ghost"
                                        className="h-8 w-8 text-destructive"
                                        onClick={() => remove(n.id)}
                                        aria-label={`Remover anotação ${n.company ? `de ${n.company}` : "livre"}, ${formatDateLong(n.note_date)}`}
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </Button>
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </article>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
};

export default Notes;