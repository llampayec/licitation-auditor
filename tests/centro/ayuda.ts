import type { DB } from '@/lib/db';
import { paso, postulacionDe as pd } from '@/core/postulaciones/db/repo';
export const pasoDe = (db: DB, post: string, n: number) => paso(db, post, n);
export const postulacionDe = (db: DB, proceso: string) => pd(db, proceso);
