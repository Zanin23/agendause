// Links compartilhados com clientes precisam apontar para o domínio público
// de produção (Vercel). Ambientes de preview/localhost nunca devem ser usados
// em links de aceite/termo enviados a terceiros.
const PUBLIC_ORIGIN = "https://agendause.vercel.app";

export const publicOrigin = () => {
  const host = typeof window !== "undefined" ? window.location.hostname : "";
  const isInternal =
    host.includes("id-preview") ||
    host.includes("lovableproject.com") ||
    host === "localhost" ||
    host === "127.0.0.1";
  return isInternal ? PUBLIC_ORIGIN : window.location.origin;
};

export const publicUrl = (path: string) => `${publicOrigin()}${path}`;
