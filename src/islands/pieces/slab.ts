/** Divide um buffer de tamanho fixo em trechos seguidos, um por peça. */
export class Slab {
  /** Trechos em uso, em ordem. */
  private readonly used: { readonly start: number; readonly size: number }[] = [];

  constructor(readonly capacity: number) {}

  /** Começo de um trecho livre de `size` lugares, ou `null` se nenhum for grande o bastante. */
  take(size: number): number | null {
    let start = 0;
    for (let i = 0; i <= this.used.length; i++) {
      const end = this.used[i]?.start ?? this.capacity;
      if (end - start >= size) {
        this.used.splice(i, 0, { start, size });
        return start;
      }
      if (i < this.used.length) start = end + this.used[i].size;
    }
    return null;
  }

  free(start: number): void {
    this.used.splice(this.used.findIndex((part) => part.start === start), 1);
  }

  get held(): number {
    return this.used.reduce((sum, { size }) => sum + size, 0);
  }
}
