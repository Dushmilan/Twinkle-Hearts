export const WHATSAPP_NUMBER =
  import.meta.env.VITE_WHATSAPP_NUMBER || '947XXXXXXXX';

export function buildWhatsAppLink(message?: string): string {
  const base = `https://wa.me/${WHATSAPP_NUMBER}`;
  if (!message) return base;
  return `${base}?text=${encodeURIComponent(message)}`;
}
