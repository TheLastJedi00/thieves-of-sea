import { DataArrayTexture, DataTexture, NearestFilter, RedIntegerFormat, ShortType, UnsignedByteType } from 'three';
import type { Sheet } from '../world/sheet';
import { FORMS, type SheetStore } from './loader';

/** Largura das texturas das formas distantes: elas ficam em fila, linha após linha. */
export const FORMS_WIDTH = 256;

const [SHEETS, ...DISTANT] = FORMS;
const heightsIn = (nodes: number): number => nodes ** 2;
const soilsIn = (nodes: number): number => ((nodes + 1) / 2) ** 2;

/** Primeiro valor de uma forma distante, na fila das alturas ou na dos solos. */
function startOf(size: number, slot: number, valuesIn: (nodes: number) => number): number {
  const before = DISTANT.slice(0, size - 1).reduce((sum, { nodes, slots }) => sum + slots * valuesIn(nodes), 0);
  return before + slot * valuesIn(DISTANT[size - 1].nodes);
}
const rowsFor = (valuesIn: (nodes: number) => number): number => Math.ceil(DISTANT.reduce((sum, { nodes, slots }) => sum + slots * valuesIn(nodes), 0) / FORMS_WIDTH);

/** Números inteiros, lidos nó a nó com `texelFetch`. */
function integers<T extends DataArrayTexture | DataTexture>(texture: T, type: typeof ShortType | typeof UnsignedByteType): T {
  texture.format = RedIntegerFormat;
  texture.type = type;
  texture.minFilter = texture.magFilter = NearestFilter;
  texture.generateMipmaps = false;
  // Os lados são ímpares.
  texture.unpackAlignment = type === ShortType ? 2 : 1;
  texture.needsUpdate = true;
  return texture;
}

/** Alturas e solos das ilhas na placa de vídeo, em lugares fixos: uma camada por folha e uma fila para as formas distantes. */
export class SheetTextures implements SheetStore {
  private readonly sheetHeights = new Int16Array(SHEETS.slots * heightsIn(SHEETS.nodes));
  private readonly sheetSoils = new Uint8Array(SHEETS.slots * soilsIn(SHEETS.nodes));
  private readonly formHeights = new Int16Array(rowsFor(heightsIn) * FORMS_WIDTH);
  private readonly formSoils = new Uint8Array(rowsFor(soilsIn) * FORMS_WIDTH);

  readonly uniforms = {
    terrainSheets: { value: integers(new DataArrayTexture(this.sheetHeights, SHEETS.nodes, SHEETS.nodes, SHEETS.slots), ShortType) },
    terrainSheetSoils: { value: integers(new DataArrayTexture(this.sheetSoils, (SHEETS.nodes + 1) / 2, (SHEETS.nodes + 1) / 2, SHEETS.slots), UnsignedByteType) },
    terrainForms: { value: integers(new DataTexture(this.formHeights, FORMS_WIDTH, rowsFor(heightsIn)), ShortType) },
    terrainFormSoils: { value: integers(new DataTexture(this.formSoils, FORMS_WIDTH, rowsFor(soilsIn)), UnsignedByteType) },
  };

  put(size: number, slot: number, { heights, soil }: Sheet): void {
    const { terrainSheets, terrainSheetSoils, terrainForms, terrainFormSoils } = this.uniforms;
    if (size === 0) {
      this.sheetHeights.set(heights, slot * heights.length);
      this.sheetSoils.set(soil, slot * soil.length);
      for (const { value } of [terrainSheets, terrainSheetSoils]) {
        value.addLayerUpdate(slot);
        value.needsUpdate = true;
      }
      return;
    }
    this.formHeights.set(heights, startOf(size, slot, heightsIn));
    this.formSoils.set(soil, startOf(size, slot, soilsIn));
    for (const { value } of [terrainForms, terrainFormSoils]) value.needsUpdate = true;
  }

  /** Lugar das alturas e dos solos de uma forma: a camada, na folha inteira, ou o primeiro valor. */
  static placeOf(size: number, slot: number): readonly [heights: number, soils: number] {
    return size === 0 ? [slot, slot] : [startOf(size, slot, heightsIn), startOf(size, slot, soilsIn)];
  }

  dispose(): void {
    for (const { value } of Object.values(this.uniforms)) value.dispose();
  }
}

/** Memória das alturas e dos solos, em bytes. */
export const SHEET_BYTES = {
  sheets: SHEETS.slots * (2 * heightsIn(SHEETS.nodes) + soilsIn(SHEETS.nodes)),
  distant: FORMS_WIDTH * (2 * rowsFor(heightsIn) + rowsFor(soilsIn)),
} as const;
