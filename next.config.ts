import type { NextConfig } from 'next';

const config: NextConfig = {
  serverExternalPackages: ['better-sqlite3', 'mammoth', 'exceljs', 'pdfjs-dist', 'tesseract.js', '@napi-rs/canvas', 'mupdf'],
};

export default config;
