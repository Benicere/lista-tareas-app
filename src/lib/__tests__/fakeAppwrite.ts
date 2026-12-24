/**
 * Appwrite falso en memoria para los tests.
 *
 * Simula lo único que importa para las carreras: las escrituras NO son
 * atómicas. Cada create/update/delete tarda un tick, así que un lector
 * concurrente puede ver el estado a medias — exactamente el problema que el
 * versionado de syncVersion.ts existe para detectar.
 */

export interface FakeDoc {
  $id: string;
  [key: string]: unknown;
}

export class FakeAppwrite {
  private store = new Map<string, Map<string, FakeDoc>>();

  /** Latencia por operación de escritura, en ms. Abre la ventana a propósito. */
  writeLatency = 0;

  /** Cuenta de operaciones, para verificar que el diff sync escriba de menos. */
  ops = { create: 0, update: 0, delete: 0, read: 0 };

  private col(id: string): Map<string, FakeDoc> {
    let c = this.store.get(id);
    if (!c) {
      c = new Map();
      this.store.set(id, c);
    }
    return c;
  }

  private async tick() {
    if (this.writeLatency > 0) {
      await new Promise((r) => setTimeout(r, this.writeLatency));
    } else {
      await Promise.resolve();
    }
  }

  async listAll(collectionId: string, filter?: (d: FakeDoc) => boolean): Promise<FakeDoc[]> {
    this.ops.read++;
    const all = Array.from(this.col(collectionId).values()).map((d) => ({ ...d }));
    return filter ? all.filter(filter) : all;
  }

  async find(collectionId: string, docId: string): Promise<FakeDoc | null> {
    this.ops.read++;
    const d = this.col(collectionId).get(docId);
    return d ? { ...d } : null;
  }

  async create(collectionId: string, docId: string, data: Record<string, unknown>): Promise<FakeDoc> {
    await this.tick();
    const c = this.col(collectionId);
    if (c.has(docId)) {
      const err = new Error("Document already exists") as Error & { status: number };
      err.status = 409;
      throw err;
    }
    this.ops.create++;
    const doc = { $id: docId, ...data };
    c.set(docId, doc);
    return { ...doc };
  }

  async update(collectionId: string, docId: string, data: Record<string, unknown>): Promise<FakeDoc> {
    await this.tick();
    const c = this.col(collectionId);
    const prev = c.get(docId);
    if (!prev) {
      const err = new Error("Document not found") as Error & { status: number };
      err.status = 404;
      throw err;
    }
    this.ops.update++;
    const doc = { ...prev, ...data };
    c.set(docId, doc);
    return { ...doc };
  }

  async upsert(collectionId: string, docId: string, data: Record<string, unknown>): Promise<FakeDoc> {
    const c = this.col(collectionId);
    return c.has(docId)
      ? this.update(collectionId, docId, data)
      : this.create(collectionId, docId, data);
  }

  async remove(collectionId: string, docId: string): Promise<void> {
    await this.tick();
    this.ops.delete++;
    this.col(collectionId).delete(docId);
  }

  async removeIfExists(collectionId: string, docId: string): Promise<void> {
    if (this.col(collectionId).has(docId)) await this.remove(collectionId, docId);
  }

  /** Helpers de test (sincrónicos, no cuentan como ops). */
  seed(collectionId: string, docs: FakeDoc[]) {
    const c = this.col(collectionId);
    for (const d of docs) c.set(d.$id, { ...d });
  }

  count(collectionId: string): number {
    return this.col(collectionId).size;
  }

  peek(collectionId: string): FakeDoc[] {
    return Array.from(this.col(collectionId).values()).map((d) => ({ ...d }));
  }

  resetOps() {
    this.ops = { create: 0, update: 0, delete: 0, read: 0 };
  }
}
