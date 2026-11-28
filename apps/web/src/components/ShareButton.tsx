'use client';
import { Send } from 'lucide-react';
import { Button, useToast } from 'ultima-ds';

export function ShareButton({ path, label = 'Share' }: { path: string; label?: string }) {
  const { toast } = useToast();
  return (
    <Button variant="ghost" size="sm" leadingIcon={<Send size={16} />} onClick={async () => {
      const url = new URL(path, location.origin).toString();
      if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ url }); return; } catch { /* 취소 */ } }
      await navigator.clipboard.writeText(url);
      toast({ title: 'Link copied', tone: 'success' });
    }}>{label}</Button>
  );
}
