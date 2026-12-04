import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";

export default function StandaloneTermPublic() {
  const { token } = useParams(); const [term, setTerm] = useState<any>(null); const [name, setName] = useState(""); const [busy, setBusy] = useState(false);
  const load = async () => { const { data, error } = await supabase.rpc("get_standalone_term", { _token: token }); if (error) toast.error(error.message); setTerm(data); };
  useEffect(() => { void load(); }, [token]);
  const accept = async () => { if (!name.trim()) return toast.error("Informe seu nome para confirmar o aceite."); setBusy(true); const { error } = await supabase.rpc("accept_standalone_term", { _token: token, _name: name.trim() }); setBusy(false); if (error) return toast.error(error.message); toast.success("Aceite registrado"); void load(); };
  if (!term) return <div className="grid min-h-screen place-items-center p-6 text-muted-foreground">Carregando termo…</div>;
  return <main className="mx-auto min-h-screen max-w-3xl space-y-5 bg-background px-4 py-8 sm:px-8"><SEO title={`${term.title} — Use Sistemas`} description="Termo para aceite do cliente" path={`/termo-avulso/${token}`} /><header className="border-b pb-4"><p className="text-sm font-semibold text-primary">Use Sistemas · Termo para aceite</p><h1 className="mt-2 text-2xl font-bold">{term.title}</h1><p className="text-muted-foreground">Cliente: {term.client_name}</p></header><Card><CardContent className="whitespace-pre-wrap p-5 leading-7">{term.content}</CardContent></Card>{term.accepted_at ? <p className="rounded-md bg-muted p-4 text-sm">Aceito por <strong>{term.accepted_name}</strong> em {new Date(term.accepted_at).toLocaleString("pt-BR")}.</p> : <Card><CardContent className="space-y-3 p-5"><p className="text-sm">Ao confirmar, declaro que li e aceito integralmente o conteúdo deste termo.</p><Input value={name} onChange={e => setName(e.target.value)} placeholder="Seu nome completo" aria-label="Seu nome completo"/><Button disabled={busy} onClick={accept}>{busy ? "Registrando…" : "Li e aceito este termo"}</Button></CardContent></Card>}</main>;
}
