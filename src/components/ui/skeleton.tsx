import { cn } from "@/lib/utils";

/* Bloco de carregamento (skeleton): mostra a forma do conteúdo enquanto os
   dados não chegam, em vez de spinner solto ou contadores zerados. */
const Skeleton = ({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) => (
  <div aria-hidden="true" className={cn("animate-pulse rounded-md bg-muted", className)} {...props} />
);

export { Skeleton };
