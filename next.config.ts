import type { NextConfig } from 'next';

const config: NextConfig = {
  serverExternalPackages: ['better-sqlite3', 'mammoth', 'exceljs', 'pdfjs-dist', 'tesseract.js', '@napi-rs/canvas', 'mupdf'],
  /**
   * Pantallas retiradas el 2026-12-06. Un correo viejo o un marcador del navegador no debe terminar
   * en «no encontrada»: lleva a donde vive hoy lo mismo.
   */
  async redirects() {
    return [
      { source: '/postulaciones', destination: '/convocatorias?e=go', permanent: false },
      // El correo diario anterior enlazaba la bandeja «Por revisar» así; va antes que la regla general.
      {
        source: '/cartera/procesos',
        has: [{ type: 'query', key: 'decision', value: 'POR_REVISAR' }],
        destination: '/convocatorias?e=porevaluar',
        permanent: false,
      },
      { source: '/cartera/procesos', destination: '/convocatorias', permanent: false },
      { source: '/cartera/plazos', destination: '/', permanent: false },
      { source: '/cartera/migracion', destination: '/convocatorias', permanent: false },
      // La única fila que existía era «decidir»: lo que hoy está en REVISAR.
      { source: '/fila/:que', destination: '/convocatorias?e=revisar', permanent: false },
    ];
  },
};

export default config;
