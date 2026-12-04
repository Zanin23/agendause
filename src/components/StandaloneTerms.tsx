import { useEffect, useState } from "react";
import { Copy, Plus, Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { publicUrl } from "@/lib/publicUrl";

type Term = { id: string; title: string; client_name: string; content: string; token: string; accepted_at: string | null; accepted_name: string | null };
export default function StandaloneTerms() {
  const [terms, setTerms] = useState<Term[]>([]);
  const [title, setTitle] = useState("");
  const [client, setClient] = useState("");
  const [content, setContent] = useState("");
  const [busy, setBusy] = useState(false);
  const load = async () => { const { data, error } = await supabase.from("standalone_terms").select("*").order("created_at", { ascending: false }); if (error) toast.error(error.message); else setTerms((data || []) as Term[]); };
  useEffect(() => { void load(); }, []);
  const create = async () => {
    if (!title.trim() || !client.trim() || !content.trim()) return toast.error("Preencha o título, cliente e conteúdo do termo.");
    setBusy(true);
    const { error } = await supabase.from("standalone_terms").insert({ title: title.trim(), client_name: client.trim(), content: content.trim() });
    setBusy(false);
    if (error) return toast.error(error.message);
    setTitle(""); setClient(""); setContent(""); toast.success("Termo avulso criado"); void load();
  };
  const copy = async (token: string) => { await navigator.clipboard.writeText(publicUrl(`/termo-avulso/${token}`)); toast.success("Link de aceite copiado"); };
  return <div className="space-y-5">
    <Card><CardContent className="space-y-4 p-5">
      <div><h2 className="font-semibold">Criar termo avulso</h2><p className="text-sm text-muted-foreground">Informe manualmente o conteúdo que o cliente deverá aceitar.</p></div>
      <Input value={title} onChange={e => setTitle(e.target.value)} placeholder="Título do termo (ex.: Responsabilidade de acesso ao banco de dados)" aria-label="Título do termo" />
      <Input value={client} onChange={e => setClient(e.target.value)} placeholder="Nome do cliente" aria-label="Nome do cliente" />
      <textarea className="min-h-40 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={content} onChange={e => setContent(e.target.value)} placeholder="Escreva o conteúdo do termo. O cliente declara que leu e aceita integralmente estas condições." aria-label="Conteúdo do termo" />
      <Button onClick={create} disabled={busy}><Plus className="mr-2 h-4 w-4"/>Criar termo</Button>
    </CardContent></Card>
    <div className="space-y-3"><h2 className="font-semibold">Termos emitidos</h2>{terms.length === 0 && <p className="text-sm text-muted-foreground">Nenhum termo avulso criado.</p>}
      {terms.map(term => <Card key={term.id}><CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-medium">{term.title}</p><p className="text-sm text-muted-foreground">{term.client_name} · {term.accepted_at ? `Aceito por ${term.accepted_name}` : "Aguardando aceite"}</p></div><Button variant="outline" onClick={() => copy(term.token)}><Copy className="mr-2 h-4 w-4"/><Send className="mr-2 h-4 w-4"/>Copiar link de aceite</Button></CardContent></Card>)}
    </div>
  </div>;
}
