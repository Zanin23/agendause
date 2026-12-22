/* Máscaras de digitação para CNPJ e telefone brasileiro.
   Formatam enquanto a pessoa digita, sem mudar o que é salvo além da
   pontuação padrão (o banco já guardava texto livre). */

export const onlyDigits = (value: string) => (value || "").replace(/\D/g, "");

/** 00.000.000/0000-00, progressivo conforme digita. */
export function formatCnpj(value: string): string {
  const d = onlyDigits(value).slice(0, 14);
  const parts = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 8), d.slice(8, 12), d.slice(12, 14)];
  let out = parts[0];
  if (parts[1]) out += `.${parts[1]}`;
  if (parts[2]) out += `.${parts[2]}`;
  if (parts[3]) out += `/${parts[3]}`;
  if (parts[4]) out += `-${parts[4]}`;
  return out;
}

/** CNPJ completo e com dígitos verificadores válidos. Vazio não é erro aqui. */
export function isValidCnpj(value: string): boolean {
  const d = onlyDigits(value);
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const check = (len: number) => {
    let sum = 0;
    let weight = len - 7;
    for (let i = 0; i < len; i += 1) {
      sum += Number(d[i]) * weight;
      weight = weight === 2 ? 9 : weight - 1;
    }
    const rest = sum % 11;
    return (rest < 2 ? 0 : 11 - rest) === Number(d[len]);
  };
  return check(12) && check(13);
}

/** (00) 00000-0000 ou (00) 0000-0000, progressivo conforme digita. */
export function formatPhone(value: string): string {
  const d = onlyDigits(value).slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : "";
  const ddd = d.slice(0, 2);
  const rest = d.slice(2);
  if (rest.length <= 4) return `(${ddd}) ${rest}`;
  const cut = rest.length > 8 ? 5 : 4;
  return `(${ddd}) ${rest.slice(0, cut)}-${rest.slice(cut)}`;
}

/** Telefone completo: DDD + 8 ou 9 dígitos. Vazio não é erro aqui. */
export const isCompletePhone = (value: string) => {
  const len = onlyDigits(value).length;
  return len === 10 || len === 11;
};
