import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'WhatsApp AI Agent', description: 'Panel del agente de IA para WhatsApp' };

// Aplica el tema antes de pintar para evitar parpadeo.
const themeScript = `try{const t=localStorage.getItem('waa.theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
