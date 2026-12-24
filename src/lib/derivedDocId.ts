import { createHash } from "node:crypto";

/**
 * $id determinístico para documentos cuya identidad es una COMBINACIÓN de
 * campos (usuario + fecha, usuario + número de lista).
 *
 * Por qué un hash y no `${userId}_${fecha}`: Appwrite acepta hasta 36
 * caracteres y el user_id YA ocupa 36. Concatenar da 38 o más, y había dos
 * maneras de romperse. Pasaron las dos:
 *   - cortar a 36 (analyzer): la fecha quedaba afuera y TODOS los días del
 *     usuario caían en el mismo documento. Cada carga pisaba la anterior.
 *   - no cortar (list-names): Appwrite rechazaba con 400 y renombrar una
 *     lista no funcionó nunca desde la migración.
 *
 * 32 hex de sha256 son 128 bits: entra siempre, son caracteres válidos para
 * Appwrite, y una colisión es irrelevante en la práctica.
 */
export const derivedDocId = (...parts: (string | number)[]): string =>
  createHash("sha256").update(parts.map(String).join("\u0000")).digest("hex").slice(0, 32);
